<script setup lang="ts">
import { useNow } from '@vueuse/core';
import { getCommentRssUrl } from '@waline/api';
import type { WalineComment, WalineCommentStatus } from '@waline/api';
import type { Ref } from 'vue';
import { computed, inject, onMounted, readonly, useTemplateRef } from 'vue';

import { commentsKey } from '../composables/comments.js';
import { embeddedListKey } from '../composables/editorSessions.js';
import { likeStorageKey, useUserInfo } from '../composables/index.js';
import { annotationKey, configKey } from '../config/index.js';
import { pluginKey } from '../plugin/context.js';
import { PluginSlot } from '../plugin/PluginSlot.js';
import { annotationLabel } from '../utils/annotationLabel.js';
import { getTimeAgo, isLinkHttp, sameId } from '../utils/index.js';
import CommentBox from './CommentBox.vue';
import {
  AdministratorIcon,
  DeleteIcon,
  EditIcon,
  LikeIcon,
  ReplyIcon,
  RssLineIcon,
  VerifiedIcon,
} from './Icons.js';

const {
  comment,
  edit = null,
  rootId,
  reply = null,
  draft = null,
} = defineProps<{
  /** Comment data */
  comment: WalineComment;
  /** Current comment to be edited */
  edit?: WalineComment | null;
  /** Root comment id */
  rootId: string | number;
  /** Current comment to be replied */
  reply?: WalineComment | null;
  draft?: Ref<string> | null;
}>();

const emit = defineEmits<(event: 'edit' | 'reply', comment: WalineComment | null) => void>();

// oxlint-disable-next-line typescript/no-non-null-assertion
const { events, submit } = inject(commentsKey)!;
const plugins = inject(pluginKey, null);
const embedded = inject(embeddedListKey, false);
const slotData = computed(() => ({ comment: readonly(comment), rootId }));

const commentStatus: WalineCommentStatus[] = ['approved', 'waiting', 'spam'];

// oxlint-disable-next-line typescript/no-non-null-assertion
const config = inject(configKey)!;
const inPanel = inject(annotationKey, null);
// oxlint-disable-next-line typescript/no-non-null-assertion
const likes = inject(likeStorageKey)!;
const now = useNow();
const userInfo = useUserInfo();

const locale = computed(() => config.value.locale);

const link = computed(() => {
  const { link } = comment;

  return link ? (isLinkHttp(link) ? link : `https://${link}`) : '';
});

const like = computed(() => likes.value.some((id) => sameId(id, comment.id)));

const time = computed(() => getTimeAgo(new Date(comment.time), now.value, locale.value));

const isAdmin = computed(() => userInfo.value.type === 'administrator');

const isOwner = computed(() => sameId(userInfo.value.id, comment.user_id));

const canManage = computed(() => isAdmin.value || isOwner.value);
const actions = computed(() =>
  Object.freeze({
    like: true,
    reply: true,
    edit: canManage.value,
    delete: canManage.value,
  }),
);

const isReplyingCurrent = computed(() => sameId(comment.id, reply?.id));

const isEditingCurrent = computed(() => sameId(comment.id, edit?.id));

const card = useTemplateRef<HTMLDivElement>('card');

onMounted(() => {
  if (inPanel || embedded) return;

  // Async comments may appear after the browser has already tried to follow the fragment.
  const id = String(comment.id);
  if (
    location.hash === `#${encodeURIComponent(id)}` ||
    new URLSearchParams(location.search).get('waline-comment') === id
  ) {
    card.value?.scrollIntoView();
  }
});
</script>

<template>
  <div
    ref="card"
    :id="inPanel || embedded ? undefined : comment.id.toString()"
    class="wl-card-item"
  >
    <div class="wl-user" aria-hidden="true">
      <img v-if="comment.avatar" class="wl-user-avatar" :src="comment.avatar" alt="" />

      <VerifiedIcon v-if="comment.type === 'guest'" />

      <AdministratorIcon v-if="comment.type === 'administrator'" />
    </div>

    <div class="wl-card">
      <div class="wl-head">
        <a
          v-if="link"
          class="wl-nick"
          :href="link"
          target="_blank"
          rel="ugc nofollow noreferrer noopener"
          >{{ comment.nick }}</a
        >

        <span v-else class="wl-nick">{{ comment.nick }}</span>

        <span v-if="comment.label" class="wl-badge" v-text="comment.label" />

        <span v-if="comment['sticky']" class="wl-badge" v-text="locale.sticky" />

        <span
          v-if="typeof comment.level === 'number'"
          :class="`wl-badge level${comment.level}`"
          v-text="locale[`level${comment.level}`] || `Level ${comment.level}`"
        />

        <span class="wl-time" v-text="time" />

        <div class="wl-comment-actions">
          <template v-if="canManage">
            <button
              type="button"
              class="wl-edit"
              aria-label="Edit comment"
              @click="emit('edit', comment)"
            >
              <EditIcon />
            </button>

            <button
              type="button"
              class="wl-delete"
              aria-label="Delete comment"
              @click="events.delete(comment)"
            >
              <DeleteIcon />
            </button>
          </template>

          <a
            role="button"
            class="wl-rss"
            :title="locale.subscribeToReplies"
            :aria-label="locale.subscribeToReplies"
            v-if="isOwner && !config.noRss"
            :href="
              getCommentRssUrl({
                serverURL: config.serverURL,
                site_id: config.site_id,
                userId: comment.user_id,
              })
            "
            target="_blank"
            rel="noopener noreferrer"
          >
            <RssLineIcon />
          </a>

          <button
            type="button"
            class="wl-like"
            :title="like ? locale.cancelLike : locale.like"
            :aria-label="like ? locale.cancelLike : locale.like"
            @click="events.like(comment)"
          >
            <LikeIcon :active="like" />
            {{ 'like' in comment ? comment.like : '' }}
          </button>

          <button
            type="button"
            class="wl-reply"
            :class="{ active: isReplyingCurrent }"
            :title="isReplyingCurrent ? locale.cancelReply : locale.reply"
            :aria-label="isReplyingCurrent ? locale.cancelReply : locale.reply"
            @click="emit('reply', isReplyingCurrent ? null : comment)"
          >
            <ReplyIcon />
          </button>
          <PluginSlot
            v-if="plugins?.hasSlot('comment.actions')"
            name="comment.actions"
            :data="{ ...slotData, actions }"
          />
        </div>
      </div>

      <div class="wl-meta" aria-hidden="true">
        <template v-for="item in ['addr', 'browser', 'os']">
          <span
            v-if="comment[item]"
            :key="item"
            :class="`wl-${item}`"
            :data-value="comment[item]"
            v-text="comment[item]"
          />
        </template>
      </div>

      <div class="wl-warning" aria-hidden="true" v-if="comment.status === 'waiting' && !isAdmin">
        {{ locale.commentUnderReview }}
      </div>

      <!-- eslint-disable vue/no-v-html -->
      <div v-if="!isEditingCurrent" class="wl-content">
        <blockquote
          v-if="!inPanel && 'anchor' in comment && comment.anchor"
          class="wl-annotation-quote"
        >
          <button
            v-if="config.annotation"
            type="button"
            @click="events.locate(String(comment.id))"
            v-text="annotationLabel(comment.anchor)"
          />
          <template v-else>{{ annotationLabel(comment.anchor) }}</template>
        </blockquote>
        <p v-if="'reply_user' in comment && comment.reply_user" class="wl-reply-to">
          <a :href="'#' + encodeURIComponent(comment.pid)">@{{ comment.reply_user.nick }}</a>

          <span>: </span>
        </p>

        <PluginSlot
          v-if="plugins?.hasSlot('comment.beforeContent')"
          name="comment.beforeContent"
          :data="slotData"
        />
        <div v-html="comment.comment" />
        <PluginSlot
          v-if="plugins?.hasSlot('comment.afterContent')"
          name="comment.afterContent"
          :data="slotData"
        />
      </div>
      <!-- eslint-enable vue/no-v-html -->

      <div v-if="isAdmin && !isEditingCurrent" class="wl-admin-actions">
        <span class="wl-comment-status">
          <button
            v-for="status in commentStatus"
            :key="status"
            type="submit"
            :class="`wl-btn wl-${status}`"
            :disabled="comment.status === status"
            @click="events.status({ status, comment })"
            v-text="locale[status]"
          />
        </span>

        <button
          v-if="isAdmin && !('rid' in comment)"
          type="submit"
          class="wl-btn wl-sticky"
          @click="events.sticky(comment)"
        >
          {{ comment.sticky ? locale.unsticky : locale.sticky }}
        </button>
      </div>

      <div
        v-if="isReplyingCurrent || isEditingCurrent"
        :class="{
          'wl-reply-wrapper': isReplyingCurrent,
          'wl-edit-wrapper': isEditingCurrent,
        }"
      >
        <CommentBox
          :key="isEditingCurrent ? 'edit' : 'reply'"
          :edit="isEditingCurrent ? edit : null"
          :reply="isEditingCurrent ? null : reply"
          :draft="draft"
          :root-id="rootId"
          :on-submit-result="submit"
          @cancel-reply="emit('reply', null)"
          @cancel-edit="emit('edit', null)"
        />
      </div>

      <div v-if="'children' in comment" class="wl-quote">
        <CommentCard
          v-for="child in comment.children"
          :key="child.id"
          :comment="child"
          :reply="reply"
          :edit="edit"
          :root-id="rootId"
          :draft="draft"
          @edit="emit('edit', $event)"
          @reply="emit('reply', $event)"
        />
      </div>
    </div>
  </div>
</template>
