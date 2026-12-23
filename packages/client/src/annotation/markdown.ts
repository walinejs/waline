import type { WalineCommentAnchor, WalineRootComment } from '@waline/api';

import { annotationLabel } from '../utils/annotationLabel.js';

const legacy = Symbol('waline-markdown-anchor');
type LegacyComment = WalineRootComment & { [legacy]?: boolean };

const validSource = (src: unknown): boolean => {
  if (typeof src !== 'string' || src.length > 2048 || /[\s\\]/u.test(src)) return false;
  if (src.startsWith('/')) return !src.startsWith('//');
  if (!/^https?:\/\//iu.test(src)) return false;
  const url = new URL(src);

  return !url.username && !url.password;
};

const validImageOffsets = (images: number[] | undefined, exact: string): boolean =>
  images === undefined ||
  (Array.isArray(images) &&
    images.length <= 100 &&
    images.every(
      (offset, index) =>
        Number.isSafeInteger(offset) &&
        offset >= 0 &&
        offset <= exact.length &&
        (index === 0 || offset >= images[index - 1]) &&
        !/^[\uDC00-\uDFFF]/u.test(exact.slice(offset, offset + 1)),
    ));

const valid = (input: unknown): input is WalineCommentAnchor => {
  const value = input as WalineCommentAnchor | null;
  if (value?.version !== 1) return false;
  if ('image' in value) {
    if ('quote' in value || 'position' in value) return false;
    const { src, alt } = value.image;
    return validSource(src) && typeof alt === 'string' && alt.length <= 200;
  }
  const { exact, prefix, suffix, images } = value.quote;
  const { start, end } = value.position;

  return (
    typeof exact === 'string' &&
    Boolean(exact.trim()) &&
    exact.length <= 1000 &&
    typeof prefix === 'string' &&
    typeof suffix === 'string' &&
    prefix.length <= 32 &&
    suffix.length <= 32 &&
    Number.isSafeInteger(start) &&
    start >= 0 &&
    Number.isSafeInteger(end) &&
    end - start === exact.length &&
    validImageOffsets(images, exact)
  );
};

export const encodeQuote = (anchor: WalineCommentAnchor, body: string): string => {
  const bytes = new TextEncoder().encode(JSON.stringify(anchor));
  const encoded = btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/[=]+$/u, '');
  const label = annotationLabel(anchor);
  // A quote may contain Markdown, markup or line breaks. Never interpret it as part of the post.
  const plain = label
    .slice(0, 120)
    .replace(/[\uD800-\uDBFF]$/u, '')
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/[!-/:-@[-`{-~]/gu, (char) => `&#${char.codePointAt(0) ?? 0};`);

  return `> [「${plain}」](#waline-annotation-v1-${encoded})\n\n${body}`;
};

export const isMarkdownQuote = (comment: LegacyComment): boolean => Boolean(comment[legacy]);

// Only consume a complete, leading quote, never links in arbitrary content.
export const readQuote = (comment: LegacyComment): void => {
  // Older SQL/CSV servers may return an empty reply ID on root comments.
  if ('rid' in comment && (comment.rid == null || comment.rid === '')) delete comment.rid;
  comment.children ??= [];
  if (comment.anchor || !comment.comment.startsWith('<blockquote>')) return;

  const header =
    /^<blockquote>\s*<p><a(?:\s+[\w:-]+="[^"]*")*\s+href="#waline-annotation-v1-([\w-]{1,18000})"[^>]*>「[^<]*」<\/a><\/p>\s*<\/blockquote>\s*/u.exec(
      comment.comment,
    );

  if (!header) return;
  try {
    const encoded = header[1].replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(encoded), (char) => char.codePointAt(0) ?? 0);
    const anchor: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!valid(anchor)) return;

    comment.anchor = anchor;
    comment[legacy] = true;
    comment.comment = comment.comment.slice(header[0].length);
    if (comment.orig) {
      comment.orig = comment.orig.replace(
        /^> \[「[^\n]*」\]\(#waline-annotation-v1-[\w-]+\)\r?\n\r?\n/u,
        '',
      );
    }
  } catch {
    // A malformed marker is an ordinary comment.
  }
};
