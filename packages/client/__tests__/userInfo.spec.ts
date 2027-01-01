// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from 'vitest';

describe('cached user identity', () => {
  it.each([
    [{ objectId: '001' }, { id: '001', token: 'session' }],
    [
      { id: 1, objectId: '1' },
      { id: 1, token: 'session' },
    ],
    [{ id: 1, objectId: '001' }, {}],
    [{ objectId: {} }, {}],
  ])('migrates a legacy profile or drops an ambiguous identity (%j)', async (profile, expected) => {
    vi.resetModules();
    localStorage.setItem('WALINE_USER', JSON.stringify({ ...profile, token: 'session' }));
    onTestFinished(() => localStorage.clear());
    const { useUserInfo: readUser } = await import('../src/composables/userInfo.js');

    expect(readUser().value).toStrictEqual(expected);

    await vi.waitFor(() =>
      expect(JSON.parse(localStorage.getItem('WALINE_USER')!)).toStrictEqual(expected),
    );
  });
});
