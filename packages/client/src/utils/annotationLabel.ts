import type { WalineCommentAnchor } from '@waline/api';

export const annotationLabel = (anchor: WalineCommentAnchor): string =>
  'quote' in anchor ? anchor.quote.exact : anchor.image.alt || anchor.image.src;
