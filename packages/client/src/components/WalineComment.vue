<script setup lang="ts">
//

import { useStyleTag, watchImmediate } from '@vueuse/core';
import type {
  WalinePublicConfig,
  WalineComment,
  WalineCommentStatus,
  WalineRootComment,
} from '@waline/api';
import { deleteComment, getComment, getCommentRssUrl, updateComment } from '@waline/api';
import {
  computed,
  onMounted,
  onUnmounted,
  provide,
  reactive,
  ref,
  useTemplateRef,
  watch,
} from 'vue';

import { likeStorageKey, useLikeStorage, useUserInfo } from '../composables/index.js';
import { policyKey, configKey, sortingMethods, sortKeyMap } from '../config/index.js';
import type { WalineCommentSorting, WalineProps } from '../typings/index.js';
import type { CommentSubmitHandler } from '../utils/commentSubmission.js';
import { applyCommentSubmission, removeReplies } from '../utils/commentSubmission.js';
import { getConfig, getDarkStyle, isRecordId, sameId } from '../utils/index.js';
import { readPublicConfig } from '../utils/publicConfig.js';
import { version } from '../version.js';
import AnnotationLayer from './AnnotationLayer.vue';
import ArticleReaction from './ArticleReaction.vue';
import CommentBox from './CommentBox.vue';
import CommentCard from './CommentCard.vue';
import { LoadingIcon, RssIcon } from './Icons.js';

// oxlint-disable-next-line vue/define-props-destructuring
const props = defineProps<WalineProps>();

const userInfo = useUserInfo();
const likeStorage = useLikeStorage(() => props.site_id);

const status = ref<'loading' | 'success' | 'error'>('loading');

const count = ref(0);
const currentPage = ref(1);
const totalPages = ref(0);

const policy = ref<WalinePublicConfig>();
const policyError = ref('');
const base = computed(() => getConfig(props as WalineProps));
const config = computed(() => {
  const local = base.value;
  const server = policy.value;
  if (!server) return local;
  return {
    ...local,
    login: server.login,
    captcha: server.captcha || undefined,
    turnstileKey: '',
    recaptchaV3Key: '',
    pow: server.pow,
    annotation: server.annotation ? local.annotation : (false as const),
    pageSize: server.pageSize,
  };
});
const discussion = computed(() => base.value.identifier);

const commentSortingRef = ref(config.value.commentSorting);

const data = ref<WalineRootComment[]>([]);

const layer = useTemplateRef<InstanceType<typeof AnnotationLayer>>('annotations');
interface EditorState {
  reply: WalineComment | null;
  edit: WalineComment | null;
}

const listEditor = reactive<EditorState>({ reply: null, edit: null });
const panelEditor = reactive<EditorState>({ reply: null, edit: null });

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

const getCommentData = (pageNumber: number, policyOnly = false): void => {
  const bootstrap = !policy.value || policyOnly;
  policyError.value = '';
  const { serverURL, site_id, identifier, pageSize } = config.value;
  if (policyOnly) policy.value = undefined;
  const controller = new AbortController();

  status.value = 'loading';

  abort?.();

  getComment({
    serverURL,
    site_id,
    lang: config.value.lang,
    identifier,
    include: bootstrap ? 'config' : undefined,
    pageSize: bootstrap && !policyOnly ? props.pageSize : pageSize,
    sortBy:
      bootstrap && !policyOnly && !props.commentSorting
        ? undefined
        : sortKeyMap[commentSortingRef.value],
    page: pageNumber,
    signal: controller.signal,
    token: userInfo.value.token,
  })
    .then((resp) => {
      if (controller.signal.aborted) return;
      if (bootstrap) {
        try {
          const resolved = readPublicConfig(resp);
          policy.value = resolved;
          commentSortingRef.value = resolved.sorting;
        } catch (err) {
          policyError.value = String(err);
        }
      }
      if (policyOnly) {
        status.value = 'success';
        return;
      }
      const { annotation } = config.value;
      if (annotation) resp.data.forEach((root) => annotation.readQuote(root));
      status.value = 'success';
      count.value = resp.count;
      data.value.push(...resp.data);
      currentPage.value = pageNumber;
      totalPages.value = resp.totalPages;
    })
    // oxlint-disable-next-line promise/prefer-await-to-callbacks
    .catch((err: unknown) => {
      if (!controller.signal.aborted && (err as Error).name !== 'AbortError') {
        // oxlint-disable-next-line no-console
        console.error((err as Error).message);
        if (policyOnly) {
          policyError.value = String(err);
          status.value = 'success';
        } else {
          status.value = 'error';
        }
      }
    });

  abort = controller.abort.bind(controller);
};

const loadMore = (): void => {
  if (!policy.value) return;
  getCommentData(currentPage.value + 1);
};

const refreshComments = (): void => {
  count.value = 0;
  data.value = [];
  getCommentData(1);
};

const onSortByChange = (item: WalineCommentSorting): void => {
  if (policy.value && commentSortingRef.value !== item) {
    commentSortingRef.value = item;
    refreshComments();
  }
};

const onSubmit: CommentSubmitHandler = ({
  operation,
  comment,
  identifier,
  serverURL,
  site_id,
  anchor,
}) => {
  if (
    identifier !== config.value.identifier ||
    serverURL !== config.value.serverURL ||
    site_id !== config.value.site_id
  ) {
    return;
  }

  const { annotation } = config.value;
  if (annotation && (!('rid' in comment) || !comment.rid)) {
    annotation.readQuote(comment as WalineRootComment);
  }
  const addedRoots = applyCommentSubmission(data.value, operation, comment);
  count.value += operation.type === 'reply' ? 1 : addedRoots;
  layer.value?.submitted(operation, comment, anchor);
};

const resetPanel = (): void => {
  actionError.value = '';
  panelEditor.reply = null;
  panelEditor.edit = null;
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

  const { serverURL, site_id, lang } = config.value;

  try {
    await updateComment({
      serverURL,
      site_id,
      lang,
      token: userInfo.value.token,
      id: comment.id,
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

  const { serverURL, site_id, lang } = config.value;

  try {
    await updateComment({
      serverURL,
      site_id,
      lang,
      token: userInfo.value.token,
      id: comment.id,
      comment: { sticky: comment.sticky ? 0 : 1 },
    });

    comment.sticky = !comment.sticky;
  } catch (err) {
    handleActionError(err);
  }
};

const onDelete = async (comment: WalineComment): Promise<void> => {
  const { id } = comment;

  if (!confirm(i18n.value.deleteConfirm ?? 'Are you sure you want to delete this comment?')) return;

  actionError.value = '';

  const { serverURL, site_id, lang, identifier } = config.value;

  try {
    await deleteComment({
      serverURL,
      site_id,
      lang,
      token: userInfo.value.token,
      id,
    });

    if (
      identifier !== config.value.identifier ||
      serverURL !== config.value.serverURL ||
      site_id !== config.value.site_id
    ) {
      return;
    }

    // Root deletion cascades to the whole thread, reply deletion to its direct children.
    let removed = layer.value?.remove(comment) ?? 0;
    if ('rid' in comment && comment.rid) {
      const root = data.value.find((item) => sameId(item.id, comment.rid));
      if (!removed && root) removed = removeReplies(root, id);
    } else {
      data.value = data.value.filter((item) => !sameId(item.id, id));
      removed = 1 + ('children' in comment ? (comment.children?.length ?? 0) : 0);
    }
    count.value = Math.max(count.value - removed, 0);
  } catch (err) {
    handleActionError(err);
  }
};

const onLike = async (comment: WalineComment): Promise<void> => {
  actionError.value = '';

  const { serverURL, site_id, lang } = config.value;
  const { id } = comment;
  const hasLiked = likeStorage.value.some((liked) => sameId(liked, id));

  try {
    await updateComment({
      serverURL,
      site_id,
      lang,
      id,
      token: userInfo.value.token,
      comment: { like: !hasLiked },
    });

    if (site_id !== config.value.site_id) return;
    if (hasLiked) {
      likeStorage.value = likeStorage.value.filter((liked) => !sameId(liked, id));
    } else {
      likeStorage.value = [...likeStorage.value, id];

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

const editorEvents = (
  editor: EditorState,
): Record<keyof EditorState, (comment: WalineComment | null) => void> => ({
  reply: (comment: WalineComment | null): void => {
    editor.edit = null;
    editor.reply = comment;
  },
  edit: (comment: WalineComment | null): void => {
    editor.reply = null;
    editor.edit = comment;
  },
});

const cardEvents = {
  log: onLog,
  status: onStatusChange,
  delete: onDelete,
  sticky: onSticky,
  like: onLike,
};

const listEvents = { ...cardEvents, ...editorEvents(listEditor) };
const panelEvents = { ...cardEvents, ...editorEvents(panelEditor) };

watch(
  () => userInfo.value.token,
  () => {
    if (config.value.annotation) refreshComments();
  },
);
// Keep mounted reply editors and their drafts when a submission is rejected.
const reloadPolicy = (): void => getCommentData(1, true);
provide(policyKey, { ready: computed(() => Boolean(policy.value)), refresh: reloadPolicy });
provide(configKey, config);
provide(likeStorageKey, likeStorage);

onMounted(async () => {
  watchImmediate(
    () => [
      props.serverURL,
      props.site_id,
      discussion.value,
      props.annotation,
      props.pageSize,
      props.commentSorting,
    ],
    () => {
      policy.value = undefined;
      commentSortingRef.value = base.value.commentSorting;
      resetPanel();
      listEditor.reply = null;
      listEditor.edit = null;
      refreshComments();
    },
  );

  const qs = new URLSearchParams(location.search);
  const token = qs.get('token');

  if (!token) {
    return;
  }

  const resp = await fetch(`${config.value.serverURL}/api/token`, {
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

  if (!resp.errno && isRecordId(resp?.data?.id)) {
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
  <div :key="JSON.stringify([config.serverURL, config.site_id])" data-waline :dir="dir">
    <div v-if="policyError" class="wl-operation" role="alert">
      {{ policyError }}
      <button
        type="button"
        class="wl-btn"
        @click="data.length ? reloadPolicy() : refreshComments()"
        v-text="i18n.refresh"
      />
    </div>
    <div v-if="actionError" class="wl-operation" role="alert">
      <span v-text="actionError" />
    </div>

    <ArticleReaction />

    <AnnotationLayer
      v-if="config.annotation"
      :key="JSON.stringify([config.serverURL, config.identifier])"
      ref="annotations"
      :plugin="config.annotation"
      :comments="data"
      :dir="dir"
      :error="actionError"
      @panel="resetPanel"
      @error="handleActionError"
    >
      <template #composer>
        <div v-show="!panelEditor.reply && !panelEditor.edit">
          <CommentBox :on-submit-result="onSubmit" @log="onLog" />
        </div>
      </template>
      <template #default="{ thread }">
        <div v-if="thread" class="wl-cards">
          <CommentCard
            :key="thread.id"
            :root-id="thread.id"
            :comment="thread"
            :reply="panelEditor.reply"
            :edit="panelEditor.edit"
            :on-submit-result="onSubmit"
            v-on="panelEvents"
          />
        </div>
      </template>
    </AnnotationLayer>
    <CommentBox
      v-if="!listEditor.reply && !listEditor.edit"
      :on-submit-result="onSubmit"
      @log="onLog"
    />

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
          :aria-disabled="!policy"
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
        :key="comment.id"
        :root-id="comment.id"
        :comment="comment"
        :reply="listEditor.reply"
        :edit="listEditor.edit"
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
    <div v-else-if="policy && currentPage < totalPages" class="wl-operation">
      <button type="button" class="wl-btn" @click="loadMore" v-text="i18n.more" />
    </div>

    <div class="wl-meta-foot" v-if="data.length || status !== 'loading'">
      <div v-if="!config.noRss" class="wl-rss">
        <a
          :href="
            getCommentRssUrl({
              serverURL: config.serverURL,
              site_id: config.site_id,
              identifier: config.identifier,
            })
          "
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="i18n.subPostComment"
        >
          <RssIcon />
          <span v-text="i18n.subPostComment" />
        </a>

        <a
          :href="getCommentRssUrl({ serverURL: config.serverURL, site_id: config.site_id })"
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
