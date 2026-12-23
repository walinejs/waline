<script setup lang="ts">
import { nextTick, onMounted, ref, useTemplateRef } from 'vue';

import type { ImageRegion, RegionPoint } from '../annotation/imageRegion.js';
import { between, pointOnImage, unit } from '../annotation/imageRegion.js';
import { CrossIcon } from './Icons.js';

const { bounds, label, instructions, closeLabel } = defineProps<{
  bounds: DOMRect;
  label: string;
  instructions: string;
  closeLabel: string;
}>();
const emit = defineEmits<{
  (event: 'select', region: ImageRegion): void;
  (event: 'cancel'): void;
}>();

const surface = useTemplateRef<HTMLElement>('surface');
const start = ref<RegionPoint | null>(null);
const cursor = ref<RegionPoint | null>(null);
const preview = ref<ImageRegion | null>(null);
let down: number | null = null;

const paint = (point: RegionPoint): void => {
  cursor.value = point;
  preview.value = start.value ? between(start.value, point) : null;
};

const finish = (point: RegionPoint): boolean => {
  paint(point);
  const rect = preview.value;
  if (!rect || rect.width * bounds.width < 6 || rect.height * bounds.height < 6) return false;

  emit('select', rect);

  return true;
};

const press = (event: PointerEvent): void => {
  if (event.button !== 0 || down !== null) return;
  const point = pointOnImage(bounds, event.clientX, event.clientY);
  down = event.pointerId;
  surface.value?.setPointerCapture(event.pointerId);
  start.value ??= point;
  paint(point);
};

const move = (event: PointerEvent): void => {
  if (down !== null && event.pointerId !== down) return;
  paint(pointOnImage(bounds, event.clientX, event.clientY));
};

const release = (event: PointerEvent): void => {
  if (down !== event.pointerId) return;
  down = null;
  finish(pointOnImage(bounds, event.clientX, event.clientY));
};

const cancelPointer = (): void => {
  down = null;
  start.value = null;
  preview.value = null;
};

const keydown = (event: KeyboardEvent): void => {
  if (down !== null || event.target !== surface.value) return;
  const point = cursor.value ?? { x: 0.5, y: 0.5 };
  const step = event.shiftKey ? 0.01 : 0.05;
  switch (event.key) {
    case 'ArrowLeft': {
      point.x = unit(point.x - step);
      break;
    }
    case 'ArrowRight': {
      point.x = unit(point.x + step);
      break;
    }
    case 'ArrowUp': {
      point.y = unit(point.y - step);
      break;
    }
    case 'ArrowDown': {
      point.y = unit(point.y + step);
      break;
    }
    case ' ':
    case 'Enter': {
      if (start.value) finish(point);
      else start.value = { ...point };
      break;
    }
    default: {
      return;
    }
  }
  event.preventDefault();
  paint({ ...point });
};

onMounted(async () => {
  await nextTick();
  surface.value?.focus({ preventScroll: true });
});
</script>

<template>
  <div
    ref="surface"
    class="wl-annotation-region"
    role="group"
    tabindex="0"
    :aria-label="label + '. ' + instructions"
    :style="{
      left: bounds.left + 'px',
      top: bounds.top + 'px',
      width: bounds.width + 'px',
      height: bounds.height + 'px',
    }"
    @pointerdown.self.prevent="press"
    @pointermove.self="move"
    @pointerup.self="release"
    @pointercancel="cancelPointer"
    @keydown="keydown"
    @keydown.esc.stop="emit('cancel')"
  >
    <span
      v-if="preview"
      class="wl-annotation-region-draft"
      :style="{
        left: preview.x * 100 + '%',
        top: preview.y * 100 + '%',
        width: preview.width * 100 + '%',
        height: preview.height * 100 + '%',
      }"
    />
    <span
      v-if="cursor"
      class="wl-annotation-region-cursor"
      :style="{ left: cursor.x * 100 + '%', top: cursor.y * 100 + '%' }"
    />
    <button
      type="button"
      class="wl-action wl-annotation-region-close"
      :aria-label="closeLabel"
      :title="closeLabel"
      @click="emit('cancel')"
    >
      <CrossIcon />
    </button>
  </div>
</template>
