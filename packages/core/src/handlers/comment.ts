import { badRequest, forbidden, unauthorized, WalineError } from '../error.js';
import type {
  GroupedCount,
  WalineCommentAnchor,
  WalineComment,
  WalineContext,
  WalineThread,
  WalineUser,
  WalineModels,
  WalineSite,
  Where,
} from '../types.js';
import { readAnchor, serializeAnchor } from '../utils/anchor.js';
import { currentUser, isAdmin, requireAdmin, requireUser } from '../utils/auth.js';
import {
  createThreadFormatter,
  replyTarget,
  commentOrder,
  createCommentFormatter,
  requestedCommentIds,
  selectBatches,
  visibleComments,
} from '../utils/comment.js';
import type { CoreRuntime } from '../utils/runtime.js';
import { siteScope } from '../utils/site.js';
import type { SiteInput } from '../utils/site.js';
import type { CommentIdentifierInput, DiscussionInput } from '../utils/validation.js';
import {
  checkCommentIdentifier,
  discussionIdentifier,
  discussionList,
  isRecordId,
  requiredId,
  sameId,
  positiveInt,
  requiredString,
  optionalString,
  optionalReplyId,
  requiredRecord,
} from '../utils/validation.js';
import { createCommentThreads } from './thread.js';

export const createCommentHandler = (runtime: CoreRuntime) => {
  const { config, hook, logger, now, random, services } = runtime;
  const formatComment = createCommentFormatter(runtime);

  const threadsFor = (models: WalineModels, site: WalineSite) =>
    createCommentThreads({ ...runtime, models, config: { ...config, siteUrl: site.url } });

  const formatThreads = createThreadFormatter(runtime);
  return {
    async issuePow() {
      if (!services.pow) return forbidden();
      return services.pow.issue();
    },

    async list(
      input: SiteInput &
        DiscussionInput & {
          ids?: string;
          page?: number;
          pageSize?: number;
          sortBy?: 'insertedAt_desc' | 'insertedAt_asc' | 'like_desc';
        },
      ctx: WalineContext,
    ) {
      const path = discussionIdentifier(input);
      const { models, site } = await siteScope(runtime, ctx, input);
      const threads = threadsFor(models, site);
      const where = visibleComments(path, ctx);
      const rootWhere = { ...where, rid: undefined };
      if (input.ids !== undefined) {
        const ids = requestedCommentIds(input.ids);
        const rows = await selectBatches(ids, (batch) =>
          models.Comment.select({ ...rootWhere, id: ['IN', batch] }),
        );
        // SQL adapters can return numeric IDs. IN queries do not preserve input order.
        const byId = new Map(rows.map((row) => [String(row.id), row]));
        const roots = ids.map((id) => byId.get(id)).filter((row) => row !== undefined);
        const [result, metadata] = await Promise.all([
          formatThreads(models, roots, where, ctx),
          threads.lookup([path]),
        ]);
        const thread = metadata.get(path);
        const fields = thread?.url || thread?.title ? { thread } : {};

        return {
          page: 1,
          pageSize: ids.length,
          totalPages: result.data.length ? 1 : 0,
          ...fields,
          ...result,
        };
      }

      const page = positiveInt(input.page, 1);
      const pageSize = positiveInt(input.pageSize, 10, 100);
      const order = commentOrder(input.sortBy);
      const [total, roots, rootCount] = await Promise.all([
        models.Comment.count(where) as Promise<number>,
        models.Comment.select(rootWhere, {
          limit: pageSize,
          offset: Math.max((page - 1) * pageSize, 0),
          order,
        }),
        models.Comment.count(rootWhere) as Promise<number>,
      ]);
      const [result, metadata] = await Promise.all([
        formatThreads(models, roots, where, ctx),
        threads.lookup([path]),
      ]);
      const thread = metadata.get(path);
      const fields = thread?.url || thread?.title ? { thread } : {};

      return {
        page,
        totalPages: Math.ceil(rootCount / pageSize),
        pageSize,
        ...fields,
        ...result,
        count: total,
      };
    },

    async anchors(
      input: SiteInput & DiscussionInput & { page?: number; pageSize?: number },
      ctx: WalineContext,
    ) {
      const { models } = await siteScope(runtime, ctx, input);
      const where = visibleComments(discussionIdentifier(input), ctx);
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
          field: ['id', 'anchor'],
          limit: pageSize,
          offset: (page - 1) * pageSize,
          order: [{ field: 'id', direction: 'asc' }],
        }),
      ]);
      const anchors = roots.flatMap(({ id, anchor: stored }) => {
        const anchor = readAnchor(stored);
        return anchor ? [{ id, anchor, replyCount: 0 }] : [];
      });

      const rootIds = anchors.map(({ id }) => id);
      const counts = await selectBatches(
        rootIds,
        (batch) =>
          models.Comment.count({ ...where, rid: ['IN', batch] }, { group: ['rid'] }) as Promise<
            GroupedCount[]
          >,
      );
      const replies = new Map(counts.map(({ rid, count }) => [String(rid), count]));
      for (const item of anchors) item.replyCount = replies.get(String(item.id)) ?? 0;
      return { anchors, page, totalPages: Math.ceil(total / pageSize) };
    },

    async listRecent(input: SiteInput & { count?: number }, ctx: WalineContext) {
      const { models, site } = await siteScope(runtime, ctx, input);
      const threads = threadsFor(models, site);
      const count = positiveInt(input.count, 10, 50);
      const current = currentUser(ctx);
      const where: Where<WalineComment> = current
        ? {
            _complex: {
              _logic: 'or',
              status: ['NOT IN', ['waiting', 'spam']],
              user_id: current.id,
            },
          }
        : { status: ['NOT IN', ['waiting', 'spam']] };
      const rows = await models.Comment.select(where, {
        desc: 'inserted_at',
        limit: count,
      });
      const ids = [...new Set(rows.map(({ user_id }) => user_id).filter((id) => isRecordId(id)))];
      const users = ids.length ? await models.Users.select({ id: ['IN', ids] }) : [];

      return threads.list(rows, (row) => formatComment(row, ctx, users));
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
      const { models, site } = await siteScope(runtime, ctx, input);
      const threads = threadsFor(models, site);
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
          desc: 'inserted_at',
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
        data: await threads.list(rows, (row) => formatComment(row, ctx)),
      };
    },

    async count(
      input: SiteInput & { identifier?: string | string[]; url?: string | string[] },
      ctx: WalineContext,
    ) {
      const { models } = await siteScope(runtime, ctx, input);
      const identifiers = discussionList(input, 'url');
      const where: Where<WalineComment> = {};
      if (identifiers.length) where.identifier = ['IN', identifiers];
      const current = currentUser(ctx);

      if (current) {
        where._complex = {
          _logic: 'or',
          status: ['NOT IN', ['waiting', 'spam']],
          user_id: current.id,
        };
      } else {
        where.status = ['NOT IN', ['waiting', 'spam']];
      }

      if (identifiers.length === 1) {
        const count = (await models.Comment.count(where)) as number;
        return ctx.state.deprecated ? count : [count];
      }
      if (identifiers.length > 1) {
        const counts = await selectBatches(
          identifiers,
          (batch) =>
            models.Comment.count(
              { ...where, identifier: ['IN', batch] },
              { group: ['identifier'] },
            ) as Promise<GroupedCount[]>,
        );
        const map = new Map(counts.map((item) => [item.identifier, item.count]));

        return identifiers.map((identifier) => map.get(identifier) ?? 0);
      }

      return models.Comment.count(where);
    },

    async create(
      input: SiteInput &
        CommentIdentifierInput &
        Partial<WalineComment<WalineCommentAnchor, Pick<WalineThread, 'url' | 'title'>>> & {
          comment: string;
          at?: string;
          pow?: unknown;
          captcha?: unknown;
        },
      ctx: WalineContext,
    ) {
      const rawComment = requiredString(input.comment, 'comment');
      const identifier = discussionIdentifier(input, 'url');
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
      const threads = threadsFor(models, site);
      const current = currentUser(ctx);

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
        // A signed-in editor also skips CAPTCHA. Let it clear an expired session and retry.
        if (ctx.headers.authorization?.startsWith('Bearer ')) unauthorized();
        forbidden();
      }

      const reply = await replyTarget(models.Comment, identifier, pid, rid);
      const parent = reply?.parent;
      const data: Partial<WalineComment> = {
        ...(runtime.models.Site && { site_id: site.site_id }),
        comment: rawComment,
        link: input.link,
        mail: input.mail,
        nick: input.nick,
        pid: parent?.id,
        rid: reply?.rootId,
        ua: input.ua,
        identifier,
        ip: ctx.ip,
        inserted_at: now(),
        user_id: current?.id,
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
          identifier,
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
            inserted_at: ['>', new Date(now().getTime() - (config.ipQps ?? 60) * 1000)],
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

      const saved = await models.Comment.add(data);
      let parentUser: WalineUser | undefined;
      if (isRecordId(parent?.user_id)) {
        [parentUser] = await models.Users.select({ id: parent.user_id });
      }

      const fields = await threads.forComment(saved, input.thread);
      await services.webhook?.emit('new_comment', {
        site,
        comment: { ...saved, rawComment, ...fields },
        reply: parent,
        thread: fields.thread,
      });

      const formatted = await formatComment(saved, ctx, current ? [current] : []);
      const cmtReturn = { ...formatted, ...fields };
      const parentReturn = parent
        ? await formatComment(parent, ctx, parentUser ? [parentUser] : [])
        : undefined;

      if (data.status !== 'spam' && services.notification) {
        await services.notification.send(
          { ...cmtReturn, mail: saved.mail, rawComment },
          parentReturn && parent ? { ...parentReturn, mail: parent.mail } : undefined,
          undefined,
          site,
          fields.thread,
        );
      }
      await hook('postSave', saved, parent, ctx);
      logger.debug('Comment added', saved.id);

      return cmtReturn;
    },

    async update(
      input: SiteInput & {
        id: string | number;
        data: Omit<Partial<WalineComment>, 'like' | 'anchor'> & {
          identifier?: string;
          like?: boolean | number;
          anchor?: WalineCommentAnchor;
        };
      },
      ctx: WalineContext,
    ) {
      const id = requiredId(input.id);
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
      const threads = threadsFor(models, site);
      const [old] = await models.Comment.select({ id });
      if (!old) throw new WalineError('COMMENT_NOT_FOUND', 404);

      const isLikeOnly =
        typeof input.data.like === 'boolean' &&
        Object.keys(input.data).every((key) => ['like', 'site_id'].includes(key));
      const current = currentUser(ctx);

      // Match public list visibility, including legacy comments without a status.
      if (
        isLikeOnly &&
        ['waiting', 'spam'].includes(old.status ?? '') &&
        !isAdmin(ctx) &&
        (!current || !sameId(old.user_id, current.id))
      ) {
        forbidden();
      }

      if (!isLikeOnly) {
        const user = current ?? requireUser(ctx);
        if (!isAdmin(ctx) && !sameId(old.user_id, user.id)) forbidden();
      }

      // Only copy the fields that were actually sent. A like-only request has no
      // `comment`, and passing `comment: undefined` through to storage makes the
      // returned row lose its text, so formatComment's markdown render throws.
      const allowed = ['comment', 'like'];
      if (isAdmin(ctx)) allowed.push('nick', 'link', 'mail', 'status', 'sticky', 'ua', 'ip');
      const data = Object.fromEntries(
        allowed.filter((key) => input.data[key] !== undefined).map((key) => [key, input.data[key]]),
      ) as Partial<WalineComment>;
      checkCommentIdentifier(input.data, old.identifier);
      for (const key of ['pid', 'rid'] as const) {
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

      const rejected = await hook('preUpdate', { ...data, id: old.id }, undefined, ctx);
      if (rejected) {
        throw new WalineError('HOOK_REJECTED', 400, undefined, rejected);
      }

      const atomicDelta = isLikeOnly && models.Comment.adjustLike ? likeDelta : undefined;
      const [updated] =
        atomicDelta === undefined
          ? await models.Comment.update(data, { id: old.id })
          : [await models.Comment.adjustLike?.(old.id, atomicDelta)];
      if (!updated) return;
      const fields = isLikeOnly ? { thread: undefined } : await threads.forComment(updated);

      if (
        old.status === 'waiting' &&
        data.status === 'approved' &&
        old.pid &&
        services.notification
      ) {
        const [parent] = await models.Comment.select({
          id: old.pid,
          identifier: old.identifier,
        });
        if (parent) {
          await services.notification.send(
            { ...updated, ...fields },
            parent,
            true,
            site,
            fields.thread,
          );
        }
      }

      if (atomicDelta !== undefined) data.like = updated.like;
      await hook('postUpdate', { ...data, id: updated.id }, undefined, ctx);

      return { ...(await formatComment(updated, ctx)), ...fields };
    },

    async remove(input: SiteInput & { id: string | number }, ctx: WalineContext) {
      const requestedId = requiredId(input.id);
      const current = requireUser(ctx);

      const { models } = await siteScope(runtime, ctx, input);
      const [target] = await models.Comment.select({ id: requestedId });
      if (!target) throw new WalineError('COMMENT_NOT_FOUND', 404);
      if (!isAdmin(ctx) && !sameId(target.user_id, current.id)) forbidden();

      const { id } = target;
      const rejected = await hook('preDelete', id, undefined, ctx);
      if (rejected) {
        throw new WalineError('HOOK_REJECTED', 400, undefined, rejected);
      }

      await models.Comment.delete({
        identifier: target.identifier,
        _complex: { _logic: 'or', id, pid: id, rid: id },
      });
      await hook('postDelete', id, undefined, ctx);
    },
  };
};
