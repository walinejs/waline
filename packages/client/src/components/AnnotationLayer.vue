<script setup lang="ts">
import { useEventListener, useResizeObserver } from '@vueuse/core';
import type {
  WalineAnchorItem,
  WalineComment,
  WalineCommentAnchor,
  WalineRootComment,
} from '@waline/api';
import { updateComment } from '@waline/api';
import {
  computed,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  provide,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';

import type { WalineAnnotation } from '../annotation/index.js';
import { useUserInfo } from '../composables/index.js';
import { annotationKey, configKey, getLocale } from '../config/index.js';
import { annotationLabel } from '../utils/annotationLabel.js';
import type { CommentOperation } from '../utils/commentSubmission.js';
import { applyCommentSubmission, removeReplies } from '../utils/commentSubmission.js';
import { CloseIcon, LoadingIcon } from './Icons.js';

const { plugin, comments, dir, error } = defineProps<{
  plugin: WalineAnnotation;
  comments: WalineRootComment[];
  dir: string | undefined;
  error: string;
}>();
const emit = defineEmits<{
  (event: 'panel', open: boolean): void;
  (event: 'error', reason: unknown): void;
}>();

// oxlint-disable-next-line typescript/no-non-null-assertion
const config = inject(configKey)!;
const locale = computed(() => ({ ...getLocale('en'), ...config.value.locale }));
const user = useUserInfo();
const panel = useTemplateRef<HTMLElement>('panel');
const pending = shallowRef<WalineCommentAnchor | null>(null);
const selection = shallowRef<{ anchor: WalineCommentAnchor; left: number; top: number } | null>(
  null,
);
const active = ref('');
const matches = ref<string[]>([]);
const relocating = ref(false);
const busy = ref(false);
const failed = ref(false);
const ready = ref(false);
const markdown = ref(false);
const index = ref(new Map<string, WalineAnchorItem>());
const threads = ref(new Map<string, WalineRootComment>());
const visible = computed(() => new Map(comments.map((item) => [String(item.objectId), item])));
const thread = computed(() => visible.value.get(active.value) ?? threads.value.get(active.value));
const open = computed(() => Boolean(active.value || pending.value));
const anchor = computed(
  () => pending.value ?? index.value.get(active.value)?.anchor ?? thread.value?.anchor,
);
const canRelocate = computed(
  () =>
    thread.value &&
    !plugin.isMarkdownQuote(thread.value) &&
    (user.value.type === 'administrator' ||
      Boolean(user.value.objectId && user.value.objectId === thread.value.user_id)),
);
const markers = shallowRef<
  { id: string; top: number; left: number; width: number; count: number; label: string }[]
>([]);
const missing = ref(false);
const panelStyle = ref({});

let root: HTMLElement | null = null;
let dom: ReturnType<WalineAnnotation['createDOM']> | undefined,
  fetching: AbortController | undefined,
  loading: AbortController | undefined;
let initialTop = 0;

provide(annotationKey, { pending, markdown });

const request = (signal: AbortSignal): Parameters<WalineAnnotation['loadIndex']>[0] => ({
  serverURL: config.value.serverURL,
  path: config.value.path,
  lang: config.value.lang,
  token: user.value.token,
  signal,
});

// Anchor the expanded thread and the collapsed markers to the article, not the comments pager.
const layout = (): void => {
  if (!root || !dom) return;
  const { right } = root.getBoundingClientRect();
  const width = Math.min(250, window.innerWidth - right - 24);
  const rect = dom.rect(active.value || 'draft');
  missing.value = Boolean(active.value && !rect);
  const top = rect?.top ?? initialTop;
  panelStyle.value = {
    top: `${Math.max(12, Math.min(top - 12, window.innerHeight - (panel.value?.offsetHeight ?? 350) - 12))}px`,
    ...(window.innerWidth - right >= 400 ? { left: `${right + 12}px` } : {}),
  };

  if (plugin.display === 'popover' || width < 48 || open.value) {
    markers.value = [];
    return;
  }

  const positions = [];
  for (const [id, item] of index.value) {
    const line = dom.rect(id);
    if (!line || line.bottom < 0 || line.top >= window.innerHeight) continue;
    positions.push({
      id,
      top: line.top,
      left: right + 12,
      width,
      count: item.replyCount + 1,
      label: annotationLabel(item.anchor),
    });
  }
  positions.sort((a, b) => a.top - b.top);
  let bottom = 0;
  for (const item of positions) {
    item.top = Math.max(item.top, bottom);
    bottom = item.top + 42;
  }
  markers.value = positions;
};

const draw = (): void => {
  if (!dom) return;
  const items = Array.from(index.value, ([id, item]) => ({ id, anchor: item.anchor }));
  if (pending.value) items.push({ id: 'draft', anchor: pending.value });
  dom.draw(items, active.value || (pending.value ? 'draft' : null));
  layout();
};

const close = (): void => {
  fetching?.abort();
  active.value = '';
  pending.value = null;
  selection.value = null;
  relocating.value = false;
  matches.value = [];
  busy.value = false;
  emit('panel', false);
  draw();
};

const scrollToAnchor = (id: string): void => {
  const target = dom?.rect(id);
  if (target && (target.top < 0 || target.bottom > window.innerHeight)) {
    window.scrollBy({ top: target.top - window.innerHeight / 3 });
  }
};

const activate = async (ids: string[], scroll = false, id = ids[0]): Promise<void> => {
  if (!id || pending.value || relocating.value) return;
  fetching?.abort();
  const controller = new AbortController();
  fetching = controller;
  selection.value = null;
  active.value = id;
  matches.value = ids;
  emit('panel', true);
  if (scroll) scrollToAnchor(id);
  draw();
  busy.value = !thread.value;
  try {
    if (!thread.value) {
      const result = await plugin.getThread({ ...request(controller.signal), id });
      if (controller.signal.aborted) return;
      if (!result?.anchor) throw new Error(locale.value.annotationError);
      threads.value.set(id, result);
    }
    busy.value = false;
    await nextTick();
    if (!controller.signal.aborted) {
      layout();
      panel.value?.focus({ preventScroll: true });
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      busy.value = false;
      emit('error', err);
    }
  }
};

const fromHash = (): void => {
  const match = /^#waline-annotation-(.+)$/u.exec(location.hash);
  if (!match) return;
  const id = [...index.value.keys()].find((key) => encodeURIComponent(key) === match[1]);
  if (id) void activate([id], true);
};

const choose = async (): Promise<void> => {
  if (!selection.value || !ready.value || busy.value) return;
  const chosen = selection.value;
  selection.value = null;
  window.getSelection()?.removeAllRanges();
  if (relocating.value && thread.value) {
    const current = thread.value;
    const controller = new AbortController();
    fetching = controller;
    busy.value = true;
    try {
      const { data } = await updateComment({
        serverURL: config.value.serverURL,
        lang: config.value.lang,
        token: user.value.token,
        objectId: current.objectId,
        comment: { anchor: chosen.anchor },
      });
      if (controller.signal.aborted) return;
      if (!data || !('anchor' in data) || !data.anchor) {
        throw new Error(locale.value.annotationError);
      }
      current.anchor = data.anchor;
      relocating.value = false;
      index.value.set(active.value, {
        objectId: current.objectId,
        anchor: data.anchor,
        replyCount: current.children.length,
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        relocating.value = false;
        emit('error', err);
      }
    } finally {
      if (!controller.signal.aborted) busy.value = false;
    }
  } else {
    initialTop = chosen.top;
    pending.value = chosen.anchor;
    emit('panel', true);
    await nextTick();
    panel.value?.querySelector('textarea')?.focus({ preventScroll: true });
  }
};

const load = async (): Promise<void> => {
  loading?.abort();
  const controller = new AbortController();
  loading = controller;
  failed.value = false;
  ready.value = false;
  index.value.clear();
  threads.value.clear();
  try {
    const result = await plugin.loadIndex(request(controller.signal));
    if (controller.signal.aborted) return;
    markdown.value = result.markdown;
    threads.value = result.threads;
    for (const item of result.anchors) index.value.set(String(item.objectId), item);
    ready.value = true;
    draw();
    fromHash();
  } catch {
    if (!controller.signal.aborted) failed.value = true;
  }
};

const mount = (): void => {
  close();
  dom?.destroy();
  dom = undefined;
  loading?.abort();
  markers.value = [];
  root =
    typeof plugin.root === 'string'
      ? document.querySelector<HTMLElement>(plugin.root)
      : plugin.root;
  if (!root) return;
  dom = plugin.createDOM(root, {
    exclude: plugin.exclude ?? [],
    images: plugin.images ?? false,
    onActivate: (ids) => void activate(ids),
    onSelect: (value, rect) => {
      selection.value =
        value && rect && (!open.value || relocating.value)
          ? {
              anchor: value,
              left: Math.max(64, Math.min(window.innerWidth - 64, rect.left + rect.width / 2)),
              top: rect.top > 54 ? rect.top - 46 : rect.bottom + 6,
            }
          : null;
    },
    onLayout: layout,
  });
  void load();
};

onMounted(() => {
  watch(() => plugin, mount, { immediate: true });
  watch(
    () => user.value.token,
    () => {
      if (active.value) close();
      if (dom) void load();
    },
  );
});

watch([active, pending, index], draw, { deep: true });
watch([visible, ready], () => {
  if (!ready.value) return;
  for (const [id, item] of visible.value) {
    if (item.anchor) {
      threads.value.set(id, item);
      index.value.set(id, {
        objectId: item.objectId,
        anchor: item.anchor,
        replyCount: item.children?.length ?? 0,
      });
    }
  }
});
useResizeObserver(panel, layout);
useEventListener('hashchange', fromHash);
useEventListener('keydown', (event) => {
  if (event.key === 'Escape' && open.value) close();
});
onUnmounted(() => {
  loading?.abort();
  fetching?.abort();
  dom?.destroy();
});

const submitted = (
  operation: CommentOperation,
  comment: WalineComment,
  submittedAnchor?: WalineCommentAnchor,
): void => {
  if (operation.type === 'post') {
    // A slow response must not reopen a dismissed draft or replace a newer selection.
    if (submittedAnchor && pending.value === submittedAnchor) {
      if ('anchor' in comment && comment.anchor) {
        pending.value = null;
        active.value = String(comment.objectId);
      } else {
        close();
      }
    }
    return;
  }

  const id = String('rid' in comment ? comment.rid : comment.objectId);
  const cached = threads.value.get(id);
  if (cached && !visible.value.has(id)) applyCommentSubmission([cached], operation, comment);
  const item = index.value.get(id);
  if (item && operation.type === 'reply') item.replyCount += 1;
};

const remove = (comment: WalineComment): number => {
  const id = String(comment.objectId);
  if ('rid' in comment && comment.rid) {
    const key = String(comment.rid);
    const rootComment = visible.value.get(key) ?? threads.value.get(key);
    if (!rootComment) return 0;
    const removed = removeReplies(rootComment, comment.objectId);
    const item = index.value.get(key);
    if (item) item.replyCount = rootComment.children.length;

    return removed;
  }
  index.value.delete(id);
  threads.value.delete(id);
  matches.value = matches.value.filter((entry) => entry !== id);
  if (active.value === id) close();

  return 0;
};

defineExpose({ activate, close, submitted, remove });
</script>

<template>
  <div v-if="failed" class="wl-operation" role="alert">
    {{ locale.annotationError }}
    <button type="button" class="wl-btn" @click="load" v-text="locale.refresh" />
  </div>
  <Teleport to="body">
    <div data-waline :dir="dir" class="wl-annotations">
      <button
        v-if="selection && ready"
        type="button"
        class="wl-btn primary wl-annotate"
        :style="{ left: selection.left + 'px', top: selection.top + 'px' }"
        @pointerdown.prevent
        @click="choose"
        v-text="relocating ? locale.annotationRelocate : locale.annotate"
      />
      <button
        v-for="marker in markers"
        :key="marker.id"
        type="button"
        class="wl-annotation-marker"
        :title="marker.label"
        :aria-label="marker.label + ' (' + marker.count + ')'"
        :style="{ left: marker.left + 'px', top: marker.top + 'px', width: marker.width + 'px' }"
        @click="activate([marker.id])"
      >
        <span v-if="marker.width > 100" v-text="marker.label" />
        <b>{{ marker.count }}</b>
      </button>
      <div v-if="relocating" class="wl-annotation-tip">
        {{ locale.annotationSelect }}
        <button
          type="button"
          class="wl-btn"
          @click="relocating = false"
          v-text="locale.annotationClose"
        />
      </div>
      <section
        v-if="open && !relocating"
        ref="panel"
        class="wl-annotation-panel"
        role="dialog"
        tabindex="-1"
        :aria-label="locale.annotate"
        :style="panelStyle"
      >
        <div class="wl-annotation-heading">
          <a
            v-if="active"
            :href="'#waline-annotation-' + encodeURIComponent(active)"
            v-text="locale.annotationLink"
          />
          <strong v-else v-text="locale.annotate" />
          <button
            v-if="canRelocate"
            type="button"
            class="wl-btn"
            @click="relocating = true"
            v-text="locale.annotationRelocate"
          />
          <button
            type="button"
            class="wl-action"
            :aria-label="locale.annotationClose"
            @click="close"
          >
            <CloseIcon :size="14" />
          </button>
        </div>
        <div v-if="matches.length > 1" class="wl-annotation-tabs">
          <button
            v-for="(id, position) in matches"
            :key="id"
            type="button"
            class="wl-btn"
            :class="{ primary: id === active }"
            :aria-pressed="id === active"
            @click="activate(matches, false, id)"
            v-text="position + 1"
          />
        </div>
        <blockquote v-if="anchor" class="wl-annotation-quote" v-text="annotationLabel(anchor)" />
        <p v-if="missing" class="wl-annotation-missing" v-text="locale.annotationMissing" />
        <p v-if="error" role="alert" v-text="error" />
        <LoadingIcon v-if="busy" :size="24" />
        <slot v-else :thread="thread" :anchor="pending" />
      </section>
    </div>
  </Teleport>
</template>
