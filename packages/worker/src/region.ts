import type { WalineServices } from '@waline/core';

import type { WalineWorkerBindings } from './types.js';

export const createRegionService = ({
  REGION_LOOKUP_URL: endpoint,
  REGION_LOOKUP_TOKEN: token,
}: WalineWorkerBindings): WalineServices['region'] => {
  if (!endpoint) return undefined;

  const base = new URL(endpoint);
  if (base.protocol !== 'https:' || base.username || base.password) {
    throw new TypeError('REGION_LOOKUP_URL must be an HTTPS URL without credentials');
  }

  const cache = new Map<string, Promise<string>>();
  const resolveAddress = async (ip: string, depth: number): Promise<string> => {
    const url = new URL(base);
    url.searchParams.set('ip', ip);
    url.searchParams.set('depth', String(depth));

    try {
      const response = await fetch(url, {
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(2000),
      });

      if (!response.ok) return '';

      const { address } = (await response.json()) as { address?: unknown };

      return typeof address === 'string' ? address : '';
    } catch {
      return '';
    }
  };

  return {
    async lookup(ip, depth): Promise<string> {
      const key = `${ip}|${depth}`;
      const cached = cache.get(key);
      if (cached) return cached;

      const address = resolveAddress(ip, depth);
      cache.set(key, address);

      return address;
    },
  };
};
