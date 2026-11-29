/* oxlint-disable unicorn/catch-error-name, eslint/one-var, eslint/max-statements, eslint/id-length, eslint/curly, eslint/no-console, eslint/max-lines-per-function, eslint/complexity, eslint/prefer-destructuring, typescript/explicit-module-boundary-types, typescript/explicit-function-return-type, typescript/consistent-type-definitions, typescript/no-explicit-any, typescript/no-redundant-type-constituents, typescript/strict-boolean-expressions, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/prefer-nullish-coalescing, typescript/no-unnecessary-type-assertion, promise/prefer-await-to-callbacks */
import { createWalineCore, WalineError } from '@waline/core';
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

import packageJson from '../package.json' with { type: 'json' };
import { createD1Models } from './d1.js';
import { dashboard } from './dashboard.js';
import { demo } from './demo.js';
import { addOAuthToken, discoverOAuthServices, oauthBaseUrl, oauthDestination } from './oauth.js';
import { renderFeed } from './rss.js';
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

const queries = (context: Context): Record<string, string | string[]> => {
  const output: Record<string, string | string[]> = {};
  for (const [key, values] of Object.entries(context.req.queries()))
    output[key] = values.length === 1 ? values[0] : values;
  return output;
};

const requestId = (context: Context): string | undefined =>
  context.req.query('id') || context.req.param('id');

const body = async (context: Context): Promise<Record<string, any>> => {
  if (!context.req.header('content-type')?.includes('application/json')) {
    const parsed = await context.req.parseBody({ all: true });
    return parsed as Record<string, any>;
  }
  return context.req.json<Record<string, any>>().catch(() => ({}));
};

const success = (context: Context, data?: unknown, raw = false): Response =>
  raw ? context.json(data) : context.json(data === undefined ? { errno: 0 } : { errno: 0, data });

const errorResponse = (context: Context, error: unknown, action = false): Response => {
  if (error instanceof WalineError) {
    if (error.status === 401 || error.status === 403)
      return context.json({ errno: error.status, errmsg: error.code }, error.status);
    return context.json(
      { errno: 1001, errmsg: error.messageKey ?? error.code, data: error.details },
      action ? 200 : (error.status as 400 | 500 | 501),
    );
  }
  console.error(error);
  return context.json({ errno: 500, errmsg: 'Internal Server Error' }, 500);
};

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
  }
  const app = new Hono<Environment>();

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
    if (
      secureDomains?.length &&
      !['/api/comment/rss', '/comment/rss', '/api/oauth', '/oauth'].includes(context.req.path)
    ) {
      let checked = '';
      try {
        checked = baseContext.referrer
          ? new URL(baseContext.referrer).hostname
          : baseContext.origin
            ? new URL(baseContext.origin).hostname
            : '';
      } catch {
        throw new WalineError('FORBIDDEN', 403);
      }
      if (
        ![
          ...secureDomains,
          'localhost',
          '127.0.0.1',
          ...oauthServices.map((item) => item.origin ?? ''),
        ].some((domain) => domain === checked)
      )
        throw new WalineError('FORBIDDEN', 403);
    }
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
    const core = createWalineCore(coreOptions);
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
    return { bindings, context: baseContext, core, models, services };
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

  const addRoutes = (prefix: string, deprecated: boolean): void => {
    const wrap = <T extends (context: Context<Environment>) => Promise<Response>>(handler: T): T =>
      (async (context: Context<Environment>) => {
        if (deprecated) {
          context.header('deprecation', 'true');
          (context as any).set?.('deprecated', true);
        }
        return handler(context);
      }) as T;
    app.get(
      `${prefix}/comment`,
      wrap(
        run(({ core, context }, request) => {
          context.state.deprecated = deprecated;
          const input = queries(request);
          if (input.type === 'recent') return core.comment.listRecent(input, context);
          if (input.type === 'count') return core.comment.count(input, context);
          if (input.type === 'list') return core.comment.listForAdmin(input, context);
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
    app.get(
      `${prefix}/article`,
      wrap(
        run(({ core, context }, request) => {
          context.state.deprecated = deprecated;
          return core.counter.get(queries(request), context);
        }, deprecated),
      ),
    );
    app.post(
      `${prefix}/article`,
      wrap(
        run(async ({ core, context }, request) => {
          context.state.deprecated = deprecated;
          return core.counter.update((await body(request)) as any, context);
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
        run(async ({ core, context }, request) =>
          core.user.register((await body(request)) as any, context),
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
    app.get(`${prefix}/token`, wrap(run(({ context }) => context.state.userInfo)));
    app.post(
      `${prefix}/token`,
      wrap(
        run(async ({ core, context }, request) => ({
          ...(await core.auth.login((await body(request)) as any, context)),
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
          const { bindings, models, services } = await runtime(request);
          const input = request.req.query();
          const xml = await renderFeed({
            models,
            markdown: services.markdown,
            path: input.path,
            email: input.email,
            userId: input.user_id,
            count: input.count,
            siteUrl: bindings.SITE_URL || bindings.SERVER_URL || serverUrl(request.req.raw),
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
