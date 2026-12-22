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

const isDimension = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const isFraction = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

const isImageOffsets = (value: unknown, exact: string): value is number[] => {
  if (!Array.isArray(value) || value.length > 100) return false;
  const offsets: unknown[] = value;
  let previous = 0;
  for (const offset of offsets) {
    if (
      typeof offset !== 'number' ||
      !Number.isSafeInteger(offset) ||
      offset < previous ||
      offset > exact.length ||
      /^[\uDC00-\uDFFF]/u.test(exact.slice(offset, offset + 1))
    ) {
      return false;
    }
    previous = offset;
  }

  return true;
};

// Construct a fresh object so untrusted extra fields never reach storage or the public API.
const normalizeAnchor = (value: unknown): WalineCommentAnchor | undefined => {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2)) return;
  const { image, quote, position } = value;
  if (image !== undefined) {
    if (!isRecord(image) || quote !== undefined || position !== undefined) return;
    const { src, alt } = image;
    if (!isImageSource(src) || !isText(alt, 200)) return;

    if (value.version === 1) return { version: 1, image: { src, alt } };

    const { width, height, rect } = image;
    if (!isDimension(width) || !isDimension(height) || !isRecord(rect)) return;
    const { x, y, width: rectWidth, height: rectHeight } = rect;
    if (
      !isFraction(x) ||
      !isFraction(y) ||
      !isFraction(rectWidth) ||
      !isFraction(rectHeight) ||
      rectWidth === 0 ||
      rectHeight === 0 ||
      x + rectWidth > 1 ||
      y + rectHeight > 1
    ) {
      return;
    }

    return {
      version: 2,
      image: { src, alt, width, height, rect: { x, y, width: rectWidth, height: rectHeight } },
    };
  }
  if (value.version !== 1 || !isRecord(quote) || !isRecord(position)) return;
  const { exact, prefix, suffix, images } = quote;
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

  if (images !== undefined && !isImageOffsets(images, exact)) return;

  return {
    version: 1,
    quote: { exact, prefix, suffix, ...(images?.length ? { images: [...images] } : {}) },
    position: { start, end },
  };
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
