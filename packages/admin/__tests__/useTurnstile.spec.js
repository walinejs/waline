// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { useTurnstile } from '../src/components/useTurnstile.js';

// Like the real script: the container holds one widget, and another render in it is ignored.
const stubTurnstile = () => {
  let current;
  let count = 0;

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('turnstile', {
    ready: (fn) => {
      fn();
    },
    render: (_container, options) => {
      if (current) return current;

      count += 1;
      current = `widget-${count}`;
      options.callback(`token-${count}`);

      return current;
    },
    remove: (id) => {
      if (id === current) current = undefined;
    },
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
};

describe(useTurnstile, () => {
  it('gets a new token for every submit', async () => {
    stubTurnstile();

    let execute;
    const root = createRoot(document.createElement('div'));

    await act(() =>
      root.render(
        createElement(() => {
          execute = useTurnstile({ sitekey: 'key' });

          return null;
        }),
      ),
    );

    const submit = () =>
      Promise.race([
        execute('login'),
        new Promise((resolve) => {
          setTimeout(resolve, 50, 'no token');
        }),
      ]);

    await expect(submit()).resolves.toBe('token-1');
    await expect(submit()).resolves.toBe('token-2');
    await expect(submit()).resolves.toBe('token-3');

    await act(() => root.unmount());
  });
});
