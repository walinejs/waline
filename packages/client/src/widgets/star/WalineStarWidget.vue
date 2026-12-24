<script setup lang="ts">
import { watchImmediate } from '@vueuse/core';
import { updateArticleCounter } from '@waline/api';
import { ref, computed, onMounted } from 'vue';

import { useStarStorage } from '../../composables';
import { clampScore, fetchReaction, getInitialScore, normalizeDistribution } from './utils';
import WalineStarDisplay from './WalineStarDisplay.vue';

// oxlint-disable-next-line vue/define-props-destructuring
const props = defineProps<{
  serverURL: string;

  /** Public site identifier. Omit to use the default site. */
  siteId?: string;
  lang: string;
  path: string;
}>();

const emit = defineEmits<(event: 'rate', score: number) => void>();

const ratingArea = ref<HTMLElement | null>(null);
const starStorage = useStarStorage(props.siteId);
const selectedScore = ref(getInitialScore(starStorage.value[props.path]));
const hoverScore = ref<number | null>(null);
const internalDistribution = ref(normalizeDistribution([]));
const isVoting = ref(false);

onMounted(() => {
  watchImmediate(
    () => [props.serverURL, props.path],
    async () => {
      selectedScore.value = getInitialScore(starStorage.value[props.path]);

      try {
        const reaction = await fetchReaction(props);
        internalDistribution.value = normalizeDistribution(reaction.value);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Failed to fetch reaction data:', err);
      }
    },
  );
});

const displayScore = computed(() => hoverScore.value ?? selectedScore.value);

const totalCount = computed(() =>
  internalDistribution.value.reduce((sum, count) => sum + count, 0),
);

const scorePercents = computed(() =>
  internalDistribution.value.map((count) => (totalCount.value ? count / totalCount.value : 0)),
);

const getScoreFromEvent = (event: MouseEvent): number => {
  if (!ratingArea.value) return 0;

  const { firstElementChild, lastElementChild } = ratingArea.value;

  if (!firstElementChild || !lastElementChild) return 0;

  const { left } = (firstElementChild as Element).getBoundingClientRect();
  const { right } = (lastElementChild as Element).getBoundingClientRect();
  const width = right - left;
  const ratio = (event.clientX - left) / width;
  const rawScore = Math.min(1, Math.max(0, ratio)) * 5;

  return clampScore(rawScore);
};

const onMouseMove = (event: MouseEvent): void => {
  hoverScore.value = getScoreFromEvent(event);
};

const onMouseLeave = (): void => {
  hoverScore.value = null;
};

const submitScore = async (nextScore: number): Promise<void> => {
  const storedScore = starStorage.value[props.path];
  const hasVoted = storedScore != null;
  const prevScore = hasVoted ? selectedScore.value : 0;

  if (nextScore < 1 || isVoting.value || (hasVoted && nextScore === prevScore)) return;

  isVoting.value = true;
  const prevDistribution = [...internalDistribution.value];

  try {
    if (hasVoted) {
      await updateArticleCounter({
        ...props,
        type: `reaction${prevScore - 1}`,
        action: 'desc',
      });
      internalDistribution.value[prevScore - 1] = Math.max(
        0,
        (internalDistribution.value[prevScore - 1] ?? 0) - 1,
      );
    }

    selectedScore.value = nextScore;
    const nextScoreKeyIndex = nextScore - 1;
    starStorage.value[props.path] = nextScoreKeyIndex;
    await updateArticleCounter({
      ...props,
      type: `reaction${nextScoreKeyIndex}`,
      action: 'inc',
    });
    internalDistribution.value[nextScoreKeyIndex] =
      (internalDistribution.value[nextScoreKeyIndex] ?? 0) + 1;

    emit('rate', nextScore);
  } catch (err) {
    // Revert optimistic UI update on failure
    selectedScore.value = prevScore;
    internalDistribution.value = prevDistribution;
    if (hasVoted) {
      starStorage.value[props.path] = prevScore - 1;
    } else {
      // oxlint-disable-next-line typescript/no-dynamic-delete
      delete starStorage.value[props.path];
    }

    // oxlint-disable-next-line no-console
    console.error('[Waline] Failed to update reaction counter', err);
  } finally {
    isVoting.value = false;
  }
};

const onClick = async (event: MouseEvent): Promise<void> => {
  const nextScore = hoverScore.value ?? getScoreFromEvent(event);

  await submitScore(nextScore);
};

const onKeydown = async (event: KeyboardEvent): Promise<void> => {
  const currentScore = hoverScore.value ?? selectedScore.value;

  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowUp': {
      event.preventDefault();
      hoverScore.value = Math.min(5, Math.max(1, Math.ceil(currentScore) + 1));
      break;
    }

    case 'ArrowLeft':
    case 'ArrowDown': {
      event.preventDefault();
      hoverScore.value = Math.max(1, Math.floor(currentScore) - 1);
      break;
    }

    case 'Enter':
    case ' ': {
      event.preventDefault();
      await submitScore(hoverScore.value ?? selectedScore.value);
      hoverScore.value = null;
      break;
    }

    default: {
      break;
    }
  }
};

const countFor = (score: number): number => internalDistribution.value[score - 1] ?? 0;

const percentText = (score: number): string => {
  const percent = scorePercents.value[score - 1] ?? 0;
  return `${(percent * 100).toFixed(1)}%`;
};
</script>

<template>
  <div class="wl-star">
    <div
      ref="ratingArea"
      class="wl-star-rate"
      role="slider"
      tabindex="0"
      aria-label="Rating"
      :aria-valuemin="0"
      :aria-valuemax="5"
      :aria-valuenow="Math.round(displayScore)"
      @keydown="onKeydown"
      @mousemove="onMouseMove"
      @mouseleave="onMouseLeave"
      @blur="onMouseLeave"
      @click="onClick"
    >
      <WalineStarDisplay :score="displayScore" />
    </div>

    <div class="wl-star-score">
      <div v-for="score in [5, 4, 3, 2, 1]" :key="score" class="wl-star-row">
        <div class="wl-star-rate">
          <WalineStarDisplay :score="score" />
        </div>
        <div class="wl-star-progress">
          <div
            class="wl-star-progress-bar"
            :style="{ width: percentText(score) }"
            :data-count="countFor(score).toString()"
          />
        </div>
        <span class="wl-star-percent">{{ percentText(score) }}</span>
      </div>
    </div>
  </div>
</template>
