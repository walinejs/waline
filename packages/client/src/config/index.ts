import type { WalineCommentAnchor } from '@waline/api';
import type { ComputedRef, InjectionKey, Ref } from 'vue';

import type { WalineConfig } from '../utils/config.js';

export const annotationKey: InjectionKey<{
  anchor: ComputedRef<WalineCommentAnchor | undefined>;
  markdown: Ref<boolean>;
}> = Symbol('waline-annotation');

export const policyKey: InjectionKey<{
  ready: ComputedRef<boolean>;
  refresh: () => void;
}> = Symbol('waline-policy');

export const configKey: InjectionKey<ComputedRef<WalineConfig>> = Symbol('waline-config');

export * from './default.js';
export * from './highlighter.js';
export * from './i18n/index.js';
export * from './sortKey.js';
