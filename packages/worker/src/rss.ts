import { resolveCommentUrl } from '@waline/core';
import type { WalineComment, WalineCore, WalineModels, WalineServices, Where } from '@waline/core';

interface FeedOptions {
  models: WalineModels;
  lookup: WalineCore['thread']['lookup'];
  markdown?: WalineServices['markdown'];
  path?: string;
  email?: string;
  userId?: string;
  count?: string;
  siteUrl?: string;
  feedUrl: string;
  siteName: string;
}

const escapeXml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

export const renderFeed = async ({
  models,
  lookup,
  markdown,
  path,
  email,
  userId,
  count,
  siteUrl,
  feedUrl,
  siteName,
}: FeedOptions): Promise<string> => {
  const requestedCount = Number(count);
  const limit = Math.min(
    Math.max(Number.isFinite(requestedCount) ? Math.trunc(requestedCount) : 20, 1),
    50,
  );
  const where: Where<WalineComment> = { status: ['NOT IN', ['waiting', 'spam']] };
  const replies = !path && (Boolean(email) || Boolean(userId));

  if (path) where.identifier = path;
  else if (replies) {
    const parents = await models.Comment.select(
      {
        ...where,
        _complex: {
          _logic: 'or',
          ...(email ? { mail: email } : {}),
          ...(userId ? { user_id: userId } : {}),
        },
      },
      { field: ['id'] },
    );

    where.pid = ['IN', parents.map(({ id }) => String(id))];
  }

  const comments = await models.Comment.select(where, { desc: 'inserted_at', limit });
  const ids = [
    ...new Set(
      comments.flatMap(({ user_id }) => (user_id == null || user_id === '' ? [] : [user_id])),
    ),
  ];
  const [threads, users] = await Promise.all([
    lookup(path ? [path] : comments.map((comment) => comment.identifier)),
    ids.length ? models.Users.select({ id: ['IN', ids] }, { field: ['display_name'] }) : [],
  ]);
  const displayNames = new Map(users.map(({ id, display_name }) => [String(id), display_name]));
  const page = path ? threads.get(path) : undefined;
  const pageName = page?.title ?? path;
  const title = path
    ? `${siteName} Comments for ${pageName}`
    : `${siteName} ${replies ? 'Reply' : 'Recent'} Comments`;
  const items = await Promise.all(
    comments.map(async (comment) => {
      const author =
        [displayNames.get(String(comment.user_id ?? '')), comment.nick].find(Boolean) ??
        'Anonymous';
      const thread = threads.get(comment.identifier) ?? { path: comment.identifier };
      const link = resolveCommentUrl(thread, comment.id, siteUrl);
      const name = thread.title ?? comment.identifier;
      const itemTitle = `${author} commented${name ? ` on ${name}` : ''}`;
      const body = comment.comment || '';
      const description = markdown ? await markdown.render(body) : body;

      return `<item>
      <guid isPermaLink="false">${escapeXml(String(comment.id))}</guid>
      <title>${escapeXml(itemTitle)}</title>
      <description>${escapeXml(description)}</description>
      ${link ? `<link>${escapeXml(link)}</link>` : ''}
      <pubDate>${new Date(comment.inserted_at).toUTCString()}</pubDate>
    </item>`;
    }),
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>${escapeXml(page?.url ?? feedUrl)}</link>
    <description>${escapeXml(path ? `Recent comments for ${pageName}.` : replies ? 'Recent reply comments.' : 'Recent comments.')}</description>
    ${items.join('\n')}
  </channel>
</rss>`;
};
