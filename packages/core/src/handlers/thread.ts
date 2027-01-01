import { badRequest, capability } from '../error.js';
import type { WalineComment, WalineContext, WalineThread } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import { selectBatches } from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { siteScope } from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import { resolveCommentUrl, threadTitle, threadUrl } from '../utils/thread.js';
import type { DiscussionInput } from '../utils/validation.js';
import { requiredRecord, discussionIdentifier } from '../utils/validation.js';

const lookupThreads = async (
  { models, config }: CoreRuntime,
  paths: string[],
): Promise<Map<string, WalineThread>> => {
  const threads = new Map<string, WalineThread>(
    paths.map((path) => [path, { identifier: path, path }]),
  );

  // Select whole rows so pre-migration databases need no knowledge of the new columns.
  const rows = await selectBatches([...threads.keys()], (batch) =>
    models.Counter.select({ url: ['IN', batch] }),
  );
  for (const row of rows) {
    const thread = threads.get(row.url);
    if (!thread) continue;
    const url = threadUrl(row.page_url, config);
    const title = threadTitle(row.title);
    if (url) thread.url = url;
    if (title) thread.title = title;
  }

  return threads;
};

const registerCommentThread = async (
  { models, config, now }: CoreRuntime,
  path: string,
  input: Pick<WalineThread, 'url' | 'title'>,
): Promise<void> => {
  if (typeof input !== 'object' || Array.isArray(input)) return;
  const pageUrl = threadUrl(input.url, config, true);
  const title = threadTitle(input.title);
  if (input.url !== undefined && !pageUrl) return;
  if (!pageUrl && !title) return;

  await models.Counter.registerThread?.({
    path,
    page_url: pageUrl,
    title,
    overwrite: false,
    updated_at: now(),
  });
};

// Comment delivery and RSS remain usable when an older deployment lacks Counter storage.
export const lookupCommentThreads = async (runtime: CoreRuntime, paths: string[]) => {
  try {
    return await lookupThreads(runtime, paths);
  } catch (err) {
    runtime.logger.warn('Unable to load thread metadata', err);
    return new Map<string, WalineThread>();
  }
};

export const createCommentThreads = (runtime: CoreRuntime) => {
  const lookup = (paths: string[]) => lookupCommentThreads(runtime, paths);
  const fields = (item: WalineComment, threads: Map<string, WalineThread>) => {
    const thread = threads.get(item.url) ?? { identifier: item.url, path: item.url };
    const commentUrl = resolveCommentUrl(thread, item.objectId, runtime.config.siteUrl);

    return {
      // A path-only thread keeps clients from treating the identifier as a legacy URL.
      thread,
      ...(commentUrl ? { commentUrl } : {}),
    };
  };

  return {
    lookup,
    async forComment(item: WalineComment, input?: Pick<WalineThread, 'url' | 'title'>) {
      if (input && item.status !== 'spam') {
        try {
          await registerCommentThread(runtime, item.url, input);
        } catch (err) {
          runtime.logger.warn('Unable to register thread metadata', err);
        }
      }

      return fields(item, await lookup([item.url]));
    },
    async list<T>(rows: WalineComment[], format: (row: WalineComment) => Promise<T>) {
      const threads = await lookup(rows.map((row) => row.url));
      return Promise.all(
        rows.map(async (row) => ({ ...(await format(row)), ...fields(row, threads) })),
      );
    },
  };
};

export const createThreadHandler = (runtime: CoreRuntime) => {
  const scoped = async (input: SiteInput, ctx: WalineContext) => {
    const { models, site } = await siteScope(runtime, ctx, input);
    return { ...runtime, models, config: { ...runtime.config, siteUrl: site.url } };
  };
  const get = async (
    input: SiteInput & DiscussionInput,
    ctx: WalineContext,
  ): Promise<WalineThread> => {
    const path = discussionIdentifier(input);
    const threads = await lookupThreads(await scoped(input, ctx), [path]);
    return threads.get(path) ?? { identifier: path, path };
  };

  return {
    get,
    async lookup(paths: string[], ctx?: WalineContext) {
      return lookupCommentThreads(await scoped({}, ctx ?? { headers: {}, state: {} }), paths);
    },
    async update(
      input: SiteInput & DiscussionInput & Pick<WalineThread, 'url' | 'title'>,
      ctx: WalineContext,
    ): Promise<WalineThread> {
      requireAdmin(ctx);
      requiredRecord(input, 'thread');
      const target = await scoped(input, ctx);
      const { config, models, now } = target;
      const path = discussionIdentifier(input);
      const pageUrl = threadUrl(input.url, config);
      const title = threadTitle(input.title);

      if (input.url !== undefined && !pageUrl) badRequest({ field: 'url' });
      if (input.title !== undefined && !title) badRequest({ field: 'title' });
      if (!pageUrl && !title) badRequest({ field: 'thread' });
      if (!models.Counter.registerThread) return capability('Counter.registerThread');

      await models.Counter.registerThread({
        path,
        page_url: pageUrl,
        title,
        overwrite: true,
        updated_at: now(),
      });

      return (await lookupThreads(target, [path])).get(path) ?? { identifier: path, path };
    },
  };
};
