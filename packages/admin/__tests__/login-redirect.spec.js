import { describe, expect, it } from 'vitest';

import { getAdminLoginUrl, getAdminRedirect } from '../src/utils/login-redirect.js';

const origin = 'https://example.com';

describe('admin login return path', () => {
  it('preserves site and discussion selection without forwarding credentials', () => {
    const login = getAdminLoginUrl({
      pathname: '/prefix/ui/sites',
      search: '?site_id=blog&token=secret&path=%2Fhello%3Fkey%3Dvalue',
    });
    const target = new URL(login, origin);

    expect(target.pathname).toBe('/prefix/ui/login');
    expect(target.searchParams.get('redirect')).toBe(
      '/ui/sites?site_id=blog&path=%2Fhello%3Fkey%3Dvalue',
    );
  });

  it('keeps a router-relative admin path for deployments under a prefix', () => {
    expect(getAdminRedirect('/ui/profile?tab=settings#account', origin)).toBe(
      '/ui/profile?tab=settings#account',
    );
    expect(getAdminRedirect('/ui', origin)).toBe('/ui');
  });

  it.each(['//example.com/ui', '/other', '/uix', '/ui/../other', '/ui/%2e%2e/other'])(
    'rejects %s as an admin return path',
    (path) => {
      expect(getAdminRedirect(path, origin)).toBeNull();
    },
  );
});
