import { describe, expect, it } from 'vitest';

import {
  getAdminLoginUrl,
  getAdminRedirect,
  getOAuthRedirect,
} from '../src/utils/login-redirect.js';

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

  it('includes the deployment prefix in dashboard return paths sent to OAuth', () => {
    const location = { origin, pathname: '/prefix/ui/login' };
    const external = 'https://blog.example.org/post';

    expect(getOAuthRedirect(null, location)).toBe('/prefix/ui/profile');
    expect(getOAuthRedirect('/ui/sites?site_id=blog', location)).toBe(
      '/prefix/ui/sites?site_id=blog',
    );
    expect(getOAuthRedirect(external, location)).toBe(external);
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
