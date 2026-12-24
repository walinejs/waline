import { useStorage } from '@vueuse/core';
import type { Ref } from 'vue';

import type { WalineReactionStore } from './reaction.js';
import { siteStorageKey } from './site.js';

// Star ratings and article reactions use different value semantics, so they must not
// share the same storage key when both widgets are enabled on the same page.
export const STAR_STORAGE_KEY = 'WALINE_STAR';

export const useStarStorage = (siteId?: string): Ref<WalineReactionStore> =>
  useStorage<WalineReactionStore>(siteStorageKey(STAR_STORAGE_KEY, siteId), {});
