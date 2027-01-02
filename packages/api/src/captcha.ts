import { CaptchaController } from '@better-captcha/core';
import { CaptchaFoxProvider } from '@better-captcha/core/providers/captcha-fox';
import { FriendlyCaptchaProvider } from '@better-captcha/core/providers/friendly-captcha';
import { GeetestProvider } from '@better-captcha/core/providers/geetest';
import type { GeetestSolveResponse } from '@better-captcha/core/providers/geetest';
import { HCaptchaProvider } from '@better-captcha/core/providers/hcaptcha';
import { PrivateCaptchaProvider } from '@better-captcha/core/providers/private-captcha';
import { ProsopoProvider } from '@better-captcha/core/providers/prosopo';
import { ReCaptchaProvider } from '@better-captcha/core/providers/recaptcha';
import { ReCaptchaV3Provider } from '@better-captcha/core/providers/recaptcha-v3';
import { TurnstileProvider } from '@better-captcha/core/providers/turnstile';

export interface WalineCaptchaOptions {
  provider:
    | 'captcha-fox'
    | 'friendly-captcha'
    | 'geetest'
    | 'hcaptcha'
    | 'private-captcha'
    | 'prosopo'
    | 'recaptcha'
    | 'recaptcha-v3'
    | 'turnstile';
  sitekey: string;
  /** Widget render options. Waline handles the site key and callbacks. */
  options?: Record<string, unknown>;
}

const providers = {
  'captcha-fox': [CaptchaFoxProvider, 'captchafox'],
  'friendly-captcha': [FriendlyCaptchaProvider, 'frcaptcha'],
  geetest: [GeetestProvider, 'initGeetest4'],
  hcaptcha: [HCaptchaProvider, 'hcaptcha'],
  'private-captcha': [PrivateCaptchaProvider, 'privateCaptcha'],
  prosopo: [ProsopoProvider, 'procaptcha'],
  recaptcha: [ReCaptchaProvider, 'grecaptcha'],
  'recaptcha-v3': [ReCaptchaV3Provider, 'grecaptcha'],
  turnstile: [TurnstileProvider, 'turnstile'],
} as const satisfies Record<WalineCaptchaOptions['provider'], unknown>;

export const supportsCaptcha = (provider: string): boolean => Object.hasOwn(providers, provider);

type Solution = string | GeetestSolveResponse;
type Controller = CaptchaController<object, Solution | false, Solution>;

// Only forward the four fields used by the GeeTest v4 verifier.
const getGeetestToken = (solution: Solution | null): string => {
  if (solution == null || typeof solution !== 'object') return '';
  const { lot_number, captcha_output, pass_token, gen_time } = solution;
  const result = { lot_number, captcha_output, pass_token, gen_time };
  return Object.values(result).every((value) => typeof value === 'string' && value.trim() !== '')
    ? JSON.stringify(result)
    : '';
};

// Better Captcha only installs its own callbacks if none are supplied.
const reservedOptions = new Set([
  'element',
  'sitekey',
  'siteKey',
  'callback',
  'error-callback',
  'onError',
  'onFinish',
  'onVerify',
]);

const getWidgetOptions = (
  { provider, options }: WalineCaptchaOptions,
  action: string,
  cancel: () => void,
): Record<string, unknown> => {
  const widget = Object.fromEntries(
    Object.entries(options ?? {}).filter(([key]) => !reservedOptions.has(key)),
  );

  if (provider === 'turnstile') return { size: 'compact', ...widget, action };
  if (provider === 'recaptcha-v3') return { action };
  if (provider === 'friendly-captcha') return { startMode: 'auto', ...widget };
  if (provider === 'geetest') return { product: 'float', ...widget };

  // Dismissing an invisible challenge leaves no widget to retry until the next submit.
  if ((provider === 'hcaptcha' || provider === 'prosopo') && widget.size === 'invisible') {
    return { ...widget, 'close-callback': cancel, 'chalexpired-callback': cancel };
  }
  if (provider === 'captcha-fox' && widget.mode === 'hidden') return { ...widget, onClose: cancel };

  return widget;
};

const renderCaptcha = async (
  controller: Controller,
  { provider, options }: WalineCaptchaOptions,
  onSolve: (token: string) => void,
): Promise<void> => {
  await controller.render();
  const id = controller.getWidgetId();
  if (id == null) throw new Error('CAPTCHA failed to render');

  if (provider === 'captcha-fox' && options?.mode === 'hidden' && window.captchafox) {
    // Better Captcha 0.9 discards the promise returned by this SDK in hidden mode.
    onSolve(await window.captchafox.execute(String(id)));
  } else if (
    (provider === 'turnstile' && options?.execution === 'execute') ||
    (provider === 'friendly-captcha' && options?.startMode === 'programmatic') ||
    (provider === 'private-captcha' &&
      (options?.displayMode === 'hidden' || options?.displayMode === 'popup')) ||
    (['recaptcha', 'hcaptcha', 'prosopo'].includes(provider) && options?.size === 'invisible')
  ) {
    await controller.getHandle().execute();
  }
};

// Render a fresh challenge at submission time and wait for the provider's solve callback.
export const solveCaptcha = async (
  config: WalineCaptchaOptions,
  container: HTMLElement | null,
  action: string,
  signal?: AbortSignal,
): Promise<string> => {
  signal?.throwIfAborted();
  const { provider, sitekey } = config;
  if (!container || !Object.hasOwn(providers, provider) || !sitekey?.trim()) {
    throw new Error('Invalid CAPTCHA configuration');
  }

  const [Provider, globalName] = providers[provider];
  const controller = new CaptchaController<object, Solution | false, Solution>(
    (key, scriptOptions) => new Provider(key, scriptOptions),
  );
  // Keep pending renders removable even if an SDK never invokes its ready callback.
  const host = document.createElement('div');
  controller.attachHost(host);
  controller.setIdentifier(sitekey);
  controller.setScriptOptions({
    autoLoad: !window[globalName],
    overrideScriptUrl:
      provider === 'recaptcha-v3'
        ? `https://www.recaptcha.net/recaptcha/api.js?render=${encodeURIComponent(sitekey)}`
        : undefined,
  });

  container.append(host);
  let abort: () => void, timer: ReturnType<typeof setTimeout>;
  return new Promise<string>((resolve, reject) => {
    abort = (): void => {
      reject(
        signal?.reason instanceof Error
          ? signal.reason
          : new DOMException('CAPTCHA cancelled', 'AbortError'),
      );
    };
    signal?.addEventListener('abort', abort, { once: true });
    controller.setOptions(getWidgetOptions(config, action, abort));
    timer = setTimeout(() => {
      reject(new Error('CAPTCHA timed out'));
    }, 120_000);
    const onSolve = (solution: Solution): void => {
      const token = provider === 'geetest' ? getGeetestToken(solution) : solution;
      if (typeof token === 'string' && token.trim()) resolve(token);
      else reject(new Error('Invalid CAPTCHA response'));
    };
    controller.setCallbacks({
      onSolve,
      onReady: () => {
        if (provider === 'geetest' && config.options?.product === 'bind') {
          void controller.getHandle().execute().catch(reject);
        }
      },
      onError: () => {
        reject(new Error('CAPTCHA verification failed'));
      },
    });
    void renderCaptcha(controller, config, onSolve).catch(reject);
  }).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    controller.cleanup();
    host.remove();
  });
};

interface CaptchaSettings {
  captcha?: WalineCaptchaOptions;
  turnstileKey?: string;
  recaptchaV3Key?: string;
}

// Preserve the original request fields for sites still using legacy keys and servers.
export const getCaptchaFields = async (
  { captcha, turnstileKey, recaptchaV3Key }: CaptchaSettings,
  container: HTMLElement | null,
  action: string,
  signal?: AbortSignal,
): Promise<{ captcha?: string; turnstile?: string; recaptchaV3?: string }> => {
  if (captcha) return { captcha: await solveCaptcha(captcha, container, action, signal) };
  if (turnstileKey) {
    const config = { provider: 'turnstile', sitekey: turnstileKey } as const;
    return { turnstile: await solveCaptcha(config, container, action, signal) };
  }
  if (recaptchaV3Key) {
    const config = { provider: 'recaptcha-v3', sitekey: recaptchaV3Key } as const;
    return { recaptchaV3: await solveCaptcha(config, container, action, signal) };
  }
  return {};
};
