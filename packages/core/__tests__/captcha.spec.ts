import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getCaptchaConfig, verifyCaptcha } from '../src/captcha.js';

const env = {
  CAPTCHA_PROVIDER: 'hcaptcha',
  CAPTCHA_KEY: 'public',
  CAPTCHA_SECRET: 'private',
};
const input = { captcha: 'solution' };
const ip = '192.0.2.1';

const stubFetch = (result?: unknown) => {
  const transport = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json(result ?? { success: true }));
  onTestFinished(() => {
    transport.mockRestore();
  });
  return transport;
};

describe(verifyCaptcha, () => {
  it('disables verification only when no provider is configured', async () => {
    const transport = stubFetch();

    await expect(verifyCaptcha({}, {})).resolves.toBe(true);
    await expect(verifyCaptcha({ CAPTCHA_PROVIDER: 'turnstile' }, input)).resolves.toBe(false);
    await expect(verifyCaptcha({ CAPTCHA_SECRET: 'private' }, input)).resolves.toBe(false);
    await expect(verifyCaptcha({ ...env, CAPTCHA_PROVIDER: 'constructor' }, input)).resolves.toBe(
      false,
    );
    await expect(
      verifyCaptcha({ ...env, CAPTCHA_KEY: '', TURNSTILE_SECRET: 'old' }, input),
    ).resolves.toBe(false);
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([undefined, null, 42, {}, ['token'], '  '])(
    'rejects an invalid token %j',
    async (captcha) => {
      const transport = stubFetch();

      await expect(verifyCaptcha(env, { captcha, turnstile: 'other' })).resolves.toBe(false);
      expect(transport).not.toHaveBeenCalled();
    },
  );

  it('keeps Turnstile first for legacy deployments and only accepts its own token', async () => {
    const legacy = { TURNSTILE_SECRET: 'first', RECAPTCHA_V3_SECRET: 'second' };
    const transport = stubFetch();

    expect(getCaptchaConfig(legacy)).toBeUndefined();
    await expect(verifyCaptcha(legacy, { recaptchaV3: 'wrong' })).resolves.toBe(false);
    await expect(verifyCaptcha(legacy, { turnstile: 'correct' }, ip)).resolves.toBe(true);
    expect(transport).toHaveBeenCalledExactlyOnceWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({
        body: new URLSearchParams({ secret: 'first', response: 'correct', remoteip: ip }),
      }),
    );
  });

  it.each([
    ['hcaptcha', 'https://api.hcaptcha.com/siteverify', { remoteip: ip, sitekey: 'public' }],
    ['captcha-fox', 'https://api.captchafox.com/siteverify', { remoteIp: ip, sitekey: 'public' }],
    ['turnstile', 'https://challenges.cloudflare.com/turnstile/v0/siteverify', { remoteip: ip }],
    ['recaptcha', 'https://recaptcha.net/recaptcha/api/siteverify', { remoteip: ip }],
  ] as const)(
    'uses a server-selected %s endpoint with form data',
    async (provider, url, fields) => {
      const transport = stubFetch();
      const config = { ...env, CAPTCHA_PROVIDER: provider, TURNSTILE_SECRET: 'legacy' };

      expect(getCaptchaConfig(config)).toStrictEqual({ provider, sitekey: 'public' });
      await expect(verifyCaptcha(config, { ...input, provider: 'other' }, ip)).resolves.toBe(true);
      expect(transport).toHaveBeenCalledExactlyOnceWith(
        url,
        expect.objectContaining({
          method: 'POST',
          redirect: 'manual',
          signal: expect.any(AbortSignal),
          body: new URLSearchParams({ secret: 'private', response: 'solution', ...fields }),
        }),
      );
    },
  );

  it('uses the Friendly Captcha v2 API key and site key', async () => {
    const transport = stubFetch();

    await expect(
      verifyCaptcha({ ...env, CAPTCHA_PROVIDER: 'friendly-captcha' }, input),
    ).resolves.toBe(true);
    expect(transport).toHaveBeenCalledWith(
      'https://global.frcapi.com/api/v2/captcha/siteverify',
      expect.objectContaining({
        body: JSON.stringify({ response: 'solution', sitekey: 'public' }),
        headers: { 'Content-Type': 'application/json', 'X-API-Key': 'private' },
      }),
    );
  });

  it('signs the GeeTest challenge and forwards only the four expected fields', async () => {
    const config = { ...env, CAPTCHA_PROVIDER: 'geetest' };
    const proof = {
      lot_number: 'lot',
      captcha_output: 'output',
      pass_token: 'pass',
      gen_time: '1700000000',
    };
    const captcha = JSON.stringify({ ...proof, sign_token: 'ignored', captcha_id: 'ignored' });
    const result = { status: 'success', result: 'success' };
    const transport = stubFetch(result);
    transport.mockResolvedValueOnce(Response.json({ ...result, reason: 'bypass status' }));

    await expect(verifyCaptcha(config, { captcha: 'invalid' })).resolves.toBe(false);
    await expect(verifyCaptcha(config, { captcha: '{}' })).resolves.toBe(false);
    expect(transport).not.toHaveBeenCalled();
    await expect(verifyCaptcha(config, { captcha })).resolves.toBe(false);
    await expect(verifyCaptcha(config, { captcha })).resolves.toBe(true);
    expect(transport).toHaveBeenCalledWith(
      'https://gcaptcha4.geetest.com/validate?captcha_id=public',
      expect.objectContaining({
        body: new URLSearchParams({
          ...proof,
          sign_token: 'c162f3b319e2f38630e22c00b6c9bc68acbc1bf9a5f0e891fc10466190c1ae7f',
        }),
      }),
    );
  });

  it('requires a zero status code from Private Captcha', async () => {
    const config = { ...env, CAPTCHA_PROVIDER: 'private-captcha' };
    const transport = stubFetch({ success: true, code: 0 });
    transport.mockResolvedValueOnce(Response.json({ success: true, code: 1 }));

    await expect(verifyCaptcha(config, input)).resolves.toBe(false);
    await expect(verifyCaptcha(config, input)).resolves.toBe(true);
    expect(transport).toHaveBeenCalledWith(
      'https://api.privatecaptcha.com/verify',
      expect.objectContaining({
        body: 'solution',
        headers: { 'X-API-Key': 'private', 'X-PC-Sitekey': 'public' },
      }),
    );
  });

  it('checks the Prosopo verdict and rejects test keys and timeouts', async () => {
    const config = { ...env, CAPTCHA_PROVIDER: 'prosopo' };
    const transport = stubFetch({ verified: true });
    transport
      .mockResolvedValueOnce(Response.json({ verified: true, testKey: true }))
      .mockResolvedValueOnce(Response.json({ verified: true, timedOut: true }));

    await expect(verifyCaptcha(config, input, ip)).resolves.toBe(false);
    await expect(verifyCaptcha(config, input, ip)).resolves.toBe(false);
    await expect(verifyCaptcha(config, input, ip)).resolves.toBe(true);
    expect(transport).toHaveBeenCalledWith(
      'https://api.prosopo.io/siteverify',
      expect.objectContaining({
        body: JSON.stringify({ secret: 'private', token: 'solution', ip }),
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });

  it.each([
    [0.5, 'social', undefined, true],
    [0.5, 'social', '0.6', false],
    [0.4, 'social', '0.3', true],
    [0.9, 'login', undefined, false],
    [undefined, 'social', '0', false],
    [1, 'social', 'invalid', false],
  ] as const)(
    'validates v3 score %s, action %s and threshold %s',
    async (score, action, min, expected) => {
      stubFetch({ success: true, score, action });
      const config = { ...env, CAPTCHA_PROVIDER: 'recaptcha-v3', CAPTCHA_MIN_SCORE: min };

      await expect(verifyCaptcha(config, input)).resolves.toBe(expected);
    },
  );

  it('rejects transport failures', async () => {
    stubFetch().mockRejectedValueOnce(new Error('timeout'));

    await expect(verifyCaptcha(env, input)).resolves.toBe(false);
  });

  it.each([
    Response.json({ success: true }, { status: 503 }),
    new Response('not JSON'),
    Response.json({ success: 'true' }),
    Response.json({ success: false }),
  ])('rejects provider errors and unexpected responses %#', async (result) => {
    stubFetch().mockResolvedValueOnce(result);

    await expect(verifyCaptcha(env, input)).resolves.toBe(false);
  });
});
