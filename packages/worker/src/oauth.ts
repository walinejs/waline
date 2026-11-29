import { validateOAuthRedirect, WalineError } from '@waline/core';
import type { OAuthServiceInfo } from '@waline/core';

import type { WalineWorkerBindings } from './types.js';

export const oauthBaseUrl = (bindings: WalineWorkerBindings): string =>
  (bindings.OAUTH_URL ?? 'https://oauth.lithub.cc').replace(/\/$/u, '');

export const discoverOAuthServices = async (
  bindings: WalineWorkerBindings,
): Promise<OAuthServiceInfo[]> => {
  const response = await fetch(oauthBaseUrl(bindings), { signal: AbortSignal.timeout(3000) });

  if (!response.ok) throw new WalineError('OAUTH_FAILED', 502);

  const payload = (await response.json()) as { services?: OAuthServiceInfo[] };

  if (!Array.isArray(payload.services)) throw new WalineError('OAUTH_FAILED', 502);

  return payload.services.filter(
    (service) =>
      typeof service?.name === 'string' &&
      /^[a-z][a-z0-9-]*$/u.test(service.name) &&
      (service.origin === undefined || typeof service.origin === 'string'),
  );
};

export const oauthDestination = (
  redirect: string | string[] | undefined,
  bindings: WalineWorkerBindings,
  secureDomains: string[] | undefined,
): string | undefined => {
  if (redirect === undefined || redirect === '') return undefined;

  const destination = validateOAuthRedirect(redirect, {
    serverUrl: bindings.SERVER_URL,
    secureDomains,
  });

  if (!destination) throw new WalineError('Invalid OAuth redirect', 400);

  return destination;
};

export const addOAuthToken = (destination: string, token: string, origin: string): string => {
  const url = new URL(destination, origin);
  url.searchParams.set('token', token);

  return url.href;
};
