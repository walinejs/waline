import { badRequest } from '../error.js';
import type {
  GroupedCount,
  WalineCommentAnchor,
  WalineComment,
  WalineContext,
  WalineModel,
  WalineModels,
  WalineUser,
  Where,
} from '../types.js';
import { readAnchor } from './anchor.js';
import { currentUser, isAdmin } from './auth.js';
import { createAvatarFormatter } from './avatar.js';
import type { CoreRuntime } from './runtime.js';
import { levelFor, optionalReplyId } from './validation.js';

export const commentOrder = (sortBy = 'insertedAt_desc') => {
  if (!['insertedAt_desc', 'insertedAt_asc', 'like_desc'].includes(sortBy)) {
    badRequest({ field: 'sortBy' });
  }

  const field = sortBy === 'like_desc' ? 'popularity' : 'inserted_at';
  const direction: 'asc' | 'desc' = sortBy === 'insertedAt_asc' ? 'asc' : 'desc';

  return [
    { field: 'sticky', direction: 'desc' as const, nulls: 'last' as const },
    { field, direction, nulls: 'last' as const },
    { field: 'objectId', direction },
  ];
};

export const requestedCommentIds = (value: unknown): string[] => {
  if (typeof value !== 'string') return badRequest({ field: 'ids' });
  const ids = value.split(',', 101);
  if (ids.length > 100 || ids.some((id) => !id || id.trim() !== id)) {
    return badRequest({ field: 'ids', rule: 'commaSeparatedIds' });
  }

  return [...new Set(ids)];
};

// D1 accepts 100 parameters. Reserve five for site, path, moderation status and viewer.
const batchSize = 95;

export const selectBatches = async <Key, Row>(
  keys: Key[],
  select: (batch: Key[]) => Promise<Row[]>,
): Promise<Row[]> => {
  if (!keys.length) return [];
  if (keys.length <= batchSize) return select(keys);

  const rows: Row[] = [];
  for (let offset = 0; offset < keys.length; offset += batchSize) {
    const batch = await select(keys.slice(offset, offset + batchSize));
    for (const row of batch) rows.push(row);
  }

  return rows;
};

export const countByAuthor = async (
  model: WalineModel<WalineComment>,
  userIds: string[],
  emails: string[],
) => {
  const count = (ids: string[], mails: string[]) => {
    const where: Where<WalineComment> = { status: ['NOT IN', ['waiting', 'spam']] };
    if (ids.length || mails.length) {
      where._complex = { _logic: 'or' };
      if (ids.length) where._complex.user_id = ['IN', ids];
      if (mails.length) where._complex.mail = ['IN', mails];
    }
    return model.count(where, { group: ['user_id', 'mail'] }) as Promise<GroupedCount[]>;
  };

  if (userIds.length + emails.length <= batchSize) return count(userIds, emails);

  // Each comment takes the first matching group, so overlapping groups are never summed.
  const byUser = await selectBatches(userIds, (batch) => count(batch, []));
  const byMail = await selectBatches(emails, (batch) => count([], batch));
  return [...byUser, ...byMail];
};

export const visibleComments = (path: string, ctx: WalineContext): Where<WalineComment> => {
  const where: Where<WalineComment> = { identifier: path };
  const current = currentUser(ctx);

  if (!current) where.status = ['NOT IN', ['waiting', 'spam']];
  else if (!isAdmin(ctx)) {
    where._complex = {
      _logic: 'or',
      status: ['NOT IN', ['waiting', 'spam']],
      user_id: current.objectId,
    };
  }

  return where;
};

export const createCommentFormatter = (runtime: CoreRuntime) => {
  const { config, services } = runtime;
  const avatar = createAvatarFormatter(runtime);

  return async (
    source: WalineComment,
    ctx: WalineContext,
    users: WalineUser[] = [],
  ): Promise<Partial<WalineComment<WalineCommentAnchor>>> => {
    const admin = isAdmin(ctx);
    const { ua: uaText, ip, anchor: storedAnchor, ...rest } = source;
    const result: Partial<WalineComment<WalineCommentAnchor>> = {
      ...rest,
      ip,
    };

    // SQL and CSV adapters represent absent reply IDs as null or empty strings.
    if (!result.rid) delete result.rid;
    if (!result.pid) delete result.pid;
    if (!result.rid && !result.pid) {
      const anchor = readAnchor(storedAnchor);
      if (anchor) result.anchor = anchor;
    }

    if (admin) result.ua = uaText;

    const author = users.find((item) => item.objectId === source.user_id);

    if (author) {
      result.nick = author.display_name;
      result.mail = author.email;
      result.link = author.url;
      result.type = author.type;
      result.label = author.label;
    }

    if (admin || !config.disableUserAgent) {
      const parsed = services.userAgent?.parse(uaText);

      if (parsed) {
        result.browser = `${parsed.browser?.name ?? ''}${(parsed.browser?.version ?? '')
          .split('.')
          .slice(0, 2)
          .join('.')}`;
        result.os = [parsed.os?.name, parsed.os?.version].filter(Boolean).join(' ');
      }
    } else {
      delete result.browser;
      delete result.os;
    }

    result.avatar = await avatar(author ?? source);
    if (currentUser(ctx)) result.orig = result.comment;
    if (!admin) delete result.mail;

    if ((admin || !config.disableRegion) && ip && services.region) {
      result.addr = await services.region.lookup(ip, admin ? 3 : 1);
    }

    if (services.markdown) {
      result.comment = await services.markdown.render(result.comment as string);
    }

    result.like = Number(result.like) || 0;
    if (typeof result.sticky === 'string') result.sticky = Boolean(Number(result.sticky));
    result.time = new Date(result.inserted_at as Date | string).getTime();
    if (!ctx.state.deprecated) delete result.inserted_at;
    delete result.created_at;
    delete result.updated_at;
    if (!admin) delete result.ip;

    return { ...result, url: source.identifier };
  };
};

export const replyTarget = async (
  model: WalineModels['Comment'],
  identifier: string,
  pid: unknown,
  rid: unknown,
) => {
  const parentId = optionalReplyId(pid === '' ? undefined : pid, 'pid');
  const rootId = optionalReplyId(rid === '' ? undefined : rid, 'rid');
  if (!parentId && !rootId) return;

  const objectId = parentId ?? rootId;
  const [parent] = await model.select({ objectId, identifier });
  if (!parent || parent.identifier !== identifier || String(parent.objectId) !== String(objectId)) {
    return badRequest({ field: 'pid' });
  }
  // Missing reply references are null in SQL and empty strings in CSV.
  const expected = parent.rid === '' ? parent.objectId : (parent.rid ?? parent.objectId);

  if (rootId && String(rootId) !== String(expected)) badRequest({ field: 'rid' });
  if (parent.rid) {
    const [root] = await model.select({ objectId: parent.rid, identifier });
    if (
      !root ||
      root.identifier !== identifier ||
      String(root.objectId) !== String(expected) ||
      root.pid ||
      root.rid
    ) {
      badRequest({ field: 'rid' });
    }
  }

  return { parent, rootId: expected };
};

export const createThreadFormatter = (runtime: CoreRuntime) => {
  const { config } = runtime;
  const formatComment = createCommentFormatter(runtime);
  return async (
    models: WalineModels,
    roots: WalineComment[],
    where: Where<WalineComment>,
    ctx: WalineContext,
  ) => {
    if (!roots.length) return { data: [], count: 0 };
    const rootIds = roots.map(({ objectId }) => objectId);
    const children = await selectBatches(rootIds, (batch) =>
      models.Comment.select({ ...where, rid: ['IN', batch] }),
    );
    const ids = [
      ...new Set(
        [...roots, ...children]
          .map(({ user_id }) => user_id)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const users = await selectBatches(ids, (batch) =>
      models.Users.select({ objectId: ['IN', batch] }),
    );
    const comments = [...roots, ...children];

    if (Array.isArray(config.levels)) {
      const mails = [...new Set(comments.map(({ mail }) => mail).filter(Boolean))] as string[];
      const counts = await countByAuthor(models.Comment, ids, mails);

      for (const comment of comments) {
        const count = counts.find((item) =>
          comment.user_id ? item.user_id === comment.user_id : item.mail === comment.mail,
        )?.count;
        comment.level = levelFor(config.levels, count ?? 0);
      }
    }

    const data = await Promise.all(
      roots.map(async (root) => {
        const item = await formatComment(root, ctx, users);
        const formattedChildren = await Promise.all(
          children
            .filter(({ rid }) => rid === root.objectId)
            .map((child) => formatComment(child, ctx, users)),
        );
        item.children = formattedChildren;
        const map = new Map([
          [item.objectId, item],
          ...formattedChildren.map((child) => [child.objectId, child] as const),
        ]);

        for (const child of formattedChildren) {
          const parent = child.pid === undefined ? undefined : map.get(child.pid);
          if (parent) {
            child.reply_user = {
              nick: parent.nick,
              link: parent.link,
              avatar: parent.avatar,
            };
          }
        }

        return item;
      }),
    );
    return { data, count: comments.length };
  };
};
