import type {
  WalineComment,
  WalineCommentAnchor,
  WalineCommentStatus,
  WalineRootComment,
} from '@waline/api';
import { deleteComment, getComment, updateComment } from '@waline/api';
import type { ComputedRef, InjectionKey, Ref } from 'vue';
import { computed, onBeforeUnmount, provide, readonly, ref, shallowRef } from 'vue';

import { sortKeyMap } from '../config/sortKey.js';
import type { PluginRegistry } from '../plugin/registry.js';
import type { WalinePluginSummary } from '../plugin/types.js';
import type { WalineCommentSorting } from '../typings/index.js';
import type { CommentOperation, CommentSubmitHandler } from '../utils/commentSubmission.js';
import { applyCommentSubmission, removeReplies } from '../utils/commentSubmission.js';
import type { WalineConfig } from '../utils/config.js';
import { sameId } from '../utils/type.js';
import { likeStorageKey, useLikeStorage } from './like.js';
import { useUserInfo } from './userInfo.js';

interface AnnotationLayer {
  activate: (ids: string[], scroll: boolean) => Promise<void>;
  remove: (comment: WalineComment) => number;
  submitted: (
    operation: CommentOperation,
    comment: WalineComment,
    anchor?: WalineCommentAnchor,
  ) => void;
}

interface CommentActions {
  status: (change: { comment: WalineComment; status: WalineCommentStatus }) => void;
  sticky: (comment: WalineComment) => void;
  delete: (comment: WalineComment) => void;
  like: (comment: WalineComment) => void;
  locate: (id: string) => void;
}

interface Comments {
  data: Ref<WalineRootComment[]>;
  summary: ComputedRef<WalinePluginSummary>;
  status: Ref<'loading' | 'success' | 'error'>;
  sorting: Ref<WalineCommentSorting>;
  error: Ref<string>;
  report: (reason: unknown) => void;
  submit: CommentSubmitHandler;
  refresh: () => Promise<void>;
  sortBy: (item: WalineCommentSorting) => void;
  loadMore: () => Promise<void>;
  events: CommentActions;
}

interface Host {
  config: ComputedRef<WalineConfig>;
  layer: Readonly<Ref<AnnotationLayer | null>>;
  signal: Readonly<Ref<AbortSignal>>;
  plugins: PluginRegistry | null;
}

export const commentsKey: InjectionKey<Comments> = Symbol('waline-comments');

const createCommentActions = (
  host: Host,
  {
    data,
    count,
    error,
    report,
  }: Pick<Comments, 'data' | 'error' | 'report'> & { count: Ref<number> },
): CommentActions => {
  const { config, layer, signal } = host;
  const user = useUserInfo();
  const likes = useLikeStorage(() => config.value.site_id);
  provide(likeStorageKey, likes);

  const apply = async (
    { id }: WalineComment,
    change: { status: WalineCommentStatus } | { sticky: 0 | 1 } | { like: boolean } | null,
    commit: () => void,
  ): Promise<void> => {
    error.value = '';
    const session = signal.value;
    const { serverURL, site_id, lang } = config.value;
    const options = { serverURL, site_id, lang, token: user.value.token, id };
    try {
      await (change ? updateComment({ ...options, comment: change }) : deleteComment(options));
      if (!session.aborted) commit();
    } catch (err) {
      if (!session.aborted) report(err);
    }
  };

  const onStatusChange = ({
    comment,
    status,
  }: {
    comment: WalineComment;
    status: WalineCommentStatus;
  }): void => {
    if (comment.status !== status) {
      void apply(comment, { status }, () => {
        comment.status = status;
      });
    }
  };

  const onSticky = (comment: WalineComment): void => {
    if ('rid' in comment) return;
    const sticky = !comment.sticky;
    void apply(comment, { sticky: sticky ? 1 : 0 }, () => {
      comment.sticky = sticky;
    });
  };

  const onDelete = (comment: WalineComment): void => {
    if (
      !confirm(config.value.locale.deleteConfirm ?? 'Are you sure you want to delete this comment?')
    ) {
      return;
    }

    void apply(comment, null, () => {
      const { id } = comment;
      // Root deletion cascades to the whole thread, reply deletion to its direct children.
      let removed = layer.value?.remove(comment) ?? 0;
      if ('rid' in comment && comment.rid != null) {
        const root = data.value.find((item) => sameId(item.id, comment.rid));
        if (!removed && root) removed = removeReplies(root, id);
      } else {
        data.value = data.value.filter((item) => !sameId(item.id, id));
        removed = 1 + ('children' in comment ? (comment.children?.length ?? 0) : 0);
      }
      count.value = Math.max(count.value - removed, 0);
      host.plugins?.notify('afterDelete', readonly(comment));
    });
  };

  const onLike = (comment: WalineComment): void => {
    const { id } = comment;
    const liked = likes.value.some((item) => sameId(item, id));
    void apply(comment, { like: !liked }, () => {
      likes.value = liked
        ? likes.value.filter((item) => !sameId(item, id))
        : [...likes.value, id].slice(-50);
      comment.like = Math.max(0, (comment.like || 0) + (liked ? -1 : 1));
    });
  };

  return {
    status: onStatusChange,
    delete: onDelete,
    sticky: onSticky,
    like: onLike,
    locate: (id: string): void => {
      void layer.value?.activate([id], true);
    },
  };
};

type Change = [CommentOperation, WalineComment];

// A refresh may already include a write whose response is still in flight.
const mergeSubmission = (
  roots: WalineRootComment[],
  operation: CommentOperation,
  comment: WalineComment,
): number => {
  if (operation.type === 'post' && roots.some(({ id }) => sameId(id, comment.id))) return 0;
  if (operation.type === 'reply' && 'rid' in comment) {
    const parent = roots.find(({ id }) => sameId(id, comment.rid));
    if (parent?.children?.some(({ id }) => sameId(id, comment.id))) return 0;
  }

  const added = applyCommentSubmission(roots, operation, comment);

  return operation.type === 'reply' ? 1 : added;
};

const createSubmitHandler =
  (
    host: Host,
    data: Comments['data'],
    count: Ref<number>,
    pending: Ref<Change[] | undefined>,
  ): CommentSubmitHandler =>
  ({ operation, comment, identifier, serverURL, site_id, anchor }) => {
    const { config, layer } = host;
    if (
      identifier !== config.value.identifier ||
      serverURL !== config.value.serverURL ||
      site_id !== config.value.site_id
    ) {
      return;
    }

    const { annotation } = config.value;
    if (annotation !== false && (!('rid' in comment) || comment.rid == null)) {
      annotation.readQuote(comment as WalineRootComment);
    }
    pending.value?.push([operation, comment]);
    count.value += mergeSubmission(data.value, operation, comment);
    layer.value?.submitted(operation, comment, anchor);
    host.plugins?.notify(
      'afterSubmit',
      Object.freeze({ operation: operation.type, comment: readonly(comment) }),
    );
  };

// The main list, annotations and plugin lists share the same records and write handlers.
export const useComments = (host: Host): Comments => {
  const { config, signal } = host;
  const user = useUserInfo();
  const status = ref<'loading' | 'success' | 'error'>('loading');
  const count = ref(0);
  const currentPage = ref(1);
  const totalPages = ref(0);
  const data = ref<WalineRootComment[]>([]);
  const sorting = ref(config.value.commentSorting);
  const summary = computed<WalinePluginSummary>(() =>
    Object.freeze({
      count: count.value,
      currentPage: currentPage.value,
      totalPages: totalPages.value,
    }),
  );

  const pending = shallowRef<Change[]>();
  const request = shallowRef<AbortController>();
  onBeforeUnmount(() => request.value?.abort());

  const load = async (page: number): Promise<void> => {
    if (signal.value.aborted) return;
    request.value?.abort();
    const controller = new AbortController();
    request.value = controller;
    pending.value = page === 1 ? [] : undefined;
    status.value = 'loading';

    try {
      const { serverURL, site_id, lang, identifier, pageSize } = config.value;
      const result = await getComment({
        serverURL,
        site_id,
        lang,
        identifier,
        pageSize,
        sortBy: sortKeyMap[sorting.value],
        page,
        signal: controller.signal,
        token: user.value.token,
      });
      if (controller.signal.aborted) return;
      const { annotation } = config.value;
      if (annotation !== false) {
        for (const root of result.data) annotation.readQuote(root);
      }
      status.value = 'success';
      if (pending.value) {
        // Replay only the writes that finished during this particular first-page request.
        count.value = result.count;
        for (const change of pending.value) count.value += mergeSubmission(result.data, ...change);
        pending.value = undefined;
        data.value = result.data;
      } else {
        const loaded = new Set(data.value.map(({ id }) => String(id)));
        data.value.push(...result.data.filter(({ id }) => !loaded.has(String(id))));
        count.value = Math.max(count.value, result.count);
      }
      currentPage.value = page;
      totalPages.value = result.totalPages;
      host.plugins?.notify('afterFetch', summary.value);
    } catch (err) {
      if (controller.signal.aborted) return;
      // oxlint-disable-next-line no-console
      console.error(err);
      pending.value = undefined;
      status.value = 'error';
    }
  };

  const refresh = (): Promise<void> => {
    count.value = 0;
    totalPages.value = 0;
    currentPage.value = 1;
    data.value = [];

    return load(1);
  };

  const sortBy = (item: WalineCommentSorting): void => {
    if (sorting.value === item) return;
    sorting.value = item;
    void refresh();
  };

  const error = ref('');
  const report = (reason: unknown): void => {
    error.value = reason instanceof Error ? reason.message : String(reason);
    // oxlint-disable-next-line no-console
    console.error(reason);
  };

  return {
    data,
    summary,
    status,
    sorting,
    error,
    report,
    submit: createSubmitHandler(host, data, count, pending),
    refresh,
    sortBy,
    loadMore: (): Promise<void> => load(currentPage.value + 1),
    events: createCommentActions(host, { data, count, error, report }),
  };
};
