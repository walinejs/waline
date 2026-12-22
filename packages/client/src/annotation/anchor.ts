import type { WalineCommentAnchor } from '@waline/api';

type TextAnchor = Extract<WalineCommentAnchor, { quote: unknown }>;
type ImageAnchor = Extract<WalineCommentAnchor, { version: 1; image: unknown }>;

interface ArticleIndex {
  baseURI: string;
  exclude: string;
  text: string;
  nodes: { node: Text; start: number }[];
  images: Map<HTMLImageElement, ImageAnchor>;
  quoteImages: { node: HTMLImageElement; offset: number }[];
}

const imageURL = (source: string, base: string): string | null => {
  try {
    const url = new URL(source, base);

    return /^https?:$/u.test(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
};

const imageAnchor = (node: HTMLImageElement): ImageAnchor | null => {
  const source = node.getAttribute('src') ?? node.currentSrc;
  const src = source && imageURL(source, node.baseURI);
  if (!src || src.length > 2048) return null;
  const alt = node.alt.slice(0, 200).replace(/[\uD800-\uDBFF]$/u, '');

  return { version: 1, image: { src, alt } };
};

// DOM Range offsets and JS string offsets are both UTF-16. Keep whitespace in code intact.
export const indexArticle = (root: HTMLElement, exclude: string, images: boolean): ArticleIndex => {
  const index: ArticleIndex = {
    baseURI: root.baseURI,
    exclude,
    text: '',
    nodes: [],
    images: new Map(),
    quoteImages: [],
  };
  if (root.closest(exclude)) return index;
  const walker = root.ownerDocument.createTreeWalker(
    root,
    // oxlint-disable-next-line no-bitwise
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    (node) => {
      if (node instanceof Element && node.matches(exclude)) return NodeFilter.FILTER_REJECT;

      return NodeFilter.FILTER_ACCEPT;
    },
  );

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text && node.length) {
      index.nodes.push({ node, start: index.text.length });
      index.text += node.data;
    } else if (node instanceof HTMLImageElement) {
      index.quoteImages.push({ node, offset: index.text.length });
      if (images) {
        const anchor = imageAnchor(node);
        if (anchor) index.images.set(node, anchor);
      }
    }
  }

  return index;
};

export const captureText = (index: ArticleIndex, range: Range): TextAnchor | null => {
  const exact = range.toString();
  if (!exact.trim() || exact.length > 1000) return null;

  // A selection can also start or end at a child offset of an element.
  const { startContainer, endContainer } = range;
  const first =
    startContainer instanceof Text
      ? index.nodes.find(({ node }) => node === startContainer)
      : index.nodes.find(({ node }) => range.intersectsNode(node));
  const last =
    endContainer instanceof Text
      ? index.nodes.findLast(({ node }) => node === endContainer)
      : index.nodes.findLast(({ node }) => range.intersectsNode(node));
  if (!first || !last) return null;
  const start = first.start + (first.node === startContainer ? range.startOffset : 0);
  const end = last.start + (last.node === endContainer ? range.endOffset : last.node.length);

  // Do not publish a selection that spans excluded content.
  if (index.text.slice(start, end) !== exact) return null;

  const images: number[] = [];
  for (const { node, offset } of index.quoteImages) {
    if (offset > end || images.length === 100) break;
    if (offset >= start && range.intersectsNode(node)) images.push(offset - start);
  }

  return {
    version: 1,
    position: { start, end },
    quote: {
      exact,
      ...(images.length ? { images } : {}),
      prefix: index.text.slice(Math.max(0, start - 32), start).replace(/^[\uDC00-\uDFFF]/u, ''),
      suffix: index.text.slice(end, end + 32).replace(/[\uD800-\uDBFF]$/u, ''),
    },
  };
};

const differsByOne = (original: string, edited: string): boolean => {
  if (original === edited) return false;
  let common = 0;
  while (common < original.length && original[common] === edited[common]) common += 1;

  return (
    original.slice(common + Number(original.length >= edited.length)) ===
    edited.slice(common + Number(edited.length >= original.length))
  );
};

// Only accept a single insertion, deletion or substitution between two unchanged contexts.
// The fixed-size search avoids an edit-distance matrix over the whole article.
const locateEdit = (
  text: string,
  { exact, prefix, suffix }: TextAnchor['quote'],
): TextAnchor['position'] | null => {
  if (exact.length < 12 || prefix.length < 8 || suffix.length < 8) return null;

  let match = null;
  for (let offset = text.indexOf(prefix); offset >= 0; offset = text.indexOf(prefix, offset + 1)) {
    const start = offset + prefix.length;
    for (const delta of [-1, 0, 1]) {
      const end = start + exact.length + delta;
      if (text.startsWith(suffix, end) && differsByOne(exact, text.slice(start, end))) {
        if (match) return null;
        match = { start, end };
      }
    }
  }

  return match;
};

const locate = (text: string, { quote, position }: TextAnchor): TextAnchor['position'] | null => {
  const { exact, prefix, suffix } = quote;
  const { start } = position;
  if (!exact) return null;
  if (start >= prefix.length && text.startsWith(prefix + exact + suffix, start - prefix.length)) {
    return position;
  }

  // After an edit, rank exact matches by contiguous context on each side. Never guess
  // between equally good matches or move a deleted phrase to an unrelated paragraph.
  let best = -1;
  let score = Math.min(8, Math.max(prefix.length, suffix.length)) - 1;
  for (let offset = text.indexOf(exact); offset >= 0; offset = text.indexOf(exact, offset + 1)) {
    const end = offset + exact.length;
    let left = 0;
    let right = 0;
    while (left < prefix.length && text[offset - left - 1] === prefix[prefix.length - left - 1]) {
      left += 1;
    }
    while (right < suffix.length && text[end + right] === suffix[right]) right += 1;

    if (left + right > score) {
      best = offset;
      score = left + right;
    } else if (left + right === score) {
      best = -1;
    }
  }

  if (best >= 0) return { start: best, end: best + exact.length };

  return locateEdit(text, quote);
};

// Ordered text offsets keep drawing many annotations independent of the number of preceding nodes.
const nodeAt = ({ nodes }: ArticleIndex, offset: number): ArticleIndex['nodes'][number] | null => {
  let low = 0;
  let high = nodes.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (nodes[middle].start <= offset) low = middle + 1;
    else high = middle;
  }
  if (!low) return null;
  const item = nodes[low - 1];

  return offset < item.start + item.node.length ? item : null;
};

export const resolveAnchor = (
  index: ArticleIndex,
  anchor: WalineCommentAnchor,
  ranges?: Map<string, Range>,
): Range | HTMLImageElement | null => {
  if ('image' in anchor) {
    const { src, alt } = anchor.image;
    const url = imageURL(src, index.baseURI);
    const matches = [...index.images].filter(([, { image }]) => image.src === url);
    const candidates =
      matches.length > 1 ? matches.filter(([, { image }]) => image.alt === alt) : matches;

    return candidates.length === 1 ? candidates[0][0] : null;
  }

  const position = locate(index.text, anchor);
  if (!position) return null;
  const { start, end } = position;
  // Two saved quotes may resolve to the same passage after the article is edited.
  const key = `${start}:${end}`;
  const existing = ranges?.get(key);
  if (existing) return existing;
  const first = nodeAt(index, start);
  const last = nodeAt(index, end - 1);
  if (!first || !last) return null;

  const range = first.node.ownerDocument.createRange();
  range.setStart(first.node, start - first.start);
  range.setEnd(last.node, end - last.start);

  if (range.toString() !== index.text.slice(start, end)) return null;
  ranges?.set(key, range);

  return range;
};
