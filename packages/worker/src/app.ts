/* oxlint-disable unicorn/catch-error-name, eslint/one-var, eslint/max-statements, eslint/id-length, eslint/max-lines-per-function, eslint/complexity, eslint/prefer-destructuring, typescript/explicit-module-boundary-types, typescript/explicit-function-return-type, typescript/consistent-type-definitions, typescript/no-explicit-any, typescript/no-redundant-type-constituents, typescript/strict-boolean-expressions, typescript/no-unsafe-argument, typescript/prefer-nullish-coalescing, typescript/no-unnecessary-type-assertion, promise/prefer-await-to-callbacks */
import { createPow, createWalineCore, WalineError } from '@waline/core';
import type {
  CreateWalineCoreOptions,
  OAuthServiceInfo,
  WalineContext,
  WalineCore,
  WalineModels,
  WalineServices,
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
import { body, queries } from './request.js';
import { errorResponse, success } from './response.js';
import { renderFeed } from './rss.js';
import { checkRequestDomain } from './secure-domains.js';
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

const serverUrl = (request: Request): string => new URL(request.url).origin;
export const createWalineWorker = <Bindings extends object = WalineWorkerBindings>(
  options: WalineWorkerOptions<Bindings> = {},
) => {
  type Environment = { Bindings: Bindings };
  interface RuntimeState {
    bindings: Bindings & WalineWorkerBindings;
    context: WalineContext;
    core: WalineCore;
    models: WalineModels;
    services: WalineServices;
    siteUrl?: string;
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
    const baseContext: WalineContext = {
      headers: Object.fromEntries(context.req.raw.headers),
      state: { oauthServices },
      ip:
        context.req.header('cf-connecting-ip') ??
        context.req.header('x-forwarded-for')?.split(',')[0]?.trim(),
      origin: context.req.header('origin'),
      referrer: context.req.header('referer'),
      requestUrl: context.req.url,
      serverUrl: bindings.SERVER_URL || serverUrl(context.req.raw),
      signal: context.req.raw.signal,
    };
    const secureDomains = split(bindings.SECURE_DOMAINS);
    checkRequestDomain(context.req.path, baseContext, secureDomains);
    const providedCore = await resolve(options.core, requestContext);
    let models: WalineModels;
    let services: WalineServices;
    let coreOptions: CreateWalineCoreOptions;
    if (providedCore) coreOptions = providedCore;
    else {
      models =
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
    models = coreOptions.models;
    services = coreOptions.services ?? {};
    const pow = createPow(bindings);
    if (pow) services = { ...services, pow };
    const config = { siteUrl: bindings.SITE_URL, secureDomains, ...coreOptions.config };
    const core = createWalineCore({ ...coreOptions, config, services });
    const authorization = context.req.header('authorization');
    const stateToken = queries(context).state;
    const token =
      typeof stateToken === 'string' ? stateToken : authorization?.replace(/^Bearer /u, '');
    if (token) {
      const session = await core.auth.resolveSession({ token }, baseContext);
      if (session) {
        const { token: resolvedToken, ...userInfo } = session;
        baseContext.state.userInfo = userInfo;
        baseContext.state.token = resolvedToken;
      }
    }
    return { bindings, context: baseContext, core, models, services, siteUrl: config.siteUrl };
  };

  const run =
    (
      handler: (runtime: RuntimeState, context: Context<Environment>) => unknown | Promise<unknown>,
      raw = false,
    ) =>
    async (context: Context<Environment>): Promise<Response> => {
      try {
        const state = await runtime(context);
        return success(context, await handler(state, context), raw);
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
  app.get('/ui/*', async (context) => {
    const bindings = (context.env ?? {}) as Bindings & WalineWorkerBindings;
    const services =
      options.oauthServices ?? (await discoverOAuthServices(bindings).catch(() => []));

    return context.html(
      dashboard(bindings, services, split(bindings.SECURE_DOMAINS), options.adminAssetUrl),
    );
  });
  app.get('/ui', (context) => context.redirect('/ui/'));

  app.get(
    '/api/pow',
    run(({ core }, request) => {
      request.header('Cache-Control', 'no-store');
      return core.comment.issuePow();
    }),
  );
  app.on(
    ['GET', 'POST', 'PUT'],
    '/api/thread',
    run(async ({ core, context }, request) => {
      const input = queries(request);
      if (request.req.method === 'GET' || request.req.method === 'HEAD') {
        if (input.type !== undefined) return core.thread.getCounters(input, context);
        return core.thread.get({ path: request.req.query('path') ?? '' }, context);
      }
      const data = await body(request);
      if (request.req.method === 'PUT') {
        return core.thread.update(data as { path: string }, context);
      }
      const counter = { ...data, type: input.type } as Parameters<
        typeof core.thread.changeCounter
      >[0];
      return core.thread.changeCounter(counter, context);
    }),
  );

  const addRoutes = (prefix: string, deprecated: boolean): void => {
    const wrap =
      (handler: (context: Context<Environment>) => Promise<Response>) =>
      (context: Context<Environment>) => {
        if (deprecated) context.header('deprecation', 'true');
        return handler(context);
      };
    app.get(
      `${prefix}/comment`,
      wrap(
        run(({ core, context }, request) => {
          context.state.deprecated = deprecated;
          const input = queries(request);
          if (input.type === 'recent') return core.comment.listRecent(input, context);
          if (input.type === 'count') return core.comment.count(input, context);
          if (input.type === 'list') return core.comment.listForAdmin(input, context);
          if (input.type === 'anchors') return core.comment.anchors(input as any, context);
          return core.comment.list(input as any, context);
        }, deprecated),
      ),
    );
    app.post(
      `${prefix}/comment`,
      wrap(
        run(async ({ core, context }, request) => {
          const input = await body(request);
          return core.comment.create(
            {
              ...input,
              captcha: { turnstile: input.turnstile, recaptchaV3: input.recaptchaV3 },
            } as any,
            context,
          );
        }),
      ),
    );
    app.put(
      `${prefix}/comment/:id?`,
      wrap(
        run(async ({ core, context }, request) =>
          core.comment.update(
            { objectId: requestId(request) ?? '', data: await body(request) },
            context,
          ),
        ),
      ),
    );
    app.delete(
      `${prefix}/comment/:id?`,
      wrap(
        run(({ core, context }, request) =>
          core.comment.remove({ objectId: requestId(request) ?? '' }, context),
        ),
      ),
    );
    // Existing clients send the counter type in the POST body and default GET to time.
    app.on(
      ['GET', 'POST'],
      `${prefix}/article`,
      wrap(
        run(async ({ core, context }, request) => {
          context.state.deprecated = deprecated;
          if (request.req.method === 'POST') {
            const data = (await body(request)) as Parameters<typeof core.thread.changeCounter>[0];
            return core.thread.changeCounter(data, context);
          }
          return core.thread.getCounters(queries(request), context);
        }, deprecated),
      ),
    );
    app.get(
      `${prefix}/user`,
      wrap(
        run(({ core, context }, request) => {
          const input = queries(request);
          return typeof input.email === 'string'
            ? core.user.get(input as any, context)
            : core.user.list(input as any, context);
        }),
      ),
    );
    app.post(
      `${prefix}/user`,
      wrap(
        run(async ({ core, context, services }, request) =>
          core.user.register((await body(request, { context, services })) as any, context),
        ),
      ),
    );
    app.put(
      `${prefix}/user/password`,
      wrap(
        run(async ({ core, context }, request) =>
          core.auth.requestPasswordReset((await body(request)) as any, context),
        ),
      ),
    );
    app.put(
      `${prefix}/user/:id?`,
      wrap(
        run(async ({ core, context }, request) =>
          core.user.update({ objectId: requestId(request), data: await body(request) }, context),
        ),
      ),
    );
    app.delete(
      `${prefix}/user/:id?`,
      wrap(
        run(({ core, context }, request) =>
          core.user.remove({ objectId: requestId(request) ?? '' }, context),
        ),
      ),
    );
    app.get(
      `${prefix}/token`,
      wrap(
        run(({ bindings, context }) => {
          const user = context.state.userInfo;
          const storage =
            options.storageType ??
            (bindings.DB && !options.models && !options.core ? 'd1' : undefined);

          return user?.type === 'administrator' && storage ? { ...user, storage } : user;
        }),
      ),
    );
    app.post(
      `${prefix}/token`,
      wrap(
        run(async ({ core, context, services }, request) => ({
          ...(await core.auth.login((await body(request, { context, services })) as any, context)),
          password: null,
        })),
      ),
    );
    app.delete(`${prefix}/token`, wrap(run(() => Promise.resolve())));
    app.get(
      `${prefix}/token/2fa`,
      wrap(
        run(({ core, context }, request) => {
          const input = queries(request);
          return input.email
            ? core.auth.getTwoFactorStatus(input as any, context)
            : core.auth.createTwoFactorSecret(input, context);
        }),
      ),
    );
    app.post(
      `${prefix}/token/2fa`,
      wrap(
        run(async ({ core, context }, request) =>
          core.auth.enableTwoFactor((await body(request)) as any, context),
        ),
      ),
    );
    app.get(
      `${prefix}/verification`,
      wrap(async (request) => {
        try {
          const { core, context } = await runtime(request);
          await core.verification.verifyEmail(queries(request) as any, context);
          return request.redirect('/ui/login');
        } catch (error) {
          return errorResponse(request, error);
        }
      }),
    );
    app.get(
      `${prefix}/oauth`,
      wrap(async (request) => {
        try {
          const input = queries(request);
          const bindings = (request.env ?? {}) as Bindings & WalineWorkerBindings;
          const redirect = oauthDestination(
            input.redirect,
            bindings,
            split(bindings.SECURE_DOMAINS),
          );
          const services = options.oauthServices ?? (await discoverOAuthServices(bindings));
          const { type, code } = input;

          if (
            typeof type !== 'string' ||
            !/^[a-z][a-z0-9-]*$/u.test(type) ||
            !services.some(({ name }) => name === type)
          ) {
            throw new WalineError('Invalid OAuth provider', 400);
          }

          const { core, context } = await runtime(request, services);
          const origin = bindings.SERVER_URL || serverUrl(request.req.raw);
          const callback = new URL('/api/oauth', origin);
          if (redirect) callback.searchParams.set('redirect', redirect);
          callback.searchParams.set('type', type);

          if (!code) {
            const target = new URL(`${oauthBaseUrl(bindings)}/${type}`);
            target.searchParams.set('redirect', callback.href);
            target.searchParams.set('state', context.state.token ?? '');
            return request.redirect(target.href);
          }

          const state =
            type === 'facebook'
              ? `?${new URLSearchParams({ redirect: callback.href, state: context.state.token ?? '' })}`
              : input.state;
          const result = await core.oauth.authorize({ type, code, state } as any, context);
          if (context.state.userInfo?.objectId && !result.token) {
            return request.redirect('/ui/profile');
          }
          if (redirect && result.token) {
            return request.redirect(addOAuthToken(redirect, result.token, origin));
          }
          return success(request);
        } catch (error) {
          return errorResponse(request, error);
        }
      }),
    );
    app.get(`${prefix}/db`, wrap(run(({ core, context }) => core.database.export({}, context))));
    app.post(
      `${prefix}/db`,
      wrap(
        run(async ({ core, context }, request) =>
          core.database.import(
            { table: String(queries(request).table ?? ''), data: await body(request) },
            context,
          ),
        ),
      ),
    );
    app.put(
      `${prefix}/db`,
      wrap(
        run(async ({ core, context }, request) => {
          const input = queries(request);
          return core.database.update(
            {
              table: String(input.table ?? ''),
              objectId: String(input.objectId ?? ''),
              data: await body(request),
            },
            context,
          );
        }),
      ),
    );
    app.delete(
      `${prefix}/db`,
      wrap(
        run(({ core, context }, request) =>
          core.database.clear({ table: String(queries(request).table ?? '') }, context),
        ),
      ),
    );
    app.get(
      `${prefix}/comment/rss`,
      wrap(async (request) => {
        try {
          const { bindings, core, models, services, siteUrl } = await runtime(request);
          const input = request.req.query();
          const xml = await renderFeed({
            models,
            lookup: core.thread.lookup,
            markdown: services.markdown,
            path: input.path,
            email: input.email,
            userId: input.user_id,
            count: input.count,
            siteUrl,
            feedUrl: siteUrl || bindings.SERVER_URL || serverUrl(request.req.raw),
            siteName: bindings.SITE_NAME || 'Waline',
          });
          return new Response(xml, {
            headers: { 'content-type': 'application/rss+xml; charset=UTF-8' },
          });
        } catch (error) {
          return errorResponse(request, error);
        }
      }),
    );
  };

  addRoutes('/api', false);
  addRoutes('', true);
  app.notFound((context) => context.json({ errno: 404, errmsg: 'Not Found' }, 404));
  app.onError((error, context) => errorResponse(context, error));
  return app;
};
