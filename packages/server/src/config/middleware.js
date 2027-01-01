const cors = require('@koa/cors');
const routerREST = require('think-router-rest');

const { isNetlify, netlifyFunctionPrefix } = require('./netlify.js');

const isDev = think.env === 'development';
const isTcb = think.env === 'cloudbase';
const isAliyunFC = think.env === 'aliyun-fc' || Boolean(process.env.FC_RUNTIME_VERSION);
const apiPrefix = '/api/';

module.exports = [
  (ctx, next) => {
    if (
      isNetlify &&
      (ctx.path === netlifyFunctionPrefix || ctx.path.startsWith(`${netlifyFunctionPrefix}/`))
    ) {
      ctx.path = ctx.path.slice(netlifyFunctionPrefix.length) || '/';
    }

    return next();
  },
  {
    handle: 'router',
    options: { prefix: [apiPrefix] },
  },
  (ctx, next) => {
    // ThinkJS also resolves controller names without a prefix. Leave plugin paths alone.
    if (
      !ctx.path.startsWith(apiPrefix) &&
      ctx.controller !== 'index' &&
      Object.hasOwn(ctx.app.controllers, ctx.controller)
    ) {
      ctx.status = 404;
      return;
    }

    return next();
  },
  {
    handle: 'fetch-oauth-service',
  },
  {
    handle: 'dashboard',
    match: /^\/ui(?:\/|$)/u,
  },

  {
    handle: 'meta',
    options: {
      logRequest: isDev,
      sendPowerBy: false,
      sendResponseTime: isDev,
      requestTimeoutCallback: isTcb || isAliyunFC || isNetlify ? false : () => {},
    },
  },

  {
    handle: 'version',
  },

  { handle: cors },

  {
    handle: 'trace',
    enable: !think.isCli,
    options: {
      debug: true,
      contentType: () => 'json',
      error(err, ctx) {
        if (/favicon.ico$/u.test(ctx.url)) {
          return;
        }

        if (think.isPrevent(err)) {
          return false;
        }

        console.error(err);
      },
    },
  },

  {
    handle: 'payload',
    options: {
      keepExtensions: true,
      limit: '5mb',
    },
  },

  { handle: routerREST },

  'logic',
  {
    handle: 'plugin',
  },
  'controller',
];
