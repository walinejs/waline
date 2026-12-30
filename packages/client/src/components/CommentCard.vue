<script setup lang="ts">
import { useNow } from '@vueuse/core';
import { getCommentRssUrl } from '@waline/api';
import type { WalineComment, WalineCommentStatus } from '@waline/api';
import { computed, inject, onMounted, useTemplateRef } from 'vue';

import { likeStorageKey, useUserInfo } from '../composables/index.js';
import { annotationKey, configKey } from '../config/index.js';
import { annotationLabel } from '../utils/annotationLabel.js';
import type { CommentSubmitHandler } from '../utils/commentSubmission.js';
import { getTimeAgo, isLinkHttp } from '../utils/index.js';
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
  onSubmitResult,
} = defineProps<{
  /** Comment data */
  comment: WalineComment;
  /** Current comment to be edited */
  edit?: WalineComment | null;
  /** Root comment id */
  rootId: string | number;
  /** Current comment to be replied */
  reply?: WalineComment | null;
  onSubmitResult: CommentSubmitHandler;
}>();

const emit = defineEmits<{
  (event: 'locate', id: string): void;
  (event: 'log'): void;
  (event: 'delete' | 'like' | 'sticky', comment: WalineComment): void;
  (event: 'edit' | 'reply', comment: WalineComment | null): void;
  (event: 'status', statusInfo: { status: WalineCommentStatus; comment: WalineComment }): void;
}>();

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

const like = computed(() => likes.value.includes(comment.objectId));

const time = computed(() => getTimeAgo(new Date(comment.time), now.value, locale.value));

const isAdmin = computed(() => userInfo.value.type === 'administrator');

const isOwner = computed(() => comment.user_id && userInfo.value.objectId === comment.user_id);

const isReplyingCurrent = computed(() => comment.objectId === reply?.objectId);

const isEditingCurrent = computed(() => comment.objectId === edit?.objectId);

const card = useTemplateRef<HTMLDivElement>('card');

onMounted(() => {
  if (inPanel) return;

  // Async comments may appear after the browser has already tried to follow the fragment.
  const id = String(comment.objectId);
  if (
    location.hash === `#${encodeURIComponent(id)}` ||
    new URLSearchParams(location.search).get('waline-comment') === id
  ) {
    card.value?.scrollIntoView();
  }
});
</script>

<template>
  <div ref="card" :id="inPanel ? undefined : comment.objectId.toString()" class="wl-card-item">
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
          <template v-if="isAdmin || isOwner">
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
              @click="emit('delete', comment)"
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
            @click="emit('like', comment)"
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
            @click="emit('locate', String(comment.objectId))"
            v-text="annotationLabel(comment.anchor)"
          />
          <template v-else>{{ annotationLabel(comment.anchor) }}</template>
        </blockquote>
        <p v-if="'reply_user' in comment && comment.reply_user" class="wl-reply-to">
          <a :href="'#' + comment.pid">@{{ comment.reply_user.nick }}</a>

          <span>: </span>
        </p>

        <div v-html="comment.comment" />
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
            @click="emit('status', { status, comment })"
            v-text="locale[status]"
          />
        </span>

        <button
          v-if="isAdmin && !('rid' in comment)"
          type="submit"
          class="wl-btn wl-sticky"
          @click="emit('sticky', comment)"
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
          :reply-id="isEditingCurrent ? undefined : reply?.objectId"
          :reply-user="comment.nick"
          :root-id="rootId"
          :on-submit-result="onSubmitResult"
          @log="emit('log')"
          @cancel-reply="emit('reply', null)"
          @cancel-edit="emit('edit', null)"
        />
      </div>

      <div v-if="'children' in comment" class="wl-quote">
        <CommentCard
          v-for="child in comment.children"
          :key="child.objectId"
          :comment="child"
          :reply="reply"
          :edit="edit"
          :root-id="rootId"
          :on-submit-result="onSubmitResult"
          @log="emit('log')"
          @delete="emit('delete', $event)"
          @edit="emit('edit', $event)"
          @like="emit('like', $event)"
          @reply="emit('reply', $event)"
          @status="emit('status', $event)"
          @sticky="emit('sticky', $event)"
        />
      </div>
    </div>
  </div>
</template>
