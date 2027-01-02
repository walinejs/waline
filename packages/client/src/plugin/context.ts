import type { InjectionKey, Ref } from 'vue';

import type { PluginRegistry } from './registry.js';

export const pluginKey: InjectionKey<PluginRegistry | null> = Symbol('waline-plugins');
export const pageSignalKey: InjectionKey<Readonly<Ref<AbortSignal>>> = Symbol('waline-page');
