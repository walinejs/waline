import type { WalineCommentAnchor } from '@waline/api';

export type RegionAnchor = Extract<WalineCommentAnchor, { version: 2 }>;
export type ImageRegion = RegionAnchor['image']['rect'];
export interface RegionPoint {
  x: number;
  y: number;
}

// Art-directed sources can have the same URL/alt in the DOM but a different crop.
const supportedImage = (image: HTMLImageElement): boolean =>
  image.naturalWidth > 0 &&
  image.naturalHeight > 0 &&
  !image.closest('picture') &&
  (!image.currentSrc || image.currentSrc === image.src);

const positionFactor = (value: string | undefined, start: string, end: string): number | null => {
  if (value === start) return 0;
  if (value === end) return 1;
  if (value === 'center') return 0.5;
  if (value && /^\d+(?:\.\d+)?%$/u.test(value)) return Number(value.slice(0, -1)) / 100;

  return null;
};

const px = (value: string): number => Number(value.replace(/px$/u, '')) || 0;

export const imageBounds = (image: HTMLImageElement): DOMRect | null => {
  if (!supportedImage(image)) return null;
  const box = image.getBoundingClientRect();
  const style = getComputedStyle(image);
  const left = px(style.borderLeftWidth) + px(style.paddingLeft);
  const right = px(style.borderRightWidth) + px(style.paddingRight);
  const top = px(style.borderTopWidth) + px(style.paddingTop);
  const bottom = px(style.borderBottomWidth) + px(style.paddingBottom);
  const width = box.width - left - right;
  const height = box.height - top - bottom;

  if (width <= 0 || height <= 0) return null;
  if (!style.objectFit || style.objectFit === 'fill') {
    return new DOMRect(box.left + left, box.top + top, width, height);
  }
  if (style.objectFit !== 'contain') return null;
  const [horizontal, vertical] = (style.objectPosition || '50% 50%').split(/\s+/u);
  const x = positionFactor(horizontal, 'left', 'right');
  const y = positionFactor(vertical, 'top', 'bottom');
  if (x === null || y === null) return null;
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const drawnWidth = image.naturalWidth * scale;
  const drawnHeight = image.naturalHeight * scale;

  return new DOMRect(
    box.left + left + (width - drawnWidth) * x,
    box.top + top + (height - drawnHeight) * y,
    drawnWidth,
    drawnHeight,
  );
};

export const currentRegionBounds = (
  root: HTMLElement | null,
  target: {
    image: HTMLImageElement;
    anchor: { image: { src: string } };
    width: number;
    height: number;
  },
): DOMRect | null => {
  const { image, anchor, width, height } = target;
  if (
    !root?.contains(image) ||
    image.src !== anchor.image.src ||
    image.naturalWidth !== width ||
    image.naturalHeight !== height
  ) {
    return null;
  }

  return imageBounds(image);
};

export const regionBox = (box: DOMRect, { x, y, width, height }: ImageRegion): DOMRect =>
  new DOMRect(
    box.left + box.width * x,
    box.top + box.height * y,
    box.width * width,
    box.height * height,
  );

export const locateRegion = (image: HTMLImageElement, anchor: RegionAnchor): DOMRect | null => {
  const box = imageBounds(image);
  const { width, height, rect } = anchor.image;
  if (!box || image.naturalWidth * height !== image.naturalHeight * width) return null;

  return regionBox(box, rect);
};

export const unit = (value: number): number => Math.min(1, Math.max(0, value));

export const pointOnImage = (box: DOMRect, x: number, y: number): RegionPoint => ({
  x: unit((x - box.left) / box.width),
  y: unit((y - box.top) / box.height),
});

export const between = (a: RegionPoint, b: RegionPoint): ImageRegion => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
});
