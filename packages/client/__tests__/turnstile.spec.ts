// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { useTurnstile as getTurnstile } from '../src/composables/turnstile.js';

type TurnstileApi = NonNullable<typeof window.turnstile>;

// Like the real script: a container holds one widget, and another render in it is ignored.
const stubTurnstile = (): TurnstileApi => {
  const widgets = new Map<string | HTMLElement, string>();
  let count = 0;

  const api: TurnstileApi = {
    ready: (fn): void => {
      fn();
    },
    render: (container, options): string => {
      const existing = widgets.get(container);

      if (existing !== undefined) return existing;

      count += 1;
      const id = `widget-${count}`;

      widgets.set(container, id);
      options?.callback?.(`token-${count}`);

      return id;
    },
    remove: vi.fn<TurnstileApi['remove']>((id) => {
      for (const [container, widgetId] of widgets) {
        if (widgetId === id) widgets.delete(container);
      }
    }),
  };

  vi.useFakeTimers();
  vi.stubGlobal('turnstile', api);
  onTestFinished(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  return api;
};

const submit = async (container: HTMLElement): Promise<string | undefined> => {
  let result: string | undefined;

  void getTurnstile('key', container)
    .execute('social')
    .then((token) => {
      result = token;
    })
    .catch(() => {
      result = 'failed';
    });
  // Without a callback, execute only rejects after its timeout.
  await vi.runAllTimersAsync();

  return result;
};

describe(getTurnstile, () => {
  it('gets a new token for every submit from the same container', async () => {
    stubTurnstile();
    const container = document.createElement('div');

    await expect(submit(container)).resolves.toBe('token-1');
    await expect(submit(container)).resolves.toBe('token-2');
    await expect(submit(container)).resolves.toBe('token-3');
  });

  it('keeps the widget of another container', async () => {
    const { remove } = stubTurnstile();

    await expect(submit(document.createElement('div'))).resolves.toBe('token-1');
    await expect(submit(document.createElement('div'))).resolves.toBe('token-2');

    expect(remove).not.toHaveBeenCalled();
  });
});
