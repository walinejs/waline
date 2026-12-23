import { describe, expect, it } from 'vitest';

import { readAnchor, serializeAnchor } from '../src/utils/anchor.js';

const anchor = {
  version: 1,
  position: { start: 3, end: 6 },
  quote: { exact: '😀中', prefix: '前文。', suffix: '后' },
};

describe('inline image quote metadata', () => {
  it('round-trips image positions without changing the original quote', () => {
    const mixed = { ...anchor, quote: { ...anchor.quote, images: [0, 2, 2, 3] } };

    expect(readAnchor(serializeAnchor(mixed))).toStrictEqual(mixed);
    expect(readAnchor(serializeAnchor(anchor))).toStrictEqual(anchor);
  });

  it.each([
    { images: [1] },
    { images: [4] },
    { images: [2, 0] },
    { images: [0.5] },
    { images: [Number.NaN] },
    { images: Array.from({ length: 101 }, () => 0) },
  ])('rejects out-of-contract image positions ($images)', ({ images }) => {
    const malformed = { ...anchor, quote: { ...anchor.quote, images } };

    expect(() => serializeAnchor(malformed)).toThrow(expect.objectContaining({ status: 400 }));
    expect(readAnchor(JSON.stringify(malformed))).toBeUndefined();
  });
});
