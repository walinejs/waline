<script setup lang="ts">
import { useEventListener, useResizeObserver } from '@vueuse/core';
import type {
  WalineAnchorItem,
  WalineComment,
  WalineCommentAnchor,
  WalineRootComment,
} from '@waline/api';
import { getComment, updateComment } from '@waline/api';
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

import type { ImageRegion } from '../annotation/imageRegion.js';
import { imageBounds, regionBox } from '../annotation/imageRegion.js';
import type { WalineAnnotation } from '../annotation/index.js';
import { useUserInfo } from '../composables/index.js';
import { annotationKey, configKey, getLocale } from '../config/index.js';
import { annotationLabel } from '../utils/annotationLabel.js';
import type { CommentOperation } from '../utils/commentSubmission.js';
import { applyCommentSubmission, removeReplies } from '../utils/commentSubmission.js';
import AnnotationImageRegion from './AnnotationImageRegion.vue';
import { CloseIcon, LoadingIcon } from './Icons.js';

const { plugin, comments, dir, error } = defineProps<{
  plugin: WalineAnnotation;
  comments: WalineRootComment[];
  dir: string | undefined;
  error: string;
}>();
const emit = defineEmits<{
  (event: 'panel'): void;
  (event: 'error', reason: unknown): void;
}>();

// oxlint-disable-next-line typescript/no-non-null-assertion
const config = inject(configKey)!;
const locale = computed(() => ({ ...getLocale('en'), ...config.value.locale }));
const user = useUserInfo();
const panel = useTemplateRef<HTMLElement>('panel');
const pending = shallowRef<WalineCommentAnchor | null>(null);
type ImageAnchor = Extract<WalineCommentAnchor, { version: 1; image: unknown }>;
interface Selection {
  anchor: WalineCommentAnchor;
  left: number;
  top: number;
  image?: HTMLImageElement;
}
const selection = shallowRef<Selection | null>(null);
interface RegionSelection {
  image: HTMLImageElement;
  anchor: ImageAnchor;
  width: number;
  height: number;
  selection: Selection;
}
const selectingRegion = shallowRef<RegionSelection | null>(null);
const regionButton = useTemplateRef<HTMLButtonElement>('regionButton');
const regionBounds = shallowRef<DOMRect | null>(null);
const supportsRegions = ref(false);
const regionAvailable = computed(() => {
  const image = selection.value?.image;

  return Boolean(supportsRegions.value && image && imageBounds(image));
});
const draftKey = ref(0);
const active = ref('');
const matches = shallowRef<string[][]>([]);
const relocating = ref(false);
const busy = ref(false);
const failed = ref(false);
const ready = ref(false);
const markdown = ref(false);
const index = ref(new Map<string, WalineAnchorItem>());
const threads = ref(new Map<string, WalineRootComment>());
const visible = computed(() => new Map(comments.map((item) => [String(item.objectId), item])));
const threadFor = (id: string): WalineRootComment | undefined =>
  visible.value.get(id) ?? threads.value.get(id);
const thread = computed(() => threadFor(active.value));
// Group identical passages in one list. Partially overlapping passages keep separate tabs.
const panelIds = computed(() => {
  const group = matches.value.find((ids) => ids.includes(active.value));

  return group ? [active.value, ...group.filter((id) => id !== active.value)] : [active.value];
});
const open = computed(() => Boolean(active.value || pending.value));
const anchor = computed(
  () => pending.value ?? index.value.get(active.value)?.anchor ?? thread.value?.anchor,
);
const canRelocate = (id: string): boolean => {
  const current = threadFor(id);

  return Boolean(
    current &&
    !plugin.isMarkdownQuote(current) &&
    (user.value.type === 'administrator' ||
      (user.value.objectId && user.value.objectId === current.user_id)),
  );
};
const relocate = (id: string): void => {
  active.value = id;
  relocating.value = true;
};
const badgeHeight = 16;
interface Badge {
  id: string;
  top: number;
  left: number;
  width: number;
  count: number;
  label: string;
}

const markers = shallowRef<Badge[]>([]);
const missing = ref(false);
const panelStyle = ref({});

let root: HTMLElement | null = null;
let dom: ReturnType<WalineAnnotation['createDOM']> | undefined,
  fetching: AbortController | undefined,
  loading: AbortController | undefined;
let initialTop = 0;

provide(annotationKey, { anchor, markdown });

const request = (signal: AbortSignal): Parameters<WalineAnnotation['loadIndex']>[0] => ({
  serverURL: config.value.serverURL,
  path: config.value.path,
  lang: config.value.lang,
  token: user.value.token,
  signal,
});

// Keep badges on the same line when adjacent selections end close together.
const separateBadges = (badges: Badge[]): void => {
  badges.sort((a, b) => a.top - b.top || a.left - b.left);
  for (const [i, badge] of badges.entries()) {
    const neighbors: Badge[] = [];
    for (let j = i - 1; j >= 0; j--) {
      if (badge.top - badges[j].top >= badgeHeight) break;
      neighbors.push(badges[j]);
    }

    const gap = badge.width + 2;
    let { left } = badge;
    neighbors.sort((a, b) => a.left - b.left);
    for (const other of neighbors) {
      if (left + gap <= other.left) break;
      left = Math.max(left, other.left + other.width + 2);
    }
    if (left + badge.width > window.innerWidth) {
      ({ left } = badge);
      for (const other of neighbors.reverse()) {
        if (left >= other.left + other.width + 2) break;
        left = Math.min(left, other.left - gap);
      }
    }
    badge.left = Math.max(0, left);
  }
};

const currentRegionBounds = (target: RegionSelection): DOMRect | null => {
  const { image, anchor, width, height } = target;
  if (
    !root?.contains(image) ||
    image.src !== anchor.image.src ||
    image.naturalWidth !== width ||
    image.naturalHeight !== height
  ) {
    return null;
  }

  return imageBounds(image);
};

// Anchor the expanded thread and the collapsed markers to the article, not the comments pager.
const layout = (): void => {
  if (!root || !dom) return;
  if (selectingRegion.value) {
    regionBounds.value = currentRegionBounds(selectingRegion.value);
    if (!regionBounds.value) selectingRegion.value = null;
  }
  const { right } = root.getBoundingClientRect();
  const rect = dom.rect(active.value || 'draft');
  missing.value = Boolean(active.value && !rect);
  const top = rect?.top ?? initialTop;
  panelStyle.value = {
    top: `${Math.max(12, Math.min(top - 12, window.innerHeight - (panel.value?.offsetHeight ?? 350) - 12))}px`,
    ...(window.innerWidth - right >= 400 ? { left: `${right + 12}px` } : {}),
  };

  if (plugin.display === 'popover' || open.value) {
    markers.value = [];
    return;
  }

  const positions = [];
  for (const [id, item] of index.value) {
    const group = dom.group(id);
    if (group[0] !== id) continue;
    const line = dom.badgeRect(id);
    if (
      !line ||
      line.top < 0 ||
      line.top >= window.innerHeight ||
      line.right <= 0 ||
      line.right > window.innerWidth
    ) {
      continue;
    }
    const count = group.reduce((sum, key) => sum + 1 + (index.value.get(key)?.replyCount ?? 0), 0);
    const width = badgeHeight + (String(count).length - 1) * 7;
    positions.push({
      id,
      top: Math.max(0, line.top - badgeHeight + 3),
      left: Math.max(0, Math.min(line.right - width / 2, window.innerWidth - width)),
      width,
      count,
      label: annotationLabel(item.anchor),
    });
  }

  separateBadges(positions);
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
  selectingRegion.value = null;
  selection.value = null;
  relocating.value = false;
  matches.value = [];
  busy.value = false;
  emit('panel');
  draw();
};

const scrollToAnchor = (id: string): void => {
  const target = dom?.rect(id);
  if (target && (target.top < 0 || target.bottom > window.innerHeight)) {
    window.scrollBy({ top: target.top - window.innerHeight / 3 });
  }
};

const loadThreads = async (ids: string[], signal: AbortSignal): Promise<void> => {
  const missingIds = ids.filter((id) => !threadFor(id));
  for (let offset = 0; offset < missingIds.length; offset += 100) {
    const batch = missingIds.slice(offset, offset + 100);
    // oxlint-disable-next-line no-await-in-loop
    const { data } = await getComment({ ...request(signal), ids: batch });
    if (signal.aborted) return;
    const returned = new Map(data.map((comment) => [String(comment.objectId), comment]));
    for (const id of batch) {
      const comment = returned.get(id);
      if (comment?.anchor) threads.value.set(id, comment);
      else if (!visible.value.has(id)) index.value.delete(id);
    }
  }
};

const switchTab = (id: string): void => {
  active.value = id;
  emit('panel');
};

const activate = async (ids: string[], scroll = false): Promise<void> => {
  const [id] = ids;
  if (!id || pending.value || relocating.value) return;
  fetching?.abort();
  const controller = new AbortController();
  fetching = controller;
  selection.value = null;
  matches.value = [];
  // Group members share one array for the lifetime of a draw.
  const groups = [...new Set(ids.map((key) => dom?.group(key) ?? [key]))];
  switchTab(id);
  if (scroll) scrollToAnchor(id);
  busy.value = true;
  try {
    await loadThreads(groups.flat(), controller.signal);
    if (controller.signal.aborted) return;

    // Comments may have been moderated or deleted since the index was fetched.
    matches.value = groups
      .map((group) => group.filter((key) => threadFor(key)?.anchor))
      .filter((group) => group.length);
    const first = matches.value[0]?.[0];
    if (!first) throw new Error(locale.value.annotationError);
    if (!thread.value?.anchor) active.value = first;
    busy.value = false;
    await nextTick();
    if (!controller.signal.aborted) {
      layout();
      if (!selection.value) panel.value?.focus({ preventScroll: true });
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

const compose = async (chosen: NonNullable<typeof selection.value>): Promise<void> => {
  const group = dom?.groupFor(chosen.anchor) ?? [];
  const existing = group.find((id) => id !== 'draft');
  initialTop = chosen.top;

  if (group.includes(active.value) && thread.value && !busy.value) {
    // Return to the existing composer without remounting it or losing its text.
    emit('panel');
    await nextTick();
  } else if (existing) {
    pending.value = null;
    await activate([existing]);
    if (!group.includes(active.value) || busy.value) return;
  } else if (!group.includes('draft')) {
    fetching?.abort();
    busy.value = false;
    active.value = '';
    matches.value = [];
    draftKey.value += 1;
    pending.value = chosen.anchor;
    emit('panel');
    await nextTick();
  }

  if (panel.value && !selection.value) {
    panel.value.scrollTop = 0;
    panel.value.querySelector('textarea')?.focus({ preventScroll: true });
  }
};

const chooseSelection = async (chosen: Selection | null): Promise<void> => {
  if (!chosen || !ready.value || (relocating.value && busy.value)) return;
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
      if (
        !data ||
        !('anchor' in data) ||
        !data.anchor ||
        data.anchor.version !== chosen.anchor.version
      ) {
        throw new Error(locale.value.annotationError);
      }
      current.anchor = data.anchor;
      matches.value = [];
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
    await compose(chosen);
  }
};

const choose = (): Promise<void> => chooseSelection(selection.value);
const beginRegion = (): void => {
  const { value } = selection;
  if (
    !regionAvailable.value ||
    !value?.image ||
    value.anchor.version !== 1 ||
    !('image' in value.anchor)
  ) {
    return;
  }
  const bounds = imageBounds(value.image);
  if (!bounds) return;
  regionBounds.value = bounds;
  selectingRegion.value = {
    image: value.image,
    anchor: value.anchor,
    width: value.image.naturalWidth,
    height: value.image.naturalHeight,
    selection: value,
  };
  selection.value = null;
};
const cancelRegion = async (): Promise<void> => {
  const target = selectingRegion.value;
  selectingRegion.value = null;
  if (target && currentRegionBounds(target)) {
    selection.value = target.selection;
    await nextTick();
    regionButton.value?.focus({ preventScroll: true });
  }
};
const finishRegion = (rect: ImageRegion): void => {
  const target = selectingRegion.value;
  const bounds = target && currentRegionBounds(target);
  selectingRegion.value = null;
  if (!target || !bounds || !supportsRegions.value) return;
  const box = regionBox(bounds, rect);
  void chooseSelection({
    anchor: {
      version: 2,
      image: {
        ...target.anchor.image,
        width: target.width,
        height: target.height,
        rect,
      },
    },
    top: box.top,
    left: box.left,
  });
};

const load = async (): Promise<void> => {
  loading?.abort();
  const controller = new AbortController();
  loading = controller;
  failed.value = false;
  ready.value = false;
  supportsRegions.value = false;
  selectingRegion.value = null;
  index.value.clear();
  threads.value.clear();
  try {
    const result = await plugin.loadIndex(request(controller.signal));
    if (controller.signal.aborted) return;
    markdown.value = result.markdown;
    supportsRegions.value = Boolean(plugin.images && plugin.imageRegions && result.imageRegions);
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
    imageRegions: () => supportsRegions.value,
    onActivate: (ids) => void activate(ids),
    onSelect: (value, rect, image) => {
      selection.value =
        value && rect
          ? {
              anchor: value,
              image,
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
  if (event.key !== 'Escape') return;
  if (selectingRegion.value) void cancelRegion();
  else if (open.value) close();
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
    } else if (
      submittedAnchor &&
      anchor.value === submittedAnchor &&
      'anchor' in comment &&
      comment.anchor
    ) {
      // Keep the active editor mounted and include the new root in this passage only.
      const id = String(comment.objectId);
      const group = panelIds.value;
      const updated = [...group, id];
      matches.value = matches.value.length
        ? matches.value.map((ids) => (ids.includes(active.value) ? updated : ids))
        : [updated];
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
  const [, next] = panelIds.value;
  matches.value = matches.value
    .map((group) => group.filter((key) => key !== id))
    .filter((group) => group.length);
  if (active.value === id) {
    if (next) switchTab(next);
    else close();
  }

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
      <div
        v-if="selection && ready && !selectingRegion"
        class="wl-annotation-actions"
        :style="{ left: selection.left + 'px', top: selection.top + 'px' }"
      >
        <button
          type="button"
          class="wl-btn primary wl-annotate"
          @pointerdown.prevent
          @click="choose"
          v-text="relocating ? locale.annotationRelocate : locale.annotate"
        />
        <button
          v-if="regionAvailable"
          ref="regionButton"
          type="button"
          class="wl-btn primary"
          @pointerdown.prevent
          @click="beginRegion"
          v-text="locale.annotationImageRegion"
        />
      </div>
      <AnnotationImageRegion
        v-if="selectingRegion && regionBounds"
        :bounds="regionBounds"
        :label="locale.annotationImageRegion ?? ''"
        :instructions="locale.annotationImageRegionInstructions ?? ''"
        :close-label="locale.annotationClose ?? ''"
        @select="finishRegion"
        @cancel="cancelRegion"
      />
      <button
        v-for="marker in markers"
        :key="marker.id"
        type="button"
        class="wl-annotation-marker"
        :aria-label="marker.label + ' (' + marker.count + ')'"
        :style="{
          left: marker.left + 'px',
          top: marker.top + 'px',
          width: marker.width + 'px',
          height: badgeHeight + 'px',
        }"
        @click="activate([marker.id])"
        v-text="marker.count"
      />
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
        <template v-for="(id, order) in panelIds" :key="id || draftKey">
          <div class="wl-annotation-heading">
            <a
              v-if="id"
              :href="'#waline-annotation-' + encodeURIComponent(id)"
              v-text="locale.annotationLink"
            />
            <strong v-else v-text="locale.annotate" />
            <button
              v-if="canRelocate(id)"
              type="button"
              class="wl-btn"
              @click="relocate(id)"
              v-text="locale.annotationRelocate"
            />
            <button
              v-if="order === 0"
              type="button"
              class="wl-action"
              :aria-label="locale.annotationClose"
              @click="close"
            >
              <CloseIcon :size="14" />
            </button>
          </div>
          <template v-if="order === 0">
            <div v-if="matches.length > 1" class="wl-annotation-tabs">
              <button
                v-for="(group, position) in matches"
                :key="group[0]"
                type="button"
                class="wl-btn"
                :class="{ primary: group.includes(active) }"
                :aria-pressed="group.includes(active)"
                @click="switchTab(group[0])"
                v-text="position + 1"
              />
            </div>
            <blockquote
              v-if="anchor"
              class="wl-annotation-quote"
              v-text="annotationLabel(anchor)"
            />
            <p v-if="missing" class="wl-annotation-missing" v-text="locale.annotationMissing" />
            <p v-if="error" role="alert" v-text="error" />
          </template>
          <LoadingIcon v-if="busy" :size="24" />
          <template v-else>
            <slot v-if="order === 0 && anchor && (pending || thread)" name="composer" />
            <slot :thread="threadFor(id)" />
          </template>
        </template>
      </section>
    </div>
  </Teleport>
</template>
