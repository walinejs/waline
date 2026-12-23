<script setup lang="ts">
import { refAutoReset, useElementSize } from '@vueuse/core';
import type { WalineCommentAnchor } from '@waline/api';
import { computed, useTemplateRef, watch } from 'vue';

import type { WalineLocale } from '../typings/index.js';
import { imageToPng } from '../utils/image.js';
import { CheckIcon, CopyIcon, CrossIcon, PinIcon, RegionIcon, ReplyIcon } from './Icons.js';

export interface AnnotationSelection {
  anchor: WalineCommentAnchor;
  image?: HTMLImageElement;
  rect: DOMRect;
}

const { selection, locale, relocating, regionAvailable } = defineProps<{
  selection: AnnotationSelection;
  locale: WalineLocale;
  relocating: boolean;
  regionAvailable: boolean;
}>();
const emit = defineEmits<{
  choose: [];
  region: [];
}>();

const regionButton = useTemplateRef<HTMLButtonElement>('regionButton');
const group = useTemplateRef<HTMLElement>('group');
const { width, height } = useElementSize(group, undefined, { box: 'border-box' });
const position = computed(() => {
  const { rect } = selection;
  const left = rect.left + (rect.width - width.value) / 2;
  const top = rect.top - height.value - 6;

  return {
    left: `${Math.max(8, Math.min(left, window.innerWidth - width.value - 8))}px`,
    top: `${top >= 8 ? top : rect.bottom + 6}px`,
  };
});

const commentLabel = computed(() => {
  if (relocating) return locale.annotationRelocate;

  return selection.image ? locale.annotationImage : locale.annotate;
});

const copyState = refAutoReset<'copied' | 'failed' | null>(null, 1500);
const copyLabel = computed(() => {
  if (copyState.value === 'copied') return locale.annotationCopied;
  if (copyState.value === 'failed') return locale.annotationCopyFailed;

  return locale.annotationCopy;
});

watch(
  () => selection.anchor,
  () => {
    copyState.value = null;
  },
);

const copySelection = async (): Promise<void> => {
  const { anchor, image } = selection;
  let copied = false;
  try {
    if ('quote' in anchor) {
      const { exact } = anchor.quote;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(exact);
        copied = true;
      } else if (window.getSelection()?.toString() === exact) {
        copied = document.execCommand('copy');
      }
    } else if (image && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      // Start the clipboard write during the click, before PNG encoding finishes.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': imageToPng(image) })]);
      copied = true;
    }
  } catch {
    // The browser can deny clipboard access or block cross-origin image data.
  }
  if (anchor === selection.anchor) copyState.value = copied ? 'copied' : 'failed';
};

defineExpose({
  focusRegion: () => regionButton.value?.focus({ preventScroll: true }),
});
</script>

<template>
  <div
    ref="group"
    class="wl-annotation-actions"
    role="group"
    :style="position"
    @pointerdown.prevent
  >
    <button
      type="button"
      class="wl-action wl-annotation-copy"
      :class="copyState"
      :aria-label="copyLabel"
      :title="copyLabel"
      @click="copySelection"
    >
      <CheckIcon v-if="copyState === 'copied'" />
      <CrossIcon v-else-if="copyState === 'failed'" />
      <CopyIcon v-else />
      <span>{{ copyLabel }}</span>
    </button>
    <button
      type="button"
      class="wl-action wl-annotate"
      :aria-label="commentLabel"
      :title="commentLabel"
      @click="emit('choose')"
    >
      <PinIcon v-if="relocating" />
      <ReplyIcon v-else aria-hidden="true" />
      <span>{{ relocating ? locale.annotationRelocate : locale.annotationComment }}</span>
    </button>
    <button
      v-if="regionAvailable"
      ref="regionButton"
      type="button"
      class="wl-action wl-annotation-select-region"
      :aria-label="locale.annotationImageRegion"
      :title="locale.annotationImageRegion"
      @click="emit('region')"
    >
      <RegionIcon />
      <span>{{ locale.annotationImageRegion }}</span>
    </button>
  </div>
</template>
