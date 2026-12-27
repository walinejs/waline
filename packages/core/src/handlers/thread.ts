import { badRequest, capability } from '../error.js';
import type { WalineComment, WalineContext, WalineThread } from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import { selectBatches } from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { resolveCommentUrl, threadTitle, threadUrl } from '../utils/thread.js';
import { requiredRecord, requiredString } from '../utils/validation.js';

const lookupThreads = async (
  { models, config }: CoreRuntime,
  paths: string[],
): Promise<Map<string, WalineThread>> => {
  const threads = new Map<string, WalineThread>(paths.map((path) => [path, { path }]));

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
  input: Omit<WalineThread, 'path'>,
): Promise<void> => {
  if (!models.Counter.registerThread || typeof input !== 'object' || Array.isArray(input)) return;
  const pageUrl = threadUrl(input.url, config, true);
  const title = threadTitle(input.title);
  if (input.url !== undefined && !pageUrl) return;
  if (!pageUrl && !title) return;

  await models.Counter.registerThread({
    path,
    page_url: pageUrl,
    title,
    overwrite: false,
    updated_at: now(),
  });
};

// Comment delivery and RSS remain usable when an older deployment lacks Counter storage.
const lookupCommentThreads = async (runtime: CoreRuntime, paths: string[]) => {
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
    const thread = threads.get(item.url) ?? { path: item.url };
    const commentUrl = resolveCommentUrl(thread, item.objectId, runtime.config.siteUrl);

    return {
      // A path-only thread keeps clients from treating the identifier as a legacy URL.
      thread,
      ...(commentUrl ? { commentUrl } : {}),
    };
  };

  return {
    lookup,
    async forComment(item: WalineComment, input?: Omit<WalineThread, 'path'>) {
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
  const { config, models, now } = runtime;

  const get = async (input: { path: string }, _ctx: WalineContext): Promise<WalineThread> => {
    const path = requiredString(input.path, 'path');
    const threads = await lookupThreads(runtime, [path]);

    return threads.get(path) ?? { path };
  };

  return {
    get,
    lookup: (paths: string[]) => lookupCommentThreads(runtime, paths),
    async update(input: WalineThread, ctx: WalineContext): Promise<WalineThread> {
      requireAdmin(ctx);
      requiredRecord(input, 'thread');
      const path = requiredString(input.path, 'path');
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

      return get({ path }, ctx);
    },
  };
};
