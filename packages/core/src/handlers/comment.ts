import { badRequest, forbidden, unauthorized, WalineError } from '../error.js';
import type {
  GroupedCount,
  WalineCommentAnchor,
  WalineComment,
  WalineContext,
  WalineThread,
  WalineModels,
  WalineUser,
  Where,
} from '../types.js';
import { readAnchor, serializeAnchor } from '../utils/anchor.js';
import { currentUser, isAdmin, requireAdmin, requireUser } from '../utils/auth.js';
import {
  createThreadFormatter,
  optionalReplyId,
  replyTarget,
  createCommentFormatter,
  requestedCommentIds,
  selectBatches,
  visibleComments,
} from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { siteScope } from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import {
  positiveInt,
  requiredString,
  optionalString,
  stringList,
  requiredRecord,
} from '../utils/validation.js';
import { getThreads, saveThread, threadFields } from './thread.js';

export const createCommentHandler = (runtime: CoreRuntime) => {
  const { config, hook, logger, now, random, services } = runtime;
  const formatComment = createCommentFormatter(runtime);

  const formatThreads = createThreadFormatter(runtime);
  const formatList = async (
    models: WalineModels,
    rows: WalineComment[],
    ctx: WalineContext,
    users: WalineUser[] = [],
  ) => {
    const threads = runtime.models.Site
      ? await getThreads(
          models.Counter,
          rows.map(({ url }) => url),
        )
      : undefined;
    return Promise.all(
      rows.map(async (item) => {
        const comment = await formatComment(item, ctx, users);
        const thread = threads?.get(item.url);
        if (thread) comment.thread = thread;
        return comment;
      }),
    );
  };

  return {
    async issuePow() {
      if (!services.pow) return forbidden();
      return services.pow.issue();
    },

    async list(
      input: SiteInput & {
        path: string;
        ids?: string;
        page?: number;
        pageSize?: number;
        sortBy?: 'insertedAt_desc' | 'insertedAt_asc' | 'like_desc';
      },
      ctx: WalineContext,
    ) {
      const path = requiredString(input.path, 'path');
      const { models } = await siteScope(runtime, ctx, input);
      const where = visibleComments(path, ctx);
      const rootWhere = { ...where, rid: undefined };
      if (input.ids !== undefined) {
        const ids = requestedCommentIds(input.ids);
        const rows = await selectBatches(ids, (batch) =>
          models.Comment.select({ ...rootWhere, objectId: ['IN', batch] }),
        );
        // SQL adapters can return numeric IDs. IN queries do not preserve input order.
        const byId = new Map(rows.map((row) => [String(row.objectId), row]));
        const roots = ids.map((id) => byId.get(id)).filter((row) => row !== undefined);
        const { data, count } = await formatThreads(models, roots, where, ctx);

        return { page: 1, pageSize: ids.length, totalPages: data.length ? 1 : 0, count, data };
      }

      const page = positiveInt(input.page, 1);
      const pageSize = positiveInt(input.pageSize, 10, 100);
      const sortBy = input.sortBy ?? 'insertedAt_desc';

      if (!['insertedAt_desc', 'insertedAt_asc', 'like_desc'].includes(sortBy)) {
        badRequest({ field: 'sortBy' });
      }

      const [sortField, direction] = sortBy.split('_') as ['insertedAt' | 'like', 'asc' | 'desc'];
      const [total, roots, rootCount] = await Promise.all([
        models.Comment.count(where) as Promise<number>,
        models.Comment.select(rootWhere, {
          limit: pageSize,
          offset: Math.max((page - 1) * pageSize, 0),
          order: [
            { field: 'sticky', direction: 'desc', nulls: 'last' },
            { field: sortField === 'like' ? 'popularity' : sortField, direction, nulls: 'last' },
            { field: 'objectId', direction },
          ],
        }),
        models.Comment.count(rootWhere) as Promise<number>,
      ]);
      const { data } = await formatThreads(models, roots, where, ctx);

      return {
        page,
        totalPages: Math.ceil(rootCount / pageSize),
        pageSize,
        count: total,
        data,
      };
    },

    async anchors(
      input: SiteInput & { path: string; page?: number; pageSize?: number },
      ctx: WalineContext,
    ) {
      const { models } = await siteScope(runtime, ctx, input);
      const where = visibleComments(requiredString(input.path, 'path'), ctx);
      const page = positiveInt(input.page, 1);
      const pageSize = positiveInt(input.pageSize, 100, 100);
      const rootWhere: Where<WalineComment> = {
        ...where,
        rid: undefined,
        anchor: ['LIKE', '{%'],
      };
      const [total, roots] = await Promise.all([
        models.Comment.count(rootWhere) as Promise<number>,
        models.Comment.select(rootWhere, {
          field: ['anchor'],
          limit: pageSize,
          offset: (page - 1) * pageSize,
          order: [{ field: 'objectId', direction: 'asc' }],
        }),
      ]);
      const anchors = roots.flatMap(({ objectId, anchor: stored }) => {
        const anchor = readAnchor(stored);
        return anchor ? [{ objectId, anchor, replyCount: 0 }] : [];
      });

      const rootIds = anchors.map(({ objectId }) => objectId);
      const counts = await selectBatches(
        rootIds,
        (batch) =>
          models.Comment.count({ ...where, rid: ['IN', batch] }, { group: ['rid'] }) as Promise<
            GroupedCount[]
          >,
      );
      const replies = new Map(counts.map(({ rid, count }) => [String(rid), count]));
      for (const item of anchors) item.replyCount = replies.get(String(item.objectId)) ?? 0;
      return { anchors, page, totalPages: Math.ceil(total / pageSize) };
    },

    async listRecent(input: SiteInput & { count?: number }, ctx: WalineContext) {
      const { models } = await siteScope(runtime, ctx, input);
      const count = positiveInt(input.count, 10, 50);
      const current = currentUser(ctx);
      const where: Where<WalineComment> = current
        ? {
            _complex: {
              _logic: 'or',
              status: ['NOT IN', ['waiting', 'spam']],
              user_id: current.objectId,
            },
          }
        : { status: ['NOT IN', ['waiting', 'spam']] };
      const rows = await models.Comment.select(where, {
        desc: 'insertedAt',
        limit: count,
      });
      const ids = [
        ...new Set(rows.map(({ user_id }) => user_id).filter((id): id is string => Boolean(id))),
      ];
      const users = ids.length ? await models.Users.select({ objectId: ['IN', ids] }) : [];

      return formatList(models, rows, ctx, users);
    },

    async listForAdmin(
      input: SiteInput & {
        page?: number;
        pageSize?: number;
        owner?: string;
        status?: string;
        keyword?: string;
      },
      ctx: WalineContext,
    ) {
      const current = requireAdmin(ctx);
      const { models } = await siteScope(runtime, ctx, input);
      const page = positiveInt(input.page, 1);
      const pageSize = positiveInt(input.pageSize, 10, 100);
      const where: Where<WalineComment> = {};

      optionalString(input.owner, 'owner');
      optionalString(input.status, 'status');
      optionalString(input.keyword, 'keyword');
      if (input.owner === 'mine') where.mail = current.email;
      if (input.status) {
        where.status = input.status === 'approved' ? ['NOT IN', ['waiting', 'spam']] : input.status;
      }
      if (input.keyword) where.comment = ['LIKE', `%${input.keyword}%`];

      const [count, spamCount, waitingCount, rows] = await Promise.all([
        models.Comment.count(where) as Promise<number>,
        models.Comment.count({ status: 'spam' }) as Promise<number>,
        models.Comment.count({ status: 'waiting' }) as Promise<number>,
        models.Comment.select(where, {
          desc: 'insertedAt',
          limit: pageSize,
          offset: Math.max((page - 1) * pageSize, 0),
        }),
      ]);

      return {
        page,
        totalPages: Math.ceil(count / pageSize),
        pageSize,
        spamCount,
        waitingCount,
        data: await formatList(models, rows, ctx),
      };
    },

    async count(input: SiteInput & { url?: string | string[] }, ctx: WalineContext) {
      const { models } = await siteScope(runtime, ctx, input);
      const urls = stringList(input.url, 'url');
      const where: Where<WalineComment> = urls.length ? { url: ['IN', urls] } : {};
      const current = currentUser(ctx);

      if (current) {
        where._complex = {
          _logic: 'or',
          status: ['NOT IN', ['waiting', 'spam']],
          user_id: current.objectId,
        };
      } else {
        where.status = ['NOT IN', ['waiting', 'spam']];
      }

      if (urls.length === 1) {
        const count = (await models.Comment.count(where)) as number;
        return ctx.state.deprecated ? count : [count];
      }
      if (urls.length > 1) {
        const counts = await selectBatches(
          urls,
          (batch) =>
            models.Comment.count(
              { ...where, url: ['IN', batch] },
              {
                group: ['url'],
              },
            ) as Promise<GroupedCount[]>,
        );
        const map = new Map(counts.map((item) => [item.url, item.count]));

        return urls.map((url) => map.get(url) ?? 0);
      }

      return models.Comment.count(where);
    },

    async create(
      input: SiteInput &
        Partial<WalineComment<WalineCommentAnchor>> & {
          thread?: Omit<WalineThread, 'path'>;
          comment: string;
          url: string;
          at?: string;
          pow?: unknown;
          captcha?: unknown;
        },
      ctx: WalineContext,
    ) {
      const rawComment = requiredString(input.comment, 'comment');
      const url = requiredString(input.url, 'url');
      for (const field of ['link', 'mail', 'nick', 'ua', 'at'] as const) {
        if (input[field] !== undefined && typeof input[field] !== 'string') {
          badRequest({ field, rule: 'string' });
        }
      }
      const pid = optionalReplyId(input.pid, 'pid');
      const rid = optionalReplyId(input.rid, 'rid');
      if (input.anchor !== undefined && (pid !== undefined || rid !== undefined)) {
        badRequest({ field: 'anchor', rule: 'rootOnly' });
      }
      const { models, site } = await siteScope(runtime, ctx, input);
      const current = currentUser(ctx);
      const metadata = input.thread === undefined ? undefined : threadFields(input.thread, site);

      if (!current && config.forceLogin) unauthorized();
      // A signed-in client skips PoW. Ask it to sign in again if its session has expired.
      if (!current && services.pow && ctx.headers.authorization?.startsWith('Bearer ')) {
        unauthorized();
      }
      const proof = input.pow;
      if (!current && services.pow && !(await services.pow.consume(proof))) {
        logger.error(proof === undefined ? 'Missing PoW' : 'Invalid or expired PoW');
        forbidden();
      }
      if (!current && services.captcha && !(await services.captcha.verify(input.captcha, ctx))) {
        forbidden();
      }

      const reply = await replyTarget(models.Comment, url, pid, rid);
      const parent = reply?.parent;
      const data: Partial<WalineComment> = {
        ...(runtime.models.Site && { site_id: site.site_id }),
        comment: rawComment,
        link: input.link,
        mail: input.mail,
        nick: input.nick,
        pid: parent?.objectId,
        rid: reply?.rootId,
        ua: input.ua,
        url,
        ip: ctx.ip,
        insertedAt: now(),
        user_id: current?.objectId,
      };
      if (input.anchor !== undefined) data.anchor = serializeAnchor(input.anchor);

      if (data.pid && ctx.state.deprecated) {
        data.comment = `[@${input.at ?? ''}](#${data.pid}): ${data.comment}`;
      }

      if (isAdmin(ctx)) {
        data.status = 'approved';
      } else {
        if (ctx.ip && config.disallowIPList?.includes(ctx.ip)) forbidden();

        const duplicate = await models.Comment.select({
          url,
          mail: data.mail,
          nick: data.nick,
          link: data.link,
          comment: data.comment,
        });

        if (duplicate.some((item) => (item.anchor ?? '') === (data.anchor ?? ''))) {
          throw new WalineError('DUPLICATE_CONTENT', 400, 'Duplicate Content');
        }

        if (ctx.ip) {
          const recent = await models.Comment.select({
            ip: ctx.ip,
            insertedAt: ['>', new Date(now().getTime() - (config.ipQps ?? 60) * 1000)],
          });
          if (recent.length) {
            throw new WalineError('COMMENT_TOO_FAST', 400, 'Comment too fast!');
          }
        }

        data.status = config.audit ? 'waiting' : 'approved';
        if (data.status === 'approved' && services.spam && (await services.spam.check(data, ctx))) {
          data.status = 'spam';
        }
        if (
          data.status !== 'spam' &&
          config.forbiddenWords?.length &&
          new RegExp(`(${config.forbiddenWords.join('|')})`, 'iu').test(rawComment)
        ) {
          data.status = 'spam';
        }
      }

      const rejected = await hook('preSave', data, undefined, ctx);
      if (rejected) {
        throw new WalineError('HOOK_REJECTED', 400, undefined, rejected);
      }

      if (metadata && data.status !== 'spam') {
        await saveThread(models.Counter, url, metadata, { updatedAt: now(), overwrite: false });
      }
      const thread =
        runtime.models.Site || metadata
          ? (await getThreads(models.Counter, [url])).get(url)
          : undefined;
      const saved = await models.Comment.add(data);
      let parentUser: WalineUser | undefined;
      if (parent?.user_id) {
        [parentUser] = await models.Users.select({ objectId: parent.user_id });
      }

      await services.webhook?.emit('new_comment', {
        site,
        thread,
        comment: { ...saved, rawComment },
        reply: parent,
      });

      const cmtReturn = await formatComment(saved, ctx, current ? [current] : []);
      const parentReturn = parent
        ? await formatComment(parent, ctx, parentUser ? [parentUser] : [])
        : undefined;

      if (data.status !== 'spam' && services.notification) {
        await services.notification.send(
          { ...cmtReturn, mail: saved.mail, rawComment },
          parentReturn && parent ? { ...parentReturn, mail: parent.mail } : undefined,
          undefined,
          site,
          thread,
        );
      }
      await hook('postSave', saved, parent, ctx);
      logger.debug('Comment added', saved.objectId);

      return formatComment(saved, ctx, current ? [current] : []);
    },

    async update(
      input: SiteInput & {
        objectId: string;
        data: Omit<Partial<WalineComment>, 'like' | 'anchor'> & {
          like?: boolean | number;
          anchor?: WalineCommentAnchor;
        };
      },
      ctx: WalineContext,
    ) {
      const id = requiredString(input.objectId, 'objectId');
      requiredRecord(input.data, 'data');
      if (input.data.comment !== undefined) requiredString(input.data.comment, 'comment');
      if (
        input.data.like !== undefined &&
        typeof input.data.like !== 'boolean' &&
        !(typeof input.data.like === 'number' && Number.isFinite(input.data.like))
      ) {
        badRequest({ field: 'like' });
      }
      const { models, site } = await siteScope(runtime, ctx, input, input.data);
      const [old] = await models.Comment.select({ objectId: id });
      if (!old) throw new WalineError('COMMENT_NOT_FOUND', 404);

      const isLikeOnly =
        typeof input.data.like === 'boolean' &&
        Object.keys(input.data).every((key) => ['like', 'site_id', 'siteId'].includes(key));
      const current = currentUser(ctx);

      // Match public list visibility, including legacy comments without a status.
      if (
        isLikeOnly &&
        ['waiting', 'spam'].includes(old.status ?? '') &&
        !isAdmin(ctx) &&
        (!current || old.user_id !== current.objectId)
      ) {
        forbidden();
      }

      if (!isLikeOnly) {
        const user = current ?? requireUser(ctx);
        if (!isAdmin(ctx) && old.user_id !== user.objectId) forbidden();
      }

      // Only copy the fields that were actually sent. A like-only request has no
      // `comment`, and passing `comment: undefined` through to storage makes the
      // returned row lose its text, so formatComment's markdown render throws.
      const allowed = ['comment', 'like'];
      if (isAdmin(ctx)) allowed.push('nick', 'link', 'mail', 'status', 'sticky', 'ua', 'ip');
      const data = Object.fromEntries(
        allowed.filter((key) => input.data[key] !== undefined).map((key) => [key, input.data[key]]),
      ) as Partial<WalineComment>;
      for (const key of ['pid', 'rid', 'url'] as const) {
        if (input.data[key] !== undefined && input.data[key] !== old[key]) {
          badRequest({ field: key, rule: 'immutable' });
        }
      }

      if (input.data.anchor !== undefined) {
        if (old.pid || old.rid || data.pid || data.rid) {
          badRequest({ field: 'anchor', rule: 'rootOnly' });
        }
        data.anchor = serializeAnchor(input.data.anchor);
      }

      let likeDelta: number | undefined;
      if (typeof input.data.like === 'boolean') {
        likeDelta = input.data.like ? Math.ceil(random() * (config.likeIncMax ?? 1)) : -1;
        data.like = Math.max((Number(old.like) || 0) + likeDelta, 0);
      }

      const rejected = await hook('preUpdate', { ...data, objectId: id }, undefined, ctx);
      if (rejected) {
        throw new WalineError('HOOK_REJECTED', 400, undefined, rejected);
      }

      const atomicDelta = isLikeOnly && models.Comment.adjustLike ? likeDelta : undefined;
      const [updated] =
        atomicDelta === undefined
          ? await models.Comment.update(data, { objectId: id })
          : [await models.Comment.adjustLike?.(id, atomicDelta)];
      if (!updated) return;

      if (
        old.status === 'waiting' &&
        data.status === 'approved' &&
        old.pid &&
        services.notification
      ) {
        const [parent] = await models.Comment.select({ objectId: old.pid, url: old.url });
        if (parent) {
          const thread = (await getThreads(models.Counter, [old.url])).get(old.url);
          await services.notification.send(updated, parent, true, site, thread);
        }
      }

      if (atomicDelta !== undefined) data.like = updated.like;
      await hook('postUpdate', data, undefined, ctx);

      return formatComment(updated, ctx);
    },

    async remove(input: SiteInput & { objectId: string }, ctx: WalineContext) {
      const id = requiredString(input.objectId, 'objectId');
      const current = requireUser(ctx);

      const { models } = await siteScope(runtime, ctx, input);
      const [target] = await models.Comment.select({ objectId: id });
      if (!target) throw new WalineError('COMMENT_NOT_FOUND', 404);
      if (!isAdmin(ctx) && target.user_id !== current.objectId) forbidden();

      const rejected = await hook('preDelete', id, undefined, ctx);
      if (rejected) {
        throw new WalineError('HOOK_REJECTED', 400, undefined, rejected);
      }

      await models.Comment.delete({
        url: target.url,
        _complex: { _logic: 'or', objectId: id, pid: id, rid: id },
      });
      await hook('postDelete', id, undefined, ctx);
    },
  };
};
