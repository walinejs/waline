/* oxlint-disable unicorn/catch-error-name, eslint/one-var, eslint/id-length, eslint/max-lines-per-function, eslint/complexity, typescript/explicit-module-boundary-types, typescript/explicit-function-return-type, typescript/consistent-type-definitions, typescript/no-explicit-any, typescript/no-redundant-type-constituents, typescript/strict-boolean-expressions, typescript/no-unsafe-argument, typescript/prefer-nullish-coalescing, typescript/no-unnecessary-type-assertion, promise/prefer-await-to-callbacks */
import { createPow, createWalineCore, WalineError } from '@waline/core';
import type {
  CreateWalineCoreOptions,
  OAuthServiceInfo,
  WalineContext,
  WalineCore,
  WalineServices,
  WalineSite,
} from '@waline/core';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { cors } from 'hono/cors';
import { methodOverride } from 'hono/method-override';

import packageJson from '../package.json' with { type: 'json' };
import { createD1Models } from './d1.js';
import { dashboard } from './dashboard.js';
import { demo } from './demo.js';
import { addOAuthToken, discoverOAuthServices, oauthBaseUrl, oauthDestination } from './oauth.js';
import { body, createRequestContext, queries } from './request.js';
import { errorResponse, success } from './response.js';
import { renderFeed } from './rss.js';
import { serverEndpoint } from './server-url.js';
import { createDefaultServices } from './services.js';
import type {
  Resolvable,
  WalineWorkerBindings,
  WalineWorkerOptions,
  WorkerResolverContext,
} from './types.js';

const isFalse = (value: unknown): boolean =>
  typeof value === 'string' && ['0', 'false'].includes(value.toLowerCase());
const split = (value: unknown): string[] | undefined =>
  typeof value === 'string' ? value.split(/\s*,\s*/u).filter(Boolean) : undefined;

const resolve = async <T, B extends object>(
  value: Resolvable<T, B> | undefined,
  context: WorkerResolverContext<B>,
): Promise<T | undefined> =>
  typeof value === 'function'
    ? (value as (context: WorkerResolverContext<B>) => T | Promise<T>)(context)
    : value;

const requestId = (context: Context): string | undefined =>
  context.req.query('id') || context.req.param('id');

const serverUrl = (context: Context): string =>
  (context.env as WalineWorkerBindings | undefined)?.SERVER_URL || new URL(context.req.url).origin;

export const createWalineWorker = <Bindings extends object = WalineWorkerBindings>(
  options: WalineWorkerOptions<Bindings> = {},
) => {
  type Environment = { Bindings: Bindings };
  interface RuntimeState {
    bindings: Bindings & WalineWorkerBindings;
    context: WalineContext;
    core: WalineCore;
    services: WalineServices;
  }
  const app = new Hono<Environment>();

  const override = methodOverride({ app, query: 'method' });
  app.on('POST', '*', (context, next) =>
    /^(?:GET|PUT|DELETE)$/iu.test(context.req.query('method') ?? '')
      ? override(context, next)
      : next(),
  );
  app.use('*', cors());
  app.use('*', async (context, next) => {
    context.header('x-waline-version', packageJson.version);
    await next();
  });

  const runtime = async (
    context: Context<Environment>,
    oauthServices: OAuthServiceInfo[] = options.oauthServices ?? [],
  ) => {
    const bindings = (context.env ?? {}) as Bindings & WalineWorkerBindings;
    const requestContext: WorkerResolverContext<Bindings> = {
      bindings,
      context,
      request: context.req.raw,
    };
    const { baseContext, token } = createRequestContext(context, {
      oauthServices,
      secureDomains: split(bindings.SECURE_DOMAINS),
      serverUrl: serverUrl(context),
    });
    const providedCore = await resolve(options.core, requestContext);
    let services: WalineServices;
    let coreOptions: CreateWalineCoreOptions;
    if (providedCore) coreOptions = providedCore;
    else {
      const models =
        (await resolve(options.models, requestContext)) ??
        (bindings.DB
          ? createD1Models(bindings.DB, { tablePrefix: options.tablePrefix })
          : (undefined as never));
      if (!models) throw new Error('A D1 DB binding or options.models is required');
      const defaults = createDefaultServices(bindings, options.renderNotificationTemplate);
      services = { ...defaults, ...(await resolve(options.services, requestContext)) };
      coreOptions = {
        models,
        services,
        hooks: await resolve(options.hooks, requestContext),
        logger: (await resolve(options.logger, requestContext)) ?? console,
        config: {
          audit: Boolean(bindings.COMMENT_AUDIT && !isFalse(bindings.COMMENT_AUDIT)),
          avatarProxy:
            typeof bindings.AVATAR_PROXY === 'string' && !isFalse(bindings.AVATAR_PROXY)
              ? bindings.AVATAR_PROXY
              : '',
          disableRegion: Boolean(bindings.DISABLE_REGION && !isFalse(bindings.DISABLE_REGION)),
          disableUserAgent: Boolean(
            bindings.DISABLE_USERAGENT && !isFalse(bindings.DISABLE_USERAGENT),
          ),
          forbiddenWords: split(bindings.FORBIDDEN_WORDS),
          forceLogin: bindings.LOGIN === 'force',
          ipQps: Number(bindings.IPQPS ?? 60),
          levels:
            bindings.LEVELS && !isFalse(bindings.LEVELS)
              ? split(bindings.LEVELS)?.map(Number)
              : false,
          likeIncMax: Number(bindings.LIKE_INC_MAX || 1),
          serverUrl: bindings.SERVER_URL,
          normalUserType:
            services.notification?.verification && bindings.SERVER_URL
              ? `verify:${crypto.randomUUID().replaceAll('-', '')}:${Date.now() + 3_600_000}`
              : 'guest',
          ...(await resolve(options.config, requestContext)),
        },
      };
    }
    services = coreOptions.services ?? {};
    const pow = createPow(bindings);
    if (pow) services = { ...services, pow };
    const config = {
      secureDomains: split(bindings.SECURE_DOMAINS),
      siteName: bindings.SITE_NAME,
      siteUrl: bindings.SITE_URL,
      ...coreOptions.config,
    };
    const core = createWalineCore({ ...coreOptions, config, services });
    if (token) {
      const session = await core.auth.resolveSession({ token }, baseContext);
      if (session) {
        const { token: resolvedToken, ...userInfo } = session;
        baseContext.state.userInfo = userInfo;
        baseContext.state.token = resolvedToken;
      }
    }
    return { bindings, context: baseContext, core, services };
  };

  const run =
    (
      handler: (runtime: RuntimeState, context: Context<Environment>) => unknown | Promise<unknown>,
    ) =>
    async (context: Context<Environment>): Promise<Response> => {
      try {
        const state = await runtime(context);
        return success(context, await handler(state, context));
      } catch (error) {
        try {
          await options.onError?.(error, {
            headers: Object.fromEntries(context.req.raw.headers),
            state: {},
          });
        } catch {
          /* ignore error observer failures */
        }
        return errorResponse(context, error, true);
      }
    };

  app.get('/', (context) => {
    const bindings = (context.env ?? {}) as Bindings & WalineWorkerBindings;

    return context.html(demo(bindings));
  });
  app.get('/ui', (context) => {
    const { pathname } = serverEndpoint(serverUrl(context), '/ui/');
    return context.redirect(`${pathname}${new URL(context.req.url).search}`);
  });
  app.get('/ui/*', async (context) => {
    const bindings = (context.env ?? {}) as Bindings & WalineWorkerBindings;
    const services =
      options.oauthServices ?? (await discoverOAuthServices(bindings).catch(() => []));

    return context.html(
      dashboard(bindings, services, split(bindings.SECURE_DOMAINS), options.adminAssetUrl),
    );
  });

  const api = app.basePath('/api');

  api.get(
    '/pow',
    run(({ core }, request) => {
      request.header('Cache-Control', 'no-store');
      return core.comment.issuePow();
    }),
  );

  api.on(
    ['GET', 'POST', 'PUT'],
    '/thread',
    run(async ({ core, context }, request) => {
      const input = queries(request);
      if (request.req.method === 'GET' || request.req.method === 'HEAD') {
        if (input.type !== undefined) return core.thread.getCounters(input, context);
        const identifier = input.identifier ?? input.path;

        return core.thread.get({ identifier: identifier as string }, context);
      }
      const data = await body(request);
      if (request.req.method === 'PUT') {
        const { identifier = data.path } = data;

        return core.thread.update({ ...data, identifier: identifier as string }, context);
      }
      const counter = { ...data, type: input.type } as Parameters<
        typeof core.thread.changeCounter
      >[0];
      return core.thread.changeCounter(counter, context);
    }),
  );

  api
    .get(
      '/site',
      run(({ core, context }) => core.site.list({}, context)),
    )
    .post(
      '/site',
      run(async ({ core, context }, request) =>
        core.site.create(
          (await body(request)) as Pick<WalineSite, 'site_id' | 'name' | 'url'>,
          context,
        ),
      ),
    )
    .put(
      '/site',
      run(async ({ core, context }, request) => core.site.update(await body(request), context)),
    )
    .delete(
      '/site',
      run(({ core, context }) => core.site.delete({}, context)),
    );

  api
    .get(
      '/comment',
      run(({ core, context }, request) => {
        const input = queries(request);
        if (input.type === 'recent') return core.comment.listRecent(input, context);
        if (input.type === 'count') return core.comment.count(input, context);
        if (input.type === 'list') return core.comment.listForAdmin(input, context);
        if (input.type === 'anchors') return core.comment.anchors(input as any, context);
        return core.comment.list(input as any, context);
      }),
    )
    .post(
      '/comment',
      run(async ({ core, context }, request) => {
        const input = await body(request);
        const { captcha, turnstile, recaptchaV3 } = input;
        return core.comment.create(
          { ...input, captcha: { captcha, turnstile, recaptchaV3 } } as any,
          context,
        );
      }),
    )
    .put(
      '/comment/:id?',
      run(async ({ core, context }, request) =>
        core.comment.update({ id: requestId(request) ?? '', data: await body(request) }, context),
      ),
    )
    .delete(
      '/comment/:id?',
      run(({ core, context }, request) =>
        core.comment.remove({ id: requestId(request) ?? '' }, context),
      ),
    );

  api
    .get(
      '/user',
      run(({ core, context }, request) => {
        const input = queries(request);
        return typeof input.email === 'string'
          ? core.user.get(input as any, context)
          : core.user.list(input as any, context);
      }),
    )
    .post(
      '/user',
      run(async ({ core, context, services }, request) =>
        core.user.register(
          (await body(request, { context, services, action: 'register' })) as any,
          context,
        ),
      ),
    )
    .put(
      '/user/password',
      run(async ({ core, context }, request) =>
        core.auth.requestPasswordReset((await body(request)) as any, context),
      ),
    )
    .put(
      '/user/:id?',
      run(async ({ core, context }, request) =>
        core.user.update({ id: requestId(request), data: await body(request) }, context),
      ),
    )
    .delete(
      '/user/:id?',
      run(({ core, context }, request) =>
        core.user.remove({ id: requestId(request) ?? '' }, context),
      ),
    );

  api
    .get(
      '/token',
      run(({ bindings, context }) => {
        const user = context.state.userInfo;
        const storage =
          options.storageType ??
          (bindings.DB && !options.models && !options.core ? 'd1' : undefined);

        return user?.type === 'administrator' && storage ? { ...user, storage } : user;
      }),
    )
    .post(
      '/token',
      run(async ({ core, context, services }, request) => ({
        ...(await core.auth.login(
          (await body(request, { context, services, action: 'login' })) as any,
          context,
        )),
        password: null,
      })),
    )
    .delete(
      '/token',
      run(() => Promise.resolve()),
    )
    .get(
      '/token/2fa',
      run(({ core, context }, request) => {
        const input = queries(request);
        return input.email
          ? core.auth.getTwoFactorStatus(input as any, context)
          : core.auth.createTwoFactorSecret(input, context);
      }),
    )
    .post(
      '/token/2fa',
      run(async ({ core, context }, request) =>
        core.auth.enableTwoFactor((await body(request)) as any, context),
      ),
    );

  api.get('/verification', async (ctx) => {
    try {
      const { core, context } = await runtime(ctx);
      await core.verification.verifyEmail(queries(ctx) as any, context);
      return ctx.redirect(serverEndpoint(serverUrl(ctx), '/ui/login').pathname);
    } catch (error) {
      return errorResponse(ctx, error);
    }
  });

  api.get('/oauth', async (ctx) => {
    try {
      const input = queries(ctx);
      const bindings = (ctx.env ?? {}) as Bindings & WalineWorkerBindings;
      const redirect = oauthDestination(input.redirect, bindings, split(bindings.SECURE_DOMAINS));
      const services = options.oauthServices ?? (await discoverOAuthServices(bindings));
      const { type, code } = input;

      if (
        typeof type !== 'string' ||
        !/^[a-z][a-z0-9-]*$/u.test(type) ||
        !services.some(({ name }) => name === type)
      ) {
        throw new WalineError('Invalid OAuth provider', 400);
      }

      const { core, context } = await runtime(ctx, services);
      const base = serverUrl(ctx);
      const callback = serverEndpoint(base, '/api/oauth');
      if (redirect) callback.searchParams.set('redirect', redirect);
      callback.searchParams.set('type', type);

      if (!code) {
        const target = new URL(`${oauthBaseUrl(bindings)}/${type}`);
        target.searchParams.set('redirect', callback.href);
        target.searchParams.set('state', context.state.token ?? '');
        return ctx.redirect(target.href);
      }

      const state =
        type === 'facebook'
          ? `?${new URLSearchParams({ redirect: callback.href, state: context.state.token ?? '' })}`
          : input.state;
      const result = await core.oauth.authorize({ type, code, state } as any, context);
      if (context.state.userInfo && !result.token) {
        return ctx.redirect(serverEndpoint(base, '/ui/profile').pathname);
      }
      if (redirect && result.token) {
        return ctx.redirect(addOAuthToken(redirect, result.token, base));
      }
      return success(ctx);
    } catch (error) {
      return errorResponse(ctx, error);
    }
  });

  api
    .get(
      '/db',
      run(({ core, context }) => core.database.export({}, context)),
    )
    .post(
      '/db',
      run(async ({ core, context }, request) =>
        core.database.import(
          { table: String(queries(request).table ?? ''), data: await body(request) },
          context,
        ),
      ),
    )
    .put(
      '/db',
      run(async ({ core, context }, request) => {
        const input = queries(request);
        return core.database.update(
          {
            table: String(input.table ?? ''),
            id: String(input.id ?? ''),
            data: await body(request),
          },
          context,
        );
      }),
    )
    .delete(
      '/db',
      run(({ core, context }, request) =>
        core.database.clear({ table: String(queries(request).table ?? '') }, context),
      ),
    );

  api.get('/comment/rss', async (ctx) => {
    try {
      const { bindings, context, core, services } = await runtime(ctx);
      const { models, site, lookup } = await core.site.scope({}, context);
      const input = ctx.req.query();
      const xml = await renderFeed({
        models,
        lookup,
        markdown: services.markdown,
        path: input.identifier ?? input.path,
        email: input.email,
        userId: input.user_id,
        count: input.count,
        siteUrl: site.url || bindings.SITE_URL,
        feedUrl: site.url || bindings.SITE_URL || serverUrl(ctx),
        siteName: site.name || bindings.SITE_NAME || 'Waline',
      });
      return new Response(xml, {
        headers: { 'content-type': 'application/rss+xml; charset=UTF-8' },
      });
    } catch (error) {
      return errorResponse(ctx, error);
    }
  });

  app.notFound((context) => context.json({ errno: 404, errmsg: 'Not Found' }, 404));
  app.onError((error, context) => errorResponse(context, error));
  return app;
};
