import { afterEach, describe, expect, it, vi } from 'vitest';

import { createVpnDetection } from '../src/vpndetection.js';

const settings = { VPNDETECTION_KEY: 'test-key' };
const answers = (body: unknown, init?: ResponseInit) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(body, init));

describe('comments sent through a VPN or Tor', () => {
  // oxlint-disable-next-line vitest/no-hooks -- Restore fetch even on failure.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is off without a key and refuses an unknown kind', () => {
    expect(createVpnDetection({})).toBeUndefined();
    expect(createVpnDetection({ VPNDETECTION_KEY: ' ' })).toBeUndefined();
    expect(() => createVpnDetection({ ...settings, VPNDETECTION_REVIEW: 'vpn,proxy' })).toThrow(
      'VPNDETECTION_REVIEW',
    );
  });

  it.each([
    ['', { is_vpn: true, is_tor: false }, true],
    ['', { is_vpn: false, is_tor: true }, true],
    ['', { is_vpn: false, is_tor: false }, false],
    ['', { is_tor: false }, false],
    ['tor', { is_vpn: true, is_tor: false }, false],
    [' Tor , VPN ', { is_vpn: true, is_tor: false }, true],
  ])('with VPNDETECTION_REVIEW=%j reads %j as %j', async (kinds, answer, expected) => {
    answers(answer);

    await expect(
      createVpnDetection({ ...settings, VPNDETECTION_REVIEW: kinds })?.check('203.0.113.7'),
    ).resolves.toBe(expected);
  });

  it('sends the address and the key alone', async () => {
    const request = answers({ is_vpn: false, is_tor: false });
    await createVpnDetection(settings)?.check('::ffff:203.0.113.7');

    expect(request).toHaveBeenCalledExactlyOnceWith(
      'https://api.vpndetection.io/203.0.113.7',
      expect.objectContaining({
        headers: { authorization: 'Bearer test-key', 'user-agent': 'waline-vpndetection' },
        redirect: 'manual',
      }),
    );
  });

  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '::1', 'fd00::1', 'unknown'])(
    'never looks up %s',
    async (ip) => {
      const request = answers({ is_vpn: true });

      await expect(createVpnDetection(settings)?.check(ip)).resolves.toBe(false);
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('rejects when the key is refused or its quota is used up', async () => {
    answers({ error: 'quota' }, { status: 429 });

    await expect(createVpnDetection(settings)?.check('203.0.113.7')).rejects.toThrow('429');
  });
});
