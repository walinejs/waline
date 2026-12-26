import { useStorage } from '@vueuse/core';
import type { Ref } from 'vue';

import { siteStorageKey } from './site.js';

export const REACTION_STORAGE_KEY = 'WALINE_REACTION';

export type WalineReactionStore = Record</* VOTE_IDENTIFIER */ string, number | undefined>;

export type VoteRef = Ref<WalineReactionStore>;

export const useReactionStorage = (siteId?: string): VoteRef =>
  useStorage<WalineReactionStore>(siteStorageKey(REACTION_STORAGE_KEY, siteId), {});
