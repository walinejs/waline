const path = require('node:path');
const qs = require('node:querystring');
const { matchesSecureDomain } = require('@waline/core');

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

  async useCaptchaCheck() {
    const { RECAPTCHA_V3_SECRET, TURNSTILE_SECRET } = process.env;
    const { turnstile, recaptchaV3 } = this.post();

    if (TURNSTILE_SECRET) {
      return this.useRecaptchaOrTurnstileCheck({
        secret: TURNSTILE_SECRET,
        token: turnstile,
        api: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        method: 'POST',
      });
    }

    if (RECAPTCHA_V3_SECRET) {
      return this.useRecaptchaOrTurnstileCheck({
        secret: RECAPTCHA_V3_SECRET,
        token: recaptchaV3,
        api: 'https://recaptcha.net/recaptcha/api/siteverify',
        method: 'GET',
      });
    }
  }

  async useRecaptchaOrTurnstileCheck({ secret, token, api, method }) {
    if (!secret) {
      return;
    }

    if (!token) {
      return this.ctx.throw(403);
    }

    const query = qs.stringify({
      secret,
      response: token,
      remoteip: this.ctx.ip,
    });

    const requestUrl = method === 'GET' ? `${api}?${query}` : api;
    const options =
      method === 'GET'
        ? {}
        : {
            method,
            headers: {
              'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
            },
            body: query,
          };

    const response = await fetch(requestUrl, options).then((resp) => resp.json());

    if (!response.success) {
      think.logger.debug('RecaptchaV3 or Turnstile Result:', JSON.stringify(response, null, '\t'));

      return this.ctx.throw(403);
    }
  }
};
