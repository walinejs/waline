const endpoints = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
  recaptcha: 'https://recaptcha.net/recaptcha/api/siteverify',
  'recaptcha-v3': 'https://recaptcha.net/recaptcha/api/siteverify',
  hcaptcha: 'https://api.hcaptcha.com/siteverify',
  'captcha-fox': 'https://api.captchafox.com/siteverify',
  'friendly-captcha': 'https://global.frcapi.com/api/v2/captcha/siteverify',
  geetest: 'https://gcaptcha4.geetest.com/validate',
  'private-captcha': 'https://api.privatecaptcha.com/verify',
  prosopo: 'https://api.prosopo.io/siteverify',
};

type Provider = keyof typeof endpoints;
export type CaptchaAction = 'social' | 'login' | 'register';

interface CaptchaEnv {
  CAPTCHA_PROVIDER?: string;
  CAPTCHA_KEY?: string;
  CAPTCHA_SECRET?: string;
  CAPTCHA_MIN_SCORE?: string;
  TURNSTILE_KEY?: string;
  RECAPTCHA_V3_KEY?: string;
  TURNSTILE_SECRET?: string;
  RECAPTCHA_V3_SECRET?: string;
}

export interface CaptchaConfig {
  provider: Provider;
  sitekey: string;
}

const isProvider = (value: string): value is Provider => Object.hasOwn(endpoints, value);

// Only this public subset may be embedded in the dashboard and demo.
export const getCaptchaConfig = (env: CaptchaEnv): CaptchaConfig | undefined => {
  const provider = env.CAPTCHA_PROVIDER?.trim();
  const sitekey = env.CAPTCHA_KEY?.trim();

  if (provider && isProvider(provider) && sitekey && env.CAPTCHA_SECRET?.trim()) {
    return { provider, sitekey };
  }
};

interface Verification extends CaptchaConfig {
  secret: string;
  minScore?: number;
}

const resolveCaptcha = (env: CaptchaEnv): Verification | false | undefined => {
  const secret = env.CAPTCHA_SECRET?.trim();
  if (secret || env.CAPTCHA_PROVIDER?.trim() || env.CAPTCHA_KEY?.trim()) {
    // Incomplete configuration must not silently disable verification or use another secret.
    const config = getCaptchaConfig(env);
    if (!config || !secret) return false;
    if (config.provider !== 'recaptcha-v3') return { ...config, secret };

    const minScore = env.CAPTCHA_MIN_SCORE?.trim() ? Number(env.CAPTCHA_MIN_SCORE) : 0.5;
    if (!Number.isFinite(minScore) || minScore < 0 || minScore > 1) return false;
    return { ...config, secret, minScore };
  }

  const turnstile = env.TURNSTILE_SECRET?.trim();
  const recaptcha = env.RECAPTCHA_V3_SECRET?.trim();
  if (turnstile) return { provider: 'turnstile', sitekey: '', secret: turnstile };
  if (recaptcha) return { provider: 'recaptcha-v3', sitekey: '', secret: recaptcha };
};

// False means disabled, null means verification is required but misconfigured.
export const publicCaptcha = (env: CaptchaEnv): CaptchaConfig | false | null => {
  const resolved = resolveCaptcha(env);
  if (resolved === undefined) return false;
  if (!resolved) return null;
  const { provider } = resolved;
  const legacy = provider === 'turnstile' ? env.TURNSTILE_KEY : env.RECAPTCHA_V3_KEY;
  const sitekey = resolved.sitekey || legacy?.trim();

  return sitekey ? { provider, sitekey } : null;
};

const getToken = (provider: Provider, input: unknown): string | undefined => {
  if (!input || typeof input !== 'object') return;
  const { captcha, turnstile, recaptchaV3 } = input as Record<string, unknown>;
  const legacy =
    provider === 'turnstile' ? turnstile : provider === 'recaptcha-v3' ? recaptchaV3 : undefined;
  const token = captcha ?? legacy;
  return typeof token === 'string' ? token.trim() : undefined;
};

// GeeTest v4 signs the challenge number on the server. Never forward client-supplied credentials.
const geetestBody = async (token: string, secret: string): Promise<URLSearchParams> => {
  const input = JSON.parse(token) as Record<string, unknown>;
  const body = new URLSearchParams();
  for (const field of ['lot_number', 'captcha_output', 'pass_token', 'gen_time']) {
    const value = input[field];
    if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid GeeTest response');
    body.set(field, value);
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(body.get('lot_number') ?? ''),
  );
  body.set(
    'sign_token',
    Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  );
  return body;
};

const requestOptions = async (
  { provider, secret, sitekey }: Verification,
  token: string,
  ip?: string,
): Promise<RequestInit> => {
  if (provider === 'geetest') return { body: await geetestBody(token, secret) };
  if (provider === 'private-captcha') {
    return { headers: { 'X-API-Key': secret, 'X-PC-Sitekey': sitekey }, body: token };
  }
  if (provider === 'friendly-captcha') {
    return {
      headers: { 'Content-Type': 'application/json', 'X-API-Key': secret },
      body: JSON.stringify({ response: token, sitekey }),
    };
  }
  if (provider === 'prosopo') {
    return {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, token, ip }),
    };
  }

  const body = new URLSearchParams({ secret, response: token });
  if (ip || !sitekey) body.set(provider === 'captcha-fox' ? 'remoteIp' : 'remoteip', ip ?? '');
  if (provider === 'hcaptcha' || provider === 'captcha-fox') body.set('sitekey', sitekey);
  return { body };
};

const approved = (
  { provider, minScore }: Verification,
  result: Record<string, unknown>,
  action: CaptchaAction,
): boolean => {
  if (provider === 'geetest') {
    return (
      result.status === 'success' &&
      result.result === 'success' &&
      result.reason !== 'bypass status'
    );
  }
  if (provider === 'prosopo') {
    // Test keys return a forced verdict even without checking the site's secret.
    return result.verified === true && result.testKey !== true && result.timedOut !== true;
  }
  if (result.success !== true) return false;
  if (provider === 'private-captcha') return result.code === 0;
  if (minScore !== undefined) {
    return (
      result.action === action &&
      typeof result.score === 'number' &&
      result.score >= minScore &&
      result.score <= 1
    );
  }
  return true;
};

// Select the verifier and its credentials exclusively from server configuration.
export const verifyCaptcha = async (
  env: CaptchaEnv,
  input: unknown,
  ip?: string,
  action: CaptchaAction = 'social',
): Promise<boolean> => {
  const config = resolveCaptcha(env);
  if (!config) return config === undefined;
  const token = getToken(config.provider, input);
  if (!token) return false;

  try {
    const url =
      config.provider === 'geetest'
        ? `${endpoints.geetest}?captcha_id=${encodeURIComponent(config.sitekey)}`
        : endpoints[config.provider];
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      ...(await requestOptions(config, token, ip)),
    });
    if (!response.ok) return false;
    return approved(config, (await response.json()) as Record<string, unknown>, action);
  } catch {
    return false;
  }
};
