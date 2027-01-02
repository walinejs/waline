import { computed, h, ref } from 'vue';

import { LANG_ALIASES, normalizeLang } from '../config/i18n/index.js';
import type {
  WalinePlugin,
  WalinePluginContext,
  WalinePluginHooks,
  WalinePluginSlots,
  WalinePluginSubmission,
} from './types.js';

type Host = Omit<WalinePluginContext, 'runtime' | 't' | 'onDispose'>;
type Overrides = () => WalinePlugin['locales'];
type Notification = Exclude<keyof WalinePluginHooks, 'beforeSubmit'>;

interface Registration {
  name: string;
  editor: Host['editor'];
  slots?: WalinePluginSlots;
  hooks?: WalinePluginHooks;
}

export interface PluginRegistry {
  readonly entries: readonly Registration[];
  hasSlot: (slot: keyof WalinePluginSlots) => boolean;
  beforeSubmit: (input: WalinePluginSubmission) => Promise<string>;
  notify: <Event extends Notification>(
    event: Event,
    ...args: Parameters<Required<WalinePluginHooks>[Event]>
  ) => void;
  dispose: () => void;
}

export const reportPluginError = (name: string, reason: unknown): void => {
  // oxlint-disable-next-line no-console
  console.error(`[Waline] Plugin "${name}"`, reason);
};

const runSafely = async (name: string, run: () => void | Promise<void>): Promise<void> => {
  try {
    await run();
  } catch (err) {
    reportPluginError(name, err);
  }
};

const translator = (
  { name, locales }: WalinePlugin,
  page: Host['page'],
  overrides: Overrides,
): WalinePluginContext['t'] => {
  const translations = new Map(
    Object.entries(locales ?? {}).map(([tag, labels]) => [normalizeLang(tag), labels]),
  );

  return (key) => {
    const tag = normalizeLang(page.lang);
    const [base] = tag.split('-');
    const override = overrides()?.[name]?.[key];

    if (typeof override === 'string') return override;

    for (const lang of [tag, LANG_ALIASES[tag], base, LANG_ALIASES[base], 'en', 'en-us']) {
      const value = translations.get(lang)?.[key];
      if (typeof value === 'string') return value;
    }

    return key;
  };
};

export const createPluginRegistry = (
  plugins: readonly WalinePlugin[],
  context: (name: string) => Host,
  overrides: Overrides,
): PluginRegistry => {
  const names = new Set<string>();
  const entries: Registration[] = [];
  const cleanups: (() => void)[] = [];
  let disposed = false;

  const cleanupFrom = (start: number): void => {
    for (const cleanup of cleanups.splice(start).reverse()) cleanup();
  };

  const register = (plugin: WalinePlugin): void => {
    const { name, apiVersion } = plugin;
    const start = cleanups.length;
    let failed = false;

    try {
      if (names.has(name)) throw new Error('Duplicate plugin name');
      names.add(name);
      if (apiVersion !== 1) throw new Error(`Unsupported apiVersion: ${String(apiVersion)}`);

      const host = context(name);
      const result = plugin.setup({
        ...host,
        // oxlint-disable-next-line id-length
        runtime: { h, ref, computed },
        // oxlint-disable-next-line id-length
        t: translator(plugin, host.page, overrides),
        onDispose(fn) {
          const cleanup = (): void => void runSafely(name, fn);
          if (disposed || failed) cleanup();
          else cleanups.push(cleanup);
        },
      });

      if (result && 'then' in result) {
        void runSafely(name, async () => {
          await Promise.resolve(result);
        });

        throw new Error('Plugin setup must be synchronous');
      }

      entries.push({ name, editor: host.editor, slots: result?.slots, hooks: result?.hooks });
    } catch (err) {
      failed = true;
      reportPluginError(name, err);
      cleanupFrom(start);
    }
  };

  for (const plugin of plugins) register(plugin);

  return {
    entries,
    hasSlot: (slot) => entries.some(({ slots }) => Boolean(slots?.[slot])),

    async beforeSubmit(input): Promise<string> {
      const { operation, signal } = input;
      let { text } = input;
      signal.throwIfAborted();

      for (const { hooks } of entries) {
        if (!hooks?.beforeSubmit) continue;

        // Each transform consumes the previous plugin's result.
        // oxlint-disable-next-line no-await-in-loop
        const result = await hooks.beforeSubmit({ text, operation, signal });
        signal.throwIfAborted();

        if (!result) continue;
        if ('cancel' in result) throw new Error(result.message);
        ({ text } = result);
      }

      return text;
    },

    notify(event, ...args): void {
      for (const { name, hooks } of entries) {
        const hook = hooks?.[event] as
          | ((...params: typeof args) => void | Promise<void>)
          | undefined;
        if (hook) void runSafely(name, () => hook(...args));
      }
    },

    dispose(): void {
      disposed = true;
      entries.length = 0;
      cleanupFrom(0);
    },
  };
};
