import { badRequest } from '../error.js';
import type { WalineCommentAnchor } from '../types.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isText = (value: unknown, limit: number): value is string =>
  typeof value === 'string' && value.length <= limit;

const isImageSource = (value: unknown): value is string => {
  if (!isText(value, 2048) || /[\s\\]/u.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');

  if (!/^https?:\/\//iu.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
};

// Construct a fresh object so untrusted extra fields never reach storage or the public API.
const normalizeAnchor = (value: unknown): WalineCommentAnchor | undefined => {
  if (!isRecord(value) || value.version !== 1) return;
  const { image, quote, position } = value;
  if (image !== undefined) {
    if (!isRecord(image) || quote !== undefined || position !== undefined) return;
    const { src, alt } = image;
    if (!isImageSource(src) || !isText(alt, 200)) return;

    return { version: 1, image: { src, alt } };
  }
  if (!isRecord(quote) || !isRecord(position)) return;
  const { exact, prefix, suffix } = quote;
  const { start, end } = position;
  if (
    !isText(exact, 1000) ||
    !exact.trim() ||
    !isText(prefix, 32) ||
    !isText(suffix, 32) ||
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end - start !== exact.length
  ) {
    return;
  }

  return { version: 1, quote: { exact, prefix, suffix }, position: { start, end } };
};

export const serializeAnchor = (value: unknown): string => {
  const anchor = normalizeAnchor(value);
  if (!anchor) return badRequest({ field: 'anchor' });

  return JSON.stringify(anchor);
};

export const readAnchor = (stored: string | null | undefined): WalineCommentAnchor | undefined => {
  if (!stored) return;
  try {
    return normalizeAnchor(JSON.parse(stored));
  } catch {
    // An invalid import must not prevent readers from opening the comment thread.
  }
};
