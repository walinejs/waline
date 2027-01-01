const RSS = require('rss');
const { resolveCommentUrl } = require('@waline/core');
const BaseRest = require('../rest.js');
const { getMarkdownParser } = require('../../service/markdown/index.js');
const { think } = require('thinkjs');

const markdownParser = getMarkdownParser(think.config('markdown'));

const buildRssXml = ({ title, link, description, items }) => {
  const channelLink = link || '';
  const now = new Date().toUTCString();

  const feed = new RSS({
    title,
    description,
    site_url: channelLink,
    pubDate: now,
  });

  items.forEach((item) => {
    feed.item({
      title: item.title || 'Comment',
      description: item.description,
      url: item.link || '',
      guid: item.guid || item.link || '',
      date: item.pubDate || now,
    });
  });

  return feed.xml({ indent: true });
};

const setRssResponse = (ctx, xml) => {
  ctx.set('Content-Type', 'application/rss+xml; charset=utf-8');
  ctx.body = xml;
};

module.exports = class extends BaseRest {
  getAction() {
    return this.runCore(
      async (core, ctx) => {
        const { models, site, lookup } = await core.site.scope({}, ctx);
        return this.renderFeed(models, site, lookup);
      },
      { raw: true },
    );
  }

  async renderFeed(models, site, lookup) {
    const {
      path: legacyPath,
      identifier: path = legacyPath,
      email,
      user_id: userId,
      count,
    } = this.get();
    const limit = Number.isFinite(Number(count)) ? Number(count) : 20;
    const safeLimit = Math.min(Math.max(limit, 1), 50);

    const siteUrl = site.url || process.env.SITE_URL || this.ctx.serverURL;
    const siteName = site.name || process.env.SITE_NAME || 'Waline';

    const where = {
      status: ['NOT IN', ['waiting', 'spam']],
    };

    if (path) {
      where.identifier = path;
    } else if (email || userId) {
      const parentWhere = {
        status: ['NOT IN', ['waiting', 'spam']],
      };

      if (email && userId) {
        parentWhere._complex = {
          _logic: 'or',
          mail: email,
          user_id: userId,
        };
      } else if (email) {
        parentWhere.mail = email;
      } else if (userId) {
        parentWhere.user_id = userId;
      }

      const parents = await models.Comment.select(parentWhere, {});
      const parentIds = parents.map(({ id }) => id);

      if (parentIds.length === 0) {
        setRssResponse(
          this.ctx,
          buildRssXml({
            title: `${siteName} Reply Comments`,
            link: siteUrl,
            description: 'Recent reply comments.',
            items: [],
          }),
        );
        return;
      }

      where.pid = ['IN', parentIds];
    }

    const comments = await models.Comment.select(where, {
      desc: 'inserted_at',
      limit: safeLimit,
      field: ['id', 'comment', 'inserted_at', 'link', 'nick', 'identifier', 'user_id'],
    });

    const userModel = this.getModel('Users');
    const userIds = [
      ...new Set(comments.map(({ user_id }) => user_id).filter((id) => id != null && id !== '')),
    ];
    const [threads, users, md] = await Promise.all([
      lookup(path ? [path] : comments.map((comment) => comment.identifier)),
      userIds.length
        ? userModel.select({ id: ['IN', userIds] }, { field: ['id', 'display_name'] })
        : [],
      markdownParser,
    ]);
    const items = comments.map((comment) => {
      const user = users.find(
        ({ id }) => comment.user_id != null && String(id) === String(comment.user_id),
      );
      const nick = user?.display_name || comment.nick || 'Anonymous';
      const thread = threads.get(comment.identifier) || { path: comment.identifier };
      const name = thread.title || thread.path;
      const description = md(comment.comment || '');

      return {
        title: `${nick} commented${name ? ` on ${name}` : ''}`,
        link: resolveCommentUrl(thread, comment.id, site.url || process.env.SITE_URL),
        guid: String(comment.id),
        pubDate: new Date(comment.inserted_at).toUTCString(),
        description,
      };
    });

    const page = threads.get(path);
    const title = path
      ? `${siteName} Comments for ${page?.title || path}`
      : email || userId
        ? `${siteName} Reply Comments`
        : `${siteName} Recent Comments`;
    const description = path
      ? `Recent comments for ${page?.title || path}.`
      : email || userId
        ? 'Recent reply comments.'
        : 'Recent comments.';

    setRssResponse(
      this.ctx,
      buildRssXml({
        title,
        link: page?.url || siteUrl,
        description,
        items,
      }),
    );
  }
};
