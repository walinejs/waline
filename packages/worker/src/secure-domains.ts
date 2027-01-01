import { matchesSecureDomain, WalineError } from '@waline/core';
import type { WalineContext } from '@waline/core';

export const checkRequestDomain = (
  path: string,
  { referrer, origin, state }: WalineContext,
  domains: string[] = [],
): void => {
  if (!domains.length || ['/api/comment/rss', '/api/oauth'].includes(path)) {
    return;
  }

  // A direct link from a mail client has no page origin. Core verifies the email and token.
  if (path === '/api/verification' && !referrer && !origin) return;

  let hostname: string;
  try {
    ({ hostname } = new URL(referrer ?? origin ?? ''));
  } catch {
    throw new WalineError('FORBIDDEN', 403);
  }

  // Local development and OAuth exceptions apply only to requests, never to stored page URLs.
  const allowed =
    domains.some((domain) => matchesSecureDomain(domain, hostname)) ||
    ['localhost', '127.0.0.1'].includes(hostname) ||
    state.oauthServices?.some((service) => service.origin === hostname);
  if (!allowed) throw new WalineError('FORBIDDEN', 403);
};
