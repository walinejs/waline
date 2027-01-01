const path = require('node:path');
const { matchesSecureDomain, verifyCaptcha } = require('@waline/core');

module.exports = class BaseLogic extends think.Logic {
  constructor(...args) {
    super(...args);
    this.modelInstance = this.getModel('Users');
    this.resource = this.getResource();
    this.id = this.getId();
  }

  async __before() {
    const referrerCheckResult = this.referrerCheck();
    if (!referrerCheckResult) {
      return this.ctx.throw(403);
    }

    this.ctx.state.userInfo = {};
    const { authorization } = this.ctx.req.headers;
    const { state } = this.get();

    if (!authorization && !state) {
      return;
    }

    const token = state || authorization.replace(/^Bearer /u, '');
    const core = this.service('core').create(this);
    const session = await core.auth.resolveSession(
      { token },
      {
        headers: this.ctx.req.headers,
        state: this.ctx.state,
        ip: this.ctx.ip,
        origin: this.ctx.origin,
        referrer: this.ctx.referrer(true),
        requestUrl: this.ctx.url,
        serverUrl: this.ctx.serverURL,
      },
    );

    if (session) {
      const { token: resolvedToken, ...userInfo } = session;
      this.ctx.state.userInfo = userInfo;
      this.ctx.state.token = resolvedToken;
    }
  }

  referrerCheck() {
    const { secureDomains } = this.config();
    if (!secureDomains) {
      return true;
    }

    const whitelistPath = ['/api/comment/rss'];
    const isOAuthCallback = this.ctx.path === '/api/oauth' && this.get('code');
    if ((this.ctx.path && whitelistPath.includes(this.ctx.path)) || isOAuthCallback) {
      return true;
    }

    const referrer = this.ctx.referrer(true);
    let { origin } = this.ctx;
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);

        origin = parsedOrigin.hostname;
      } catch (err) {
        console.error('Invalid origin format:', origin, err);
      }
    }

    // Local development and OAuth exceptions must not expand the trusted page domains.
    const requestDomains = [
      ...(think.isArray(secureDomains) ? secureDomains : [secureDomains]),
      'localhost',
      '127.0.0.1',
      ...this.ctx.state.oauthServices.map(({ origin: domainOrigin }) => domainOrigin),
    ];

    return requestDomains.some(
      (domain) => domain && matchesSecureDomain(domain, referrer || origin),
    );
  }

  getResource() {
    const filename = this.__filename || __filename;
    const last = filename.lastIndexOf(path.sep);

    return filename.slice(last + 1, -3);
  }

  getId() {
    const id = this.get('id');

    if (id && (think.isString(id) || think.isNumber(id))) {
      return id;
    }

    const last = decodeURIComponent(this.ctx.path.split('/').pop());

    if (last !== this.resource || this.ctx.path.endsWith(`/${this.resource}/${this.resource}`)) {
      return last;
    }

    return '';
  }

  async useCaptchaCheck(action) {
    if (!(await verifyCaptcha(process.env, this.post(), this.ctx.ip, action))) {
      return this.ctx.throw(403);
    }
  }
};
