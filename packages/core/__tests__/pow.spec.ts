import { afterEach, describe, expect, it, vi } from 'vitest';

import { solvePow } from '../../api/src/pow.js';
import { createPow } from '../src/pow.js';

const settings = { POW_SECRET: 'test-secret', POW_MAX: '16' };

describe('comment proof of work', () => {
  // oxlint-disable-next-line vitest/no-hooks -- Restore the clock and fetch even on failure.
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('requires a secret and bounds the work and lifetime', () => {
    expect(createPow({})).toBeUndefined();
    expect(() => createPow({ ...settings, POW_MAX: '4097' })).toThrow('POW_MAX');
    expect(() => createPow({ ...settings, POW_TTL: '0' })).toThrow('POW_TTL');
  });

  it.each(['', '   '])('uses defaults for blank work and lifetime settings %j', async (value) => {
    vi.useFakeTimers({ now: 0 });
    const service = createPow({ ...settings, POW_MAX: value, POW_TTL: value });

    await expect(service?.issue()).resolves.toMatchObject({ max: 256, expires: 120 });
  });

  it('redraws out-of-range answers for non-power-of-two limits', async () => {
    const random = vi
      .spyOn(crypto, 'getRandomValues')
      .mockReturnValueOnce(new Uint8Array(16))
      .mockReturnValueOnce(new Uint16Array([3]))
      .mockReturnValueOnce(new Uint16Array([2]));
    const service = createPow({ ...settings, POW_MAX: '3' });
    const data = await service?.issue();

    expect(random).toHaveBeenCalledTimes(3);
    await expect(service?.consume({ ...data, answer: 2 })).resolves.toBe(true);
  });

  it('accepts a solution from the official client only once across requests', async () => {
    const data = await createPow(settings)?.issue();
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(Response.json({ errno: 0, data }));
    const proof = await solvePow('https://example.org/comments/');

    expect(transport).toHaveBeenCalledWith(
      'https://example.org/comments/api/pow',
      expect.anything(),
    );

    const service = createPow(settings);

    await expect(createPow({ POW_SECRET: 'different' })?.consume(proof)).resolves.toBe(false);
    await expect(service?.consume({ ...proof, answer: (proof.answer + 1) % 16 })).resolves.toBe(
      false,
    );
    await expect(service?.consume({ ...proof, expires: proof.expires - 1 })).resolves.toBe(false);
    await expect(service?.consume({ ...proof, signature: 'bad' })).resolves.toBe(false);

    const results = await Promise.all([
      service?.consume(proof),
      createPow(settings)?.consume(proof),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it.each([
    [0, true],
    [1000, true],
    [1001, false],
  ] as const)('checks a one-second proof issued at 999 ms after %i ms', async (elapsed, valid) => {
    vi.useFakeTimers({ now: 999 });
    const service = createPow({ ...settings, POW_MAX: '1', POW_TTL: '1' });
    const data = await service?.issue();
    vi.advanceTimersByTime(elapsed);

    expect(data?.expires).toBe(2);
    await expect(service?.consume({ ...data, answer: 0 })).resolves.toBe(valid);
  });

  it('rejects expired proofs and excessive client work', async () => {
    vi.useFakeTimers({ now: 0 });
    const service = createPow({ ...settings, POW_MAX: '1' });
    const data = await service?.issue();
    vi.advanceTimersByTime(120_000);

    await expect(service?.consume({ ...data, answer: 0 })).resolves.toBe(false);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ errno: 0, data: { ...data, max: 4097 } }),
    );

    await expect(solvePow('https://example.org')).rejects.toThrow('Invalid PoW challenge');
  });
});
