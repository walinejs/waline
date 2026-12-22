// @vitest-environment jsdom
import { describe, expect, it, onTestFinished } from 'vitest';

import type { RegionAnchor } from '../src/annotation/imageRegion.js';
import { between, imageBounds, locateRegion, pointOnImage } from '../src/annotation/imageRegion.js';

const anchor: RegionAnchor = {
  version: 2,
  image: {
    src: '/diagram.png',
    alt: '',
    width: 1200,
    height: 600,
    rect: { x: 0.25, y: 0.1, width: 0.5, height: 0.2 },
  },
};

const fixture = (): HTMLImageElement => {
  const image = document.createElement('img');
  image.src = '/diagram.png';
  image.style.objectFit = 'contain';
  Object.defineProperties(image, {
    naturalWidth: { value: 1200, configurable: true },
    naturalHeight: { value: 600, configurable: true },
  });
  image.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
  document.body.append(image);
  onTestFinished(() => image.remove());

  return image;
};

const coordinates = (rect: DOMRect | null): number[] | null =>
  rect && [rect.x, rect.y, rect.width, rect.height];

describe('image region geometry', () => {
  it('uses the drawn image, not the contain letterbox, after resize', () => {
    const image = fixture();

    expect(coordinates(locateRegion(image, anchor))).toEqual([100, 70, 200, 40]);

    image.getBoundingClientRect = () => new DOMRect(0, 0, 300, 300);

    expect(coordinates(locateRegion(image, anchor))).toEqual([75, 90, 150, 30]);
  });

  it('accounts for the image content box and non-centered object position', () => {
    const image = fixture();
    image.style.objectPosition = '50% 100%';
    image.style.border = '10px solid';

    expect(coordinates(imageBounds(image))).toEqual([10, 100, 380, 190]);
  });

  it('omits regions on a different composition or cropping mode', () => {
    const image = fixture();
    Object.defineProperty(image, 'naturalHeight', { value: 700, configurable: true });

    expect(locateRegion(image, anchor)).toBeNull();

    image.style.objectFit = 'cover';

    expect(imageBounds(image)).toBeNull();

    image.style.objectFit = 'contain';
    Object.defineProperty(image, 'currentSrc', { value: 'https://example.org/thumbnail.png' });

    expect(imageBounds(image)).toBeNull();
  });

  it('normalizes opposite corners and clamps the pointer to the image', () => {
    const bounds = new DOMRect(10, 20, 200, 200);
    const lowerRight = pointOnImage(bounds, 500, 500);
    const upperLeft = pointOnImage(bounds, 60, 70);

    expect(between(lowerRight, upperLeft)).toEqual({ x: 0.25, y: 0.25, width: 0.75, height: 0.75 });
  });
});
