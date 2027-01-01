// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getCaptchaFields, solveCaptcha } from '../src/captcha.js';
import type { WalineCaptchaOptions } from '../src/captcha.js';

const turnstile = { provider: 'turnstile', sitekey: 'public' } as const;
const container = (): HTMLElement => document.createElement('div');

const stubSdk = (name: string, api: object): void => {
  vi.stubGlobal(name, api);
  onTestFinished(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
};

describe(solveCaptcha, () => {
  it('renders a fresh Turnstile widget for each submission and removes it after solving', async () => {
    const host = container();
    let count = 0;
    const render = vi.fn<typeof window.turnstile.render>((_element, options) => {
      count += 1;
      options?.callback?.(`token-${count}`);
      return `widget-${count}`;
    });
    const remove = vi.fn<typeof window.turnstile.remove>();
    stubSdk('turnstile', { render, remove });

    await expect(solveCaptcha(turnstile, host, 'social')).resolves.toBe('token-1');
    await expect(solveCaptcha(turnstile, host, 'social')).resolves.toBe('token-2');
    expect(render.mock.calls[0][1]).toMatchObject({
      sitekey: 'public',
      action: 'social',
      size: 'compact',
    });
    expect(remove.mock.calls).toStrictEqual([['widget-1'], ['widget-2']]);
    expect(host.childElementCount).toBe(0);
  });

  it('keeps pending widgets independent and removes only the cancelled one', async () => {
    const first = container();
    const second = container();
    const abort = new AbortController();
    const render = vi
      .fn<typeof window.turnstile.render>()
      .mockReturnValueOnce('a')
      .mockReturnValueOnce('b');
    const remove = vi.fn<typeof window.turnstile.remove>();
    stubSdk('turnstile', { render, remove });

    const cancelled = solveCaptcha(turnstile, first, 'login', abort.signal);
    const pending = solveCaptcha(turnstile, second, 'register');
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    abort.abort();

    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
    expect(remove).toHaveBeenCalledExactlyOnceWith('a');
    expect(second.childElementCount).toBe(1);

    render.mock.calls[1][1]?.callback?.('second-token');

    await expect(pending).resolves.toBe('second-token');
  });

  it('waits for an invisible hCaptcha challenge and reserves the callbacks and site key', async () => {
    const render = vi.fn<typeof window.hcaptcha.render>().mockReturnValue('widget');
    const execute = vi.fn<typeof window.hcaptcha.execute>();
    const remove = vi.fn<typeof window.hcaptcha.remove>();
    stubSdk('hcaptcha', { render, execute, remove });
    const options = { size: 'invisible', theme: 'dark', sitekey: 'other', callback: 'other' };

    const pending = solveCaptcha(
      { provider: 'hcaptcha', sitekey: 'key', options },
      container(),
      'login',
    );
    await vi.waitFor(() => expect(execute).toHaveBeenCalledExactlyOnceWith('widget'));
    const [[, params]] = render.mock.calls;

    expect(params).toMatchObject({ sitekey: 'key', theme: 'dark', size: 'invisible' });

    params.callback?.('solution');

    await expect(pending).resolves.toBe('solution');
    expect(remove).toHaveBeenCalledExactlyOnceWith('widget');
  });

  it('loads reCAPTCHA v3 from recaptcha.net and executes once with the Waline action', async () => {
    const pending = solveCaptcha(
      { provider: 'recaptcha-v3', sitekey: 'key', options: { action: 'other' } },
      container(),
      'register',
    );
    const script = document.querySelector('script');

    expect(script?.src).toBe('https://www.recaptcha.net/recaptcha/api.js?render=key');

    const execute = vi.fn<() => Promise<string>>().mockResolvedValue('v3');
    stubSdk('grecaptcha', {
      ready: queueMicrotask,
      execute,
    });
    script?.dispatchEvent(new Event('load'));
    script?.remove();

    await expect(pending).resolves.toBe('v3');
    expect(execute).toHaveBeenCalledExactlyOnceWith('key', { action: 'register' });
  });

  it('uses the response returned by CaptchaFox in hidden mode', async () => {
    const execute = vi.fn<() => Promise<string>>().mockResolvedValue('fox-token');
    stubSdk('captchafox', {
      render: () => 'fox',
      execute,
      remove: vi.fn<() => void>(),
    });
    const pending = solveCaptcha(
      { provider: 'captcha-fox', sitekey: 'key', options: { mode: 'hidden' } },
      container(),
      'social',
    );

    await expect(pending).resolves.toBe('fox-token');
    expect(execute).toHaveBeenCalledExactlyOnceWith('fox');
  });

  it.each([
    ['hcaptcha', 'hcaptcha', { size: 'invisible' }, 'close-callback'],
    ['prosopo', 'procaptcha', { size: 'invisible' }, 'close-callback'],
    ['captcha-fox', 'captchafox', { mode: 'hidden' }, 'onClose'],
  ] as const)(
    'releases a dismissed %s challenge without waiting for the timeout',
    async (provider, sdk, options, close) => {
      const host = container();
      const render = vi
        .fn<(element: HTMLElement, params: Record<string, () => void>) => string>()
        .mockReturnValue('widget');
      const execute = vi
        .fn<() => Promise<string>>()
        .mockReturnValue(Promise.withResolvers<string>().promise);
      const remove = vi.fn<(id: string) => void>();
      stubSdk(sdk, { render, execute, remove });
      const pending = solveCaptcha({ provider, sitekey: 'key', options }, host, 'login');
      await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1));
      const [[, params]] = render.mock.calls;
      params[close]();

      await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
      expect(remove).toHaveBeenCalledExactlyOnceWith('widget');
      expect(host.childElementCount).toBe(0);
    },
  );

  it.each([
    { product: 'float', options: {}, renders: 1, executions: 0 },
    { product: 'bind', options: { product: 'bind' }, renders: 0, executions: 1 },
  ])(
    'serializes the GeeTest v4 $product response after readiness',
    async ({ product, options, renders, executions }) => {
      const result = {
        lot_number: 'lot',
        captcha_output: 'output',
        pass_token: 'pass',
        gen_time: '123',
      };
      const widget = {
        appendTo: vi.fn<() => void>(),
        showCaptcha: vi.fn<() => void>(),
        destroy: vi.fn<() => void>(),
        onReady: vi.fn<(ready: () => void) => void>(),
        onSuccess: vi.fn<(success: () => void) => void>(),
        onError: vi.fn<() => void>(),
        getValidate: (): Record<string, string> => ({ ...result, extra: 'ignored' }),
      };
      const init = vi.fn<(settings: object, loaded: (instance: typeof widget) => void) => void>(
        (_settings, loaded) => {
          loaded(widget);
        },
      );
      stubSdk('initGeetest4', init);
      const pending = solveCaptcha(
        { provider: 'geetest', sitekey: 'id', options },
        container(),
        'social',
      );
      await vi.waitFor(() => expect(widget.onReady).toHaveBeenCalledTimes(1));

      expect(init.mock.calls[0][0]).toMatchObject({ captchaId: 'id', product });
      expect(widget.appendTo).toHaveBeenCalledTimes(renders);
      expect(widget.showCaptcha).not.toHaveBeenCalled();

      widget.onReady.mock.calls[0][0]();

      expect(widget.showCaptcha).toHaveBeenCalledTimes(executions);

      widget.onSuccess.mock.calls[0][0]();

      await expect(pending).resolves.toBe(JSON.stringify(result));
      expect(widget.destroy).toHaveBeenCalledTimes(1);
    },
  );

  it('accepts reCAPTCHA v2 widget ID zero', async () => {
    stubSdk('grecaptcha', {
      ready: queueMicrotask,
      render: (_element: HTMLElement, options: { callback: (token: string) => void }) => {
        setTimeout(options.callback, 0, 'v2-token');
        return 0;
      },
    });

    await expect(
      solveCaptcha({ provider: 'recaptcha', sitekey: 'key' }, container(), 'login'),
    ).resolves.toBe('v2-token');
  });

  it('passes Prosopo its camel-cased site key and waits for the response', async () => {
    const render = vi.fn<typeof window.procaptcha.render>().mockResolvedValue('widget');
    stubSdk('procaptcha', { render, remove: vi.fn<() => void>() });
    const pending = solveCaptcha({ provider: 'prosopo', sitekey: 'key' }, container(), 'login');
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    const [[, options]] = render.mock.calls;
    const solve = options.callback as (token: string) => void;
    solve('token');

    await expect(pending).resolves.toBe('token');
    expect(options.siteKey).toBe('key');
  });

  it('accepts the Friendly Captcha completion event and destroys the widget', async () => {
    const widget = Object.assign(new EventTarget(), {
      id: 'frc',
      getState: () => 'ready',
      destroy: vi.fn<() => void>(),
    });
    const createWidget = vi.fn<() => typeof widget>().mockReturnValue(widget);
    stubSdk('frcaptcha', { createWidget, widgets: new Map([[widget.id, widget]]) });
    const pending = solveCaptcha(
      { provider: 'friendly-captcha', sitekey: 'key' },
      container(),
      'social',
    );
    await vi.waitFor(() => expect(createWidget).toHaveBeenCalledTimes(1));
    widget.dispatchEvent(
      new CustomEvent('frc:widget.complete', { detail: { response: 'frc-token' } }),
    );

    await expect(pending).resolves.toBe('frc-token');
    expect(widget.destroy).toHaveBeenCalledTimes(1);
  });

  it.each(['hidden', 'popup'])(
    'starts a %s Private Captcha at submit time and clears its callbacks',
    async (displayMode) => {
      const execute = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      const render = vi
        .fn<(element: HTMLElement) => object>()
        .mockReturnValue({ execute, solution: () => 'pc-token' });
      stubSdk('privateCaptcha', { render });
      const pending = solveCaptcha(
        { provider: 'private-captcha', sitekey: 'key', options: { displayMode } },
        container(),
        'social',
      );
      await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1));
      const [[element]] = render.mock.calls;
      const name = String(element.dataset.finishedCallback);
      const finish = window[name] as () => void;
      finish();

      await expect(pending).resolves.toBe('pc-token');
      expect(window[name]).toBeUndefined();
    },
  );

  it('rejects empty responses and provider errors', async () => {
    const render = vi
      .fn<typeof window.turnstile.render>()
      .mockImplementationOnce((_element, options) => {
        options?.callback?.(' ');
        return 'empty';
      })
      .mockImplementationOnce((_element, options) => {
        options?.['error-callback']?.('failed');
        return 'failed';
      });
    stubSdk('turnstile', { render, remove: vi.fn<typeof window.turnstile.remove>() });

    await expect(solveCaptcha(turnstile, container(), 'login')).rejects.toThrow(
      'Invalid CAPTCHA response',
    );
    await expect(solveCaptcha(turnstile, container(), 'login')).rejects.toThrow(
      'CAPTCHA verification failed',
    );
  });

  it('times out if the SDK never becomes ready and leaves no stale widget', async () => {
    vi.useFakeTimers();
    stubSdk('grecaptcha', { ready: vi.fn<() => void>() });
    const host = container();
    const pending = solveCaptcha({ provider: 'recaptcha', sitekey: 'key' }, host, 'login');
    await Promise.all([
      expect(pending).rejects.toThrow('CAPTCHA timed out'),
      vi.runAllTimersAsync(),
    ]);

    expect(host.childElementCount).toBe(0);
  });

  it('rejects missing containers, site keys and unknown providers before loading scripts', async () => {
    const unsupported = {
      provider: 'constructor',
      sitekey: 'key',
    } as unknown as WalineCaptchaOptions;

    await expect(solveCaptcha(turnstile, null, 'login')).rejects.toThrow('Invalid CAPTCHA');
    await expect(solveCaptcha({ ...turnstile, sitekey: '' }, container(), 'login')).rejects.toThrow(
      'Invalid CAPTCHA',
    );
    await expect(solveCaptcha(unsupported, container(), 'login')).rejects.toThrow(
      'Invalid CAPTCHA',
    );
  });
});

describe(getCaptchaFields, () => {
  it('picks a single configured provider and only sends legacy fields for legacy keys', async () => {
    const legacy = { turnstileKey: 'old', recaptchaV3Key: 'other' };
    const config = { ...legacy, captcha: turnstile };
    const render = vi.fn<typeof window.turnstile.render>((_element, options) => {
      options?.callback?.(`token-${options.sitekey}`);
      return 'widget';
    });
    stubSdk('turnstile', { render, remove: vi.fn<typeof window.turnstile.remove>() });

    await expect(getCaptchaFields({}, null, 'login')).resolves.toStrictEqual({});
    await expect(getCaptchaFields(legacy, container(), 'login')).resolves.toStrictEqual({
      turnstile: 'token-old',
    });
    await expect(getCaptchaFields(config, container(), 'login')).resolves.toStrictEqual({
      captcha: 'token-public',
    });
  });
});
