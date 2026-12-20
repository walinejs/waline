<script setup lang="ts">
//

import { useStyleTag, watchImmediate } from '@vueuse/core';
import type { WalineComment, WalineCommentStatus, WalineRootComment } from '@waline/api';
import { deleteComment, getComment, updateComment } from '@waline/api';
import { computed, onMounted, onUnmounted, provide, ref, useTemplateRef, watch } from 'vue';

import { useLikeStorage, useUserInfo } from '../composables/index.js';
import { configKey, sortingMethods, sortKeyMap } from '../config/index.js';
import type { WalineCommentSorting, WalineProps } from '../typings/index.js';
import type { CommentSubmitHandler } from '../utils/commentSubmission.js';
import { applyCommentSubmission, removeReplies } from '../utils/commentSubmission.js';
import { getConfig, getDarkStyle } from '../utils/index.js';
import { version } from '../version.js';
import AnnotationLayer from './AnnotationLayer.vue';
import ArticleReaction from './ArticleReaction.vue';
import CommentBox from './CommentBox.vue';
import CommentCard from './CommentCard.vue';
import { LoadingIcon, RssIcon } from './Icons.js';

// oxlint-disable-next-line vue/define-props-destructuring
const props = defineProps<WalineProps>();

const userInfo = useUserInfo();
const likeStorage = useLikeStorage();

const status = ref<'loading' | 'success' | 'error'>('loading');

const count = ref(0);
const page = ref(1);
const totalPages = ref(0);

const config = computed(() => getConfig(props as WalineProps));

const commentSortingRef = ref(config.value.commentSorting);

const data = ref<WalineRootComment[]>([]);
const layer = useTemplateRef<InstanceType<typeof AnnotationLayer>>('annotations');
const panelOpen = ref(false);
const reply = ref<WalineComment | null>(null);
const edit = ref<WalineComment | null>(null);

const darkmodeStyle = computed(() => getDarkStyle(config.value.dark));

const i18n = computed(() => config.value.locale);

// Arabic is written right to left; other languages keep the host page direction.
const dir = computed(() => (/^ar(?:-|$)/iu.test(config.value.lang) ? 'rtl' : undefined));

const actionError = ref('');

const handleActionError = (error: unknown): void => {
  actionError.value = error instanceof Error ? error.message : String(error);
  // oxlint-disable-next-line no-console
  console.error(error);
};

useStyleTag(darkmodeStyle, { id: 'waline-darkmode' });

let abort: (() => void) | null = null;

const getCommentData = (pageNumber: number): void => {
  const { serverURL, path, pageSize } = config.value;
  const controller = new AbortController();

  status.value = 'loading';

  abort?.();

  getComment({
    serverURL,
    lang: config.value.lang,
    path,
    pageSize,
    sortBy: sortKeyMap[commentSortingRef.value],
    page: pageNumber,
    signal: controller.signal,
    token: userInfo.value.token,
  })
    .then((resp) => {
      if (controller.signal.aborted) return;
      const { annotation } = config.value;
      if (annotation) resp.data.forEach((root) => annotation.readQuote(root));
      status.value = 'success';
      count.value = resp.count;
      data.value.push(...resp.data);
      page.value = pageNumber;
      totalPages.value = resp.totalPages;
    })
    // oxlint-disable-next-line promise/prefer-await-to-callbacks
    .catch((err: unknown) => {
      if ((err as Error).name !== 'AbortError') {
        // oxlint-disable-next-line no-console
        console.error((err as Error).message);
        status.value = 'error';
      }
    });

  abort = controller.abort.bind(controller);
};

const loadMore = (): void => {
  getCommentData(page.value + 1);
};

const refreshComments = (): void => {
  count.value = 0;
  data.value = [];
  getCommentData(1);
};

const onSortByChange = (item: WalineCommentSorting): void => {
  if (commentSortingRef.value !== item) {
    commentSortingRef.value = item;
    refreshComments();
  }
};

const onReply = (comment: WalineComment | null): void => {
  reply.value = comment;
};

const onEdit = (comment: WalineComment | null): void => {
  edit.value = comment;
};

const onSubmit: CommentSubmitHandler = ({ operation, comment, path, serverURL, anchor }) => {
  if (path !== config.value.path || serverURL !== config.value.serverURL) return;

  const { annotation } = config.value;
  if (annotation && (!('rid' in comment) || !comment.rid)) {
    annotation.readQuote(comment as WalineRootComment);
  }
  const addedRoots = applyCommentSubmission(data.value, operation, comment);
  count.value += operation.type === 'reply' ? 1 : addedRoots;
  layer.value?.submitted(operation, comment, anchor);
};

const onPanel = (open: boolean): void => {
  panelOpen.value = open;
  actionError.value = '';
  reply.value = null;
  edit.value = null;
};

const onStatusChange = async ({
  comment,
  status,
}: {
  comment: WalineComment;
  status: WalineCommentStatus;
}): Promise<void> => {
  if (comment.status === status) return;

  actionError.value = '';

  const { serverURL, lang } = config.value;

  try {
    await updateComment({
      serverURL,
      lang,
      token: userInfo.value.token,
      objectId: comment.objectId,
      comment: { status },
    });

    comment.status = status;
  } catch (err) {
    handleActionError(err);
  }
};

const onSticky = async (comment: WalineComment): Promise<void> => {
  if ('rid' in comment) return;

  actionError.value = '';

  const { serverURL, lang } = config.value;

  try {
    await updateComment({
      serverURL,
      lang,
      token: userInfo.value.token,
      objectId: comment.objectId,
      comment: { sticky: comment.sticky ? 0 : 1 },
    });

    comment.sticky = !comment.sticky;
  } catch (err) {
    handleActionError(err);
  }
};

const onDelete = async (comment: WalineComment): Promise<void> => {
  const { objectId } = comment;

  if (!confirm(i18n.value.deleteConfirm ?? 'Are you sure you want to delete this comment?')) return;

  actionError.value = '';

  const { serverURL, lang, path } = config.value;

  try {
    await deleteComment({
      serverURL,
      lang,
      token: userInfo.value.token,
      objectId,
    });

    if (path !== config.value.path || serverURL !== config.value.serverURL) return;

    // Root deletion cascades to the whole thread, reply deletion to its direct children.
    let removed = layer.value?.remove(comment) ?? 0;
    if ('rid' in comment && comment.rid) {
      const root = data.value.find((item) => item.objectId === comment.rid);
      if (!removed && root) removed = removeReplies(root, objectId);
    } else {
      data.value = data.value.filter((item) => item.objectId !== objectId);
      removed = 1 + ('children' in comment ? (comment.children?.length ?? 0) : 0);
    }
    count.value = Math.max(count.value - removed, 0);
  } catch (err) {
    handleActionError(err);
  }
};

const onLike = async (comment: WalineComment): Promise<void> => {
  actionError.value = '';

  const { serverURL, lang } = config.value;
  const { objectId } = comment;
  const hasLiked = likeStorage.value.includes(objectId);

  try {
    await updateComment({
      serverURL,
      lang,
      objectId,
      token: userInfo.value.token,
      comment: { like: !hasLiked },
    });

    if (hasLiked) {
      likeStorage.value = likeStorage.value.filter((id) => id !== objectId);
    } else {
      likeStorage.value = [...likeStorage.value, objectId];

      if (likeStorage.value.length > 50) {
        likeStorage.value = likeStorage.value.slice(-50);
      }
    }

    comment.like = Math.max(0, (comment.like || 0) + (hasLiked ? -1 : 1));
  } catch (err) {
    handleActionError(err);
  }
};

const onLog = (): void => {
  // With annotations, also track changes from a different tab via the token watcher.
  if (!config.value.annotation) refreshComments();
};

const cardEvents = {
  log: onLog,
  reply: onReply,
  edit: onEdit,
  status: onStatusChange,
  delete: onDelete,
  sticky: onSticky,
  like: onLike,
};

const listEvents = {
  ...cardEvents,
  reply: (comment: WalineComment | null): void => {
    if (panelOpen.value) layer.value?.close();
    onReply(comment);
  },
  edit: (comment: WalineComment | null): void => {
    if (panelOpen.value) layer.value?.close();
    onEdit(comment);
  },
};

watch(
  () => userInfo.value.token,
  () => {
    if (config.value.annotation) refreshComments();
  },
);
provide(configKey, config);

onMounted(async () => {
  watchImmediate(
    () => [props.serverURL, props.path, props.annotation],
    () => {
      onPanel(false);
      refreshComments();
    },
  );

  const qs = new URLSearchParams(location.search);
  const token = qs.get('token');

  if (!token) {
    return;
  }

  const resp = await fetch(`${config?.value.serverURL}/token`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })
    .then((res) => res.json())
    .catch((err) => {
      // oxlint-disable-next-line no-console
      console.error(err);
      return {};
    });

  if (!resp.errno && resp?.data?.objectId) {
    userInfo.value = { ...resp.data, token };
  }

  const url = new URL(window.location.href);
  url.searchParams.delete('token');

  history.replaceState(
    null,
    '',
    url.pathname +
      (url.searchParams.toString() ? `?${url.searchParams.toString()}` : '') +
      url.hash,
  );
});
onUnmounted(() => {
  abort?.();
});
</script>

<template>
  <div data-waline :dir="dir">
    <div v-if="actionError" class="wl-operation" role="alert">
      <span v-text="actionError" />
    </div>

    <ArticleReaction />

    <AnnotationLayer
      v-if="config.annotation"
      :key="JSON.stringify([config.serverURL, config.path])"
      ref="annotations"
      :plugin="config.annotation"
      :comments="data"
      :dir="dir"
      :error="actionError"
      @panel="onPanel"
      @error="handleActionError"
      v-slot="{ thread, anchor }"
    >
      <CommentBox v-if="anchor" :on-submit-result="onSubmit" @log="onLog" />
      <div v-else-if="thread" class="wl-cards">
        <CommentCard
          :key="thread.objectId"
          :root-id="thread.objectId"
          :comment="thread"
          :reply="reply"
          :edit="edit"
          :on-submit-result="onSubmit"
          v-on="cardEvents"
        />
      </div>
    </AnnotationLayer>
    <CommentBox v-if="!panelOpen && !reply && !edit" :on-submit-result="onSubmit" @log="onLog" />

    <div class="wl-meta-head">
      <div class="wl-count">
        <span v-if="count" class="wl-num" v-text="count" />
        {{ i18n.comment }}
      </div>

      <ul class="wl-sort">
        <li
          v-for="item in sortingMethods"
          :key="item"
          :class="[item === commentSortingRef ? 'active' : '']"
          role="button"
          tabindex="0"
          :aria-pressed="item === commentSortingRef"
          @click="onSortByChange(item)"
          @keydown.enter.prevent="onSortByChange(item)"
          @keydown.space.prevent="onSortByChange(item)"
        >
          {{ i18n[item] }}
        </li>
      </ul>
    </div>

    <div class="wl-cards">
      <CommentCard
        v-for="comment in data"
        :key="comment.objectId"
        :root-id="comment.objectId"
        :comment="comment"
        :reply="panelOpen ? null : reply"
        :edit="panelOpen ? null : edit"
        :on-submit-result="onSubmit"
        v-on="listEvents"
        @locate="layer?.activate([$event], true)"
      />
    </div>

    <div v-if="status === 'error'" class="wl-operation">
      <button type="button" class="wl-btn" @click="refreshComments" v-text="i18n.refresh" />
    </div>

    <div v-else-if="status === 'loading'" class="wl-loading">
      <LoadingIcon :size="30" />
    </div>

    <div v-else-if="!data.length" class="wl-empty" v-text="i18n.sofa" />

    <!-- Load more button -->
    <div v-else-if="page < totalPages" class="wl-operation">
      <button type="button" class="wl-btn" @click="loadMore" v-text="i18n.more" />
    </div>

    <div class="wl-meta-foot" v-if="data.length || status !== 'loading'">
      <div v-if="!config.noRss" class="wl-rss">
        <a
          :href="`${config.serverURL}/api/comment/rss?path=${encodeURIComponent(config.path)}`"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="i18n.subPostComment"
        >
          <RssIcon />
          <span v-text="i18n.subPostComment" />
        </a>

        <a
          :href="`${config.serverURL}/api/comment/rss`"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="i18n.subSiteComment"
        >
          <RssIcon />
          <span v-text="i18n.subSiteComment" />
        </a>
      </div>

      <!-- Copyright Information -->
      <div v-if="!config.noCopyright" class="wl-power">
        Powered by
        <a href="https://github.com/walinejs/waline" target="_blank" rel="noopener noreferrer">
          Waline
        </a>
        v{{ version }}
      </div>
    </div>
  </div>
</template>
