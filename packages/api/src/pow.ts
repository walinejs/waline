import type { WalineCommentData } from './typings.js';
import { getFetchPrefix } from './utils.js';

export const solvePow = async (
  serverURL: string,
  signal?: AbortSignal,
): Promise<NonNullable<WalineCommentData['pow']>> => {
  const response = await fetch(`${getFetchPrefix(serverURL)}pow`, { signal });
  if (!response.ok) throw new Error('PoW unavailable');
  const { errno, data } = (await response.json()) as {
    errno: number;
    data?: Record<string, unknown>;
  };
  const { salt, challenge, max, expires, signature } = data ?? {};
  if (
    errno !== 0 ||
    typeof salt !== 'string' ||
    !/^[\w-]{22}$/u.test(salt) ||
    typeof challenge !== 'string' ||
    !/^[\w-]{43}$/u.test(challenge) ||
    typeof signature !== 'string' ||
    !/^[\w-]{43}$/u.test(signature) ||
    typeof expires !== 'number' ||
    !Number.isSafeInteger(expires) ||
    typeof max !== 'number' ||
    !Number.isInteger(max) ||
    max < 1 ||
    max > 4096
  ) {
    throw new Error('Invalid PoW challenge');
  }

  const target = atob(challenge.replaceAll('-', '+').replaceAll('_', '/'));
  const encoder = new TextEncoder();
  for (let answer = 0; answer < max; answer++) {
    signal?.throwIfAborted();
    // oxlint-disable-next-line no-await-in-loop -- Stop hashing as soon as the answer matches.
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${salt}:${answer}`));
    if (new Uint8Array(digest).every((byte, index) => byte === target.codePointAt(index))) {
      return { salt, answer, expires, signature };
    }
  }
  throw new Error('PoW verification failed');
};
