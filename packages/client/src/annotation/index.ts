import type { GetCommentOptions, WalineAnchorItem, WalineRootComment } from '@waline/api';
import { getComment, getCommentAnchors } from '@waline/api';

import { createAnnotationDOM } from './dom.js';
import { encodeQuote, isMarkdownQuote, readQuote } from './markdown.js';

export interface AnnotationOptions {
  /** The article container. Only its eligible text is shared with the server. */
  root: string | HTMLElement;
  /** Additional selectors to omit from the text index. */
  exclude?: string[];
  /** Enable image annotations. Image URLs are stored in the comment. */
  images?: boolean;
  /** Enable image-region selection on compatible native servers, when images are enabled. */
  imageRegions?: boolean;
  /** Show count badges by default. 'popover' hides them. 'sidebar' is an alias for 'badge'. */
  display?: 'badge' | 'popover' | 'sidebar';
  /** Use markdown explicitly with servers that reject unknown comment list types. */
  storage?: 'auto' | 'native' | 'markdown';
}

interface AnnotationIndex {
  anchors: WalineAnchorItem[];
  markdown: boolean;
  imageRegions: boolean;
  threads: Map<string, WalineRootComment>;
}

type RequestOptions = Omit<GetCommentOptions, 'ids' | 'page' | 'pageSize' | 'sortBy'>;

const loadIndex = async (
  options: RequestOptions,
  storage: AnnotationOptions['storage'],
): Promise<AnnotationIndex> => {
  const result: AnnotationIndex = {
    anchors: [],
    markdown: storage === 'markdown',
    imageRegions: false,
    threads: new Map(),
  };
  let page = 1;
  let totalPages = 1;
  // The legacy server treats unknown list types as a regular comment list.
  // Only a successful, recognizable page may trigger compatibility mode.
  while (page <= totalPages) {
    options.signal?.throwIfAborted();
    // oxlint-disable-next-line no-await-in-loop
    const response = await (result.markdown
      ? getComment({ ...options, page, pageSize: 100, sortBy: 'insertedAt_desc' })
      : getCommentAnchors({ ...options, page }));
    if (
      response.page !== page ||
      !Number.isSafeInteger(response.totalPages) ||
      response.totalPages < 0
    ) {
      throw new TypeError('Invalid annotation page');
    }
    ({ totalPages } = response);
    if ('anchors' in response) {
      if (result.markdown || !Array.isArray(response.anchors)) {
        throw new TypeError('Invalid annotation page');
      }
      if (page === 1) result.imageRegions = response.imageRegions === true;
      result.anchors.push(...response.anchors);
    } else {
      if (
        storage === 'native' ||
        (!result.markdown && page !== 1) ||
        !Array.isArray(response.data)
      ) {
        throw new TypeError('This server does not support native annotations');
      }
      result.markdown = true;
      for (const comment of response.data) {
        readQuote(comment);
        if (comment.anchor) {
          result.threads.set(String(comment.objectId), comment);
          result.anchors.push({
            objectId: comment.objectId,
            anchor: comment.anchor,
            replyCount: comment.children.length,
          });
        }
      }
    }
    page += 1;
  }

  return result;
};

export interface WalineAnnotation extends AnnotationOptions {
  createDOM: typeof createAnnotationDOM;
  loadIndex: (request: RequestOptions) => Promise<AnnotationIndex>;
  encodeQuote: typeof encodeQuote;
  readQuote: typeof readQuote;
  isMarkdownQuote: typeof isMarkdownQuote;
}

export const annotation = (options: AnnotationOptions): WalineAnnotation => ({
  ...options,
  createDOM: createAnnotationDOM,
  loadIndex: (request: RequestOptions): Promise<AnnotationIndex> =>
    loadIndex(request, options.storage),
  encodeQuote,
  readQuote,
  isMarkdownQuote,
});
