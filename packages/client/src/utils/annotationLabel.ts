import type { WalineCommentAnchor } from '@waline/api';

export const annotationLabel = (anchor: WalineCommentAnchor): string => {
  if (!('quote' in anchor)) return anchor.image.alt || anchor.image.src;
  const { exact, images } = anchor.quote;
  if (!Array.isArray(images)) return exact;

  let label = '';
  let cursor = 0;
  for (const offset of images.slice(0, 100)) {
    if (
      !Number.isSafeInteger(offset) ||
      offset < cursor ||
      offset > exact.length ||
      /^[\uDC00-\uDFFF]/u.test(exact.slice(offset, offset + 1))
    ) {
      return exact;
    }
    label += `${exact.slice(cursor, offset)}[图片]`;
    cursor = offset;
  }

  return label + exact.slice(cursor);
};
