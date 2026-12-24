import { useStorage } from '@vueuse/core';
import type { InjectionKey, Ref } from 'vue';

import { siteStorageKey } from './site.js';

const LIKE_KEY = 'WALINE_LIKE';

export type LikeID = number | string;

export type LikeRef = Ref<LikeID[]>;

export const likeStorageKey: InjectionKey<LikeRef> = Symbol('waline-likes');

export const useLikeStorage = (siteId: () => string | undefined): LikeRef =>
  useStorage<LikeID[]>(() => siteStorageKey(LIKE_KEY, siteId()), []);
