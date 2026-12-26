import { badRequest } from '../error.js';
import type {
  WalineComment,
  WalineContext,
  WalineCounter,
  WalineModels,
  WalineSite,
  WalineThread,
} from '../types.js';
import { requireAdmin } from '../utils/auth.js';
import { selectBatches } from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { siteScope } from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import { requiredRecord, requiredString } from '../utils/validation.js';
import { httpUrl } from './site.js';

export const getThreads = async (counter: WalineModels['Counter'], paths: string[]) => {
  const rows = await selectBatches([...new Set(paths)], (batch) =>
    counter.select({ url: ['IN', batch] }),
  );
  const threads = new Map<string, WalineThread>();
  for (const row of rows) {
    const thread: WalineThread = { path: row.url };
    if (row.page_url) thread.url = httpUrl(row.page_url, 'page_url').href;
    if (row.title) thread.title = row.title;
    threads.set(row.url, thread);
  }
  return threads;
};

export const resolveCommentUrl = (
  siteUrl: string | undefined,
  comment: Partial<WalineComment<unknown>>,
  thread?: WalineThread,
): string => {
  let page = thread?.url;
  if (!page && siteUrl && comment.url && /^\/(?![/\\])/u.test(comment.url)) {
    page = siteUrl.replace(/\/$/u, '') + comment.url;
  }
  if (!page || !URL.canParse(page)) return '';
  const url = new URL(page);
  if (!['http:', 'https:'].includes(url.protocol)) return '';
  if (comment.objectId !== undefined) {
    const id = String(comment.objectId);
    if (url.hash) url.searchParams.set('waline-comment', id);
    else url.hash = encodeURIComponent(id);
  }
  return url.href;
};

export const threadFields = (input: Partial<WalineThread>, site: WalineSite, admin = false) => {
  requiredRecord(input, 'thread');
  const data: Pick<WalineCounter, 'page_url' | 'title'> = {};
  if (input.url !== undefined) {
    const page = httpUrl(input.url, 'url');
    // Persistent links from anonymous comments must belong to the registered site.
    if (!admin && (!site.url || httpUrl(site.url, 'url').origin !== page.origin)) {
      badRequest({ field: 'thread.url' });
    }
    data.page_url = page.href;
  }
  if (input.title !== undefined) {
    const title = requiredString(input.title, 'title').trim();
    if (!title || title.length > 512 || /\p{Cc}/u.test(title)) badRequest({ field: 'title' });
    data.title = title;
  }
  if (!data.title && !data.page_url) badRequest({ field: 'thread' });
  return data;
};

export const saveThread = async (
  counter: WalineModels['Counter'],
  path: string,
  fields: Pick<WalineCounter, 'page_url' | 'title'>,
  { updatedAt, overwrite }: { updatedAt: Date; overwrite: boolean },
) => {
  if (counter.registerThread) {
    return counter.registerThread({ path, ...fields, overwrite, updatedAt });
  }

  const where = { url: path };
  let [current] = await counter.select(where);
  if (!current) {
    try {
      await counter.add({ ...where, ...fields, time: 0 });
      return;
    } catch (err) {
      [current] = await counter.select(where);
      if (!current) throw err;
    }
  }
  const data: Partial<WalineCounter> = {};
  if (fields.page_url && (overwrite || !current.page_url)) data.page_url = fields.page_url;
  if (fields.title && (overwrite || !current.title)) data.title = fields.title;
  if (Object.keys(data).length) await counter.update({ ...data, updatedAt }, where);
};

export const createThreadHandler = (runtime: CoreRuntime) => ({
  async get(input: SiteInput & { path: string }, ctx: WalineContext) {
    const path = requiredString(input.path, 'path');
    const { models } = await siteScope(runtime, ctx, input);
    return (await getThreads(models.Counter, [path])).get(path) ?? { path };
  },

  async update(input: SiteInput & WalineThread, ctx: WalineContext) {
    requireAdmin(ctx);
    const path = requiredString(input.path, 'path');
    const { models, site } = await siteScope(runtime, ctx, input);
    const fields = threadFields(input, site, true);
    await saveThread(models.Counter, path, fields, { updatedAt: runtime.now(), overwrite: true });
    return (await getThreads(models.Counter, [path])).get(path) ?? { path };
  },
});
