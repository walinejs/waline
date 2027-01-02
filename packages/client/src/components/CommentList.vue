<script setup lang="ts">
import type { WalineComment, WalineRootComment } from '@waline/api';
import type { DeepReadonly } from 'vue';
import { computed, inject, onBeforeUnmount, provide, watch } from 'vue';

import { commentsKey } from '../composables/comments.js';
import { editorSessionsKey, embeddedListKey } from '../composables/editorSessions.js';
import { sameId } from '../utils/type.js';
import CommentCard from './CommentCard.vue';

const { comments } = defineProps<{ comments: DeepReadonly<WalineRootComment[]> }>();

// oxlint-disable-next-line typescript/no-non-null-assertion
const { data } = inject(commentsKey)!;
// oxlint-disable-next-line typescript/no-non-null-assertion
const { inline, select } = inject(editorSessionsKey)!;
const owner = Symbol('waline-list');
const active = computed(() => (inline.value?.owner === owner ? inline.value : undefined));
provide(embeddedListKey, comments !== data.value);

// Render only live host records. Never use plugin-supplied HTML, identities or action targets.
const roots = computed(() => {
  if (comments === data.value) return data.value;
  const loaded = new Map(data.value.map((item) => [String(item.id), item]));

  return comments.flatMap(({ id }) => {
    const item = loaded.get(String(id));
    loaded.delete(String(id));

    return item ? [item] : [];
  });
});

const reply = (comment: WalineComment | null): void => select(owner, 'reply', comment);
const edit = (comment: WalineComment | null): void => select(owner, 'edit', comment);
const release = (): void => {
  if (active.value) inline.value = undefined;
};

watch(
  () => {
    if (!active.value) return true;
    const { id } = active.value.comment;

    return roots.value.some(
      (root) => sameId(root.id, id) || root.children?.some((child) => sameId(child.id, id)),
    );
  },
  (visible) => {
    if (!visible) release();
  },
);
onBeforeUnmount(release);
</script>

<template>
  <div class="wl-cards">
    <CommentCard
      v-for="comment in roots"
      :key="comment.id"
      :root-id="comment.id"
      :comment="comment"
      :reply="active?.mode === 'reply' ? active.comment : null"
      :edit="active?.mode === 'edit' ? active.comment : null"
      :draft="active?.draft"
      @reply="reply"
      @edit="edit"
    />
  </div>
</template>
