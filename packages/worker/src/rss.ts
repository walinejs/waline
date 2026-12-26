import { getThreads, resolveCommentUrl } from '@waline/core';
import type { WalineComment, WalineModels, WalineServices, Where } from '@waline/core';

interface FeedOptions {
  models: WalineModels;
  markdown?: WalineServices['markdown'];
  path?: string;
  email?: string;
  userId?: string;
  count?: string;
  siteUrl: string;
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
  markdown,
  path,
  email,
  userId,
  count,
  siteUrl,
  siteName,
}: FeedOptions): Promise<string> => {
  const requestedCount = Number(count);
  const limit = Math.min(
    Math.max(Number.isFinite(requestedCount) ? Math.trunc(requestedCount) : 20, 1),
    50,
  );
  const where: Where<WalineComment> = { status: ['NOT IN', ['waiting', 'spam']] };
  const replies = !path && (Boolean(email) || Boolean(userId));

  if (path) where.url = path;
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
      { field: ['objectId'] },
    );

    where.pid = ['IN', parents.map(({ objectId }) => String(objectId))];
  }

  const comments = await models.Comment.select(where, { desc: 'insertedAt', limit });
  const ids = [...new Set(comments.flatMap(({ user_id }) => (user_id ? [user_id] : [])))];
  const [users, threads] = await Promise.all([
    ids.length ? models.Users.select({ objectId: ['IN', ids] }, { field: ['display_name'] }) : [],
    getThreads(
      models.Counter,
      comments.map((comment) => comment.url),
    ),
  ]);
  const displayNames = new Map(users.map(({ objectId, display_name }) => [objectId, display_name]));
  const title = path
    ? `${siteName} Comments for ${threads.get(path)?.title ?? path}`
    : `${siteName} ${replies ? 'Reply' : 'Recent'} Comments`;
  const items = await Promise.all(
    comments.map(async (comment) => {
      const author =
        [displayNames.get(comment.user_id ?? ''), comment.nick].find(Boolean) ?? 'Anonymous';
      const thread = threads.get(comment.url);
      const page = thread?.title ?? comment.url;
      const itemTitle = `${author} commented${page ? ` on ${page}` : ''}`;
      const link = resolveCommentUrl(siteUrl, comment, thread);
      const body = comment.comment || '';
      const description = markdown ? await markdown.render(body) : body;

      return `<item>
      <guid isPermaLink="false">${escapeXml(String(comment.objectId))}</guid>
      <title>${escapeXml(itemTitle)}</title>
      <description>${escapeXml(description)}</description>
      ${link ? `<link>${escapeXml(link)}</link>` : ''}
      <pubDate>${new Date(comment.insertedAt).toUTCString()}</pubDate>
    </item>`;
    }),
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(path ? `Recent comments for ${path}.` : replies ? 'Recent reply comments.' : 'Recent comments.')}</description>
    ${items.join('\n')}
  </channel>
</rss>`;
};
