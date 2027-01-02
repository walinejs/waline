/* oxlint-disable vitest/expect-expect, vitest/max-expects, vitest/prefer-called-with, vitest/prefer-strict-equal, vitest/require-mock-type-parameters, vitest/require-to-throw-message */
import { describe, expect, it, vi } from 'vitest';

import { createWalineCore, resolveCommentUrl } from '../src/index.js';
import type {
  CreateWalineCoreOptions,
  GroupedCount,
  WalineComment,
  WalineCommentAnchor,
  WalineContext,
  WalineCounter,
  WalineModel,
  WalineUser,
  WalineSite,
  OAuthProfile,
  WalineHook,
  Where,
} from '../src/index.js';
import { currentUser, isAdmin, requireAdmin, requireUser } from '../src/utils/auth.js';
import { createAvatarFormatter } from '../src/utils/avatar.js';
import { createCommentFormatter } from '../src/utils/comment.js';
import {
  levelFor,
  positiveInt,
  requiredCapability,
  requiredString,
} from '../src/utils/validation.js';

type Row = Record<string, any> & { id: string | number };

const matches = (row: Row, where: Record<string, any>): boolean => {
  const entries = Object.entries(where).filter(([key]) => key !== '_complex');
  const direct = entries.every(([key, expected]) => {
    const actual = row[key];
    if (!Array.isArray(expected)) {
      return expected === undefined ? actual === undefined : actual === expected;
    }
    const [operator, operand] = expected;
    if (operator === 'IN') return operand.includes(actual);
    if (operator === 'NOT IN') return !operand.includes(actual);
    if (operator === '!=') return actual !== operand;
    if (operator === '>') return new Date(actual).getTime() > new Date(operand).getTime();
    if (operator === 'LIKE') return String(actual).includes(String(operand).replaceAll('%', ''));
    return true;
  });
  const complex = where._complex;
  if (!complex) return direct;
  const complexResult = matches(row, complex);
  return complex._logic === 'or'
    ? direct &&
        (complexResult ||
          Object.entries(complex).some(
            ([key, value]) => key !== '_logic' && matches(row, { [key]: value }),
          ))
    : direct && complexResult;
};

class MemoryModel<T extends Row> implements WalineModel<T> {
  rows: T[];
  select = vi.fn(async (where: Where<T>, options: any = {}): Promise<T[]> => {
    const result = this.rows.filter((row) => matches(row, where));
    if (options.desc) {
      result.sort((a, b) => String(b[options.desc]).localeCompare(String(a[options.desc])));
    }
    if (options.order) {
      result.sort((a, b) => {
        for (const order of options.order) {
          const delta =
            a[order.field] > b[order.field] ? 1 : a[order.field] < b[order.field] ? -1 : 0;
          if (delta) return order.direction === 'desc' ? -delta : delta;
        }
        return 0;
      });
    }
    const selected = result.slice(
      options.offset ?? 0,
      options.limit ? (options.offset ?? 0) + options.limit : undefined,
    );

    if (!options.field) return selected;

    const fields = ['id', ...options.field];

    return selected.map((row) =>
      Object.fromEntries(fields.map((field: string) => [field, row[field]])),
    ) as T[];
  });
  count = vi.fn(
    async (where: Where<T> = {}, options: any = {}): Promise<number | GroupedCount[]> => {
      const result = this.rows.filter((row) => matches(row, where));
      if (!options.group) return result.length;
      const groups = new Map<string, GroupedCount>();
      for (const row of result) {
        const key = options.group.map((field: string) => row[field] ?? '').join('|');
        const group = groups.get(key) ?? { count: 0 };
        group.count += 1;
        for (const field of options.group) group[field] = row[field];
        groups.set(key, group);
      }
      return [...groups.values()];
    },
  );
  add = vi.fn(async (data: Partial<T>): Promise<T> => {
    const row = { id: `new-${this.rows.length}`, ...data } as T;
    this.rows.push(row);
    return row;
  });
  update = vi.fn(
    async (data: Partial<T> | ((current: T) => Partial<T>), where: Where<T>): Promise<T[]> => {
      const rows = this.rows.filter((row) => matches(row, where));
      for (const row of rows) Object.assign(row, typeof data === 'function' ? data(row) : data);
      return rows;
    },
  );
  delete = vi.fn(async (where: Where<T>): Promise<void> => {
    this.rows = this.rows.filter((row) => !matches(row, where));
  });
  constructor(rows: T[] = []) {
    this.rows = rows;
  }
}

const guest: WalineUser = {
  id: 'u1',
  email: 'guest@example.com',
  display_name: 'Guest',
  type: 'guest',
  password: 'hash',
};
const administrator: WalineUser = {
  id: 'admin',
  email: 'admin@example.com',
  display_name: 'Admin',
  type: 'administrator',
  password: 'hash',
};

const context = (userInfo?: WalineUser): WalineContext => ({
  headers: {},
  state: {
    userInfo,
    oauthServices: [{ name: 'github' }, { name: 'gitlab' }, { name: 'twitter' }],
  },
  ip: '127.0.0.1',
  serverUrl: 'https://example.com',
});

const hookMock = (result?: unknown): WalineHook => vi.fn(() => result);

const setup = (partial: Partial<CreateWalineCoreOptions> = {}) => {
  const Comment = new MemoryModel<WalineComment & Row>();
  const Counter = new MemoryModel<WalineCounter & Row>();
  const Users = new MemoryModel<WalineUser & Row>();
  const extra = new MemoryModel<Row & { id: string }>();
  const services = {
    token: {
      sign: vi.fn(async (id: string) => `token:${id}`),
      verify: vi.fn(async (token: string) => {
        if (token === 'bad') throw new Error('bad');
        return token.replace('token:', '');
      }),
    },
    password: {
      hash: vi.fn(async (value: string) => `hash:${value}`),
      verify: vi.fn(
        async (value: string, hash: string) => hash === `hash:${value}` || hash === value,
      ),
    },
    twoFactor: {
      create: vi.fn(async () => ({ secret: 'secret', otpauth_url: 'otp' })),
      verify: vi.fn(async (_secret: string, code: string) => code === '123456'),
    },
    captcha: { verify: vi.fn(async () => true) },
    spam: { check: vi.fn(async () => false) },
    markdown: { render: vi.fn(async (value: string) => `<p>${value}</p>`) },
    avatar: { stringify: vi.fn(async () => 'https://avatar.test/a') },
    region: { lookup: vi.fn(async (_ip: string, depth: number) => `region-${depth}`) },
    userAgent: {
      parse: vi.fn(() => ({
        browser: { name: 'Chrome', version: '100.1.2' },
        os: { name: 'TestOS', version: '1' },
      })),
    },
    notification: {
      send: vi.fn(async () => undefined),
      passwordReset: vi.fn(async (_user: WalineUser, _url: string) => undefined),
      verification: vi.fn(async () => undefined),
    },
    webhook: { emit: vi.fn(async () => undefined) },
    oauth: {
      authorize: vi.fn<() => Promise<OAuthProfile>>(async () => ({
        id: 'social',
        email: 'oauth@example.com',
        name: 'OAuth',
        avatar: 'avatar',
      })),
    },
    clock: { now: vi.fn(() => new Date('2026-01-01T00:00:00Z')) },
    random: { value: vi.fn(() => 0.5) },
  };
  const options: CreateWalineCoreOptions = {
    models: { Comment, Counter, Users, get: () => extra },
    config: { levels: [0, 2], likeIncMax: 2, serverUrl: 'https://example.com' },
    services,
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...partial,
  };
  const core = createWalineCore(options);
  return { core, Comment, Counter, Users, extra, services, options };
};

describe('public comment settings', () => {
  it('uses host defaults only on opt-in initial pages and excludes private fields', async () => {
    const { core } = setup({
      config: { pageSize: 4, sortBy: 'like_desc', forceLogin: true },
      services: {
        captcha: {
          verify: async () => true,
          publicConfig: () => ({ provider: 'hcaptcha', sitekey: 'public', secret: 'private' }),
        },
      },
    });
    const input = { identifier: '/empty', include: 'config' } as const;
    const list = (overrides = {}) => core.comment.list({ ...input, ...overrides }, context());

    const first = await list();

    expect(first).toMatchObject({
      data: [],
      pageSize: 4,
      config: {
        login: 'force',
        pow: false,
        annotation: true,
        sortBy: 'like_desc',
        pageSize: 4,
        captcha: { provider: 'hcaptcha', sitekey: 'public' },
      },
    });
    expect(JSON.stringify(first)).not.toContain('private');
    await expect(list({ pageSize: 6, sortBy: 'insertedAt_asc' })).resolves.toMatchObject({
      config: { pageSize: 6, sortBy: 'insertedAt_asc' },
    });
    await expect(list({ include: undefined })).resolves.not.toHaveProperty('config');
    await expect(list({ page: 2 })).resolves.not.toHaveProperty('config');
    await expect(list({ ids: 'abc' })).resolves.not.toHaveProperty('config');
  });
});

describe('core utilities', () => {
  it('covers validation and authorization helpers', () => {
    expect(requiredString('ok', 'name')).toBe('ok');
    expect(() => requiredString('', 'name')).toThrow();
    expect(positiveInt(undefined, 3)).toBe(3);
    expect(positiveInt(2, 1, 3)).toBe(2);
    expect(() => positiveInt(0, 1)).toThrow();
    expect(requiredCapability('value', 'test')).toBe('value');
    expect(() => requiredCapability(undefined, 'test')).toThrow();
    expect(levelFor([0, 2, 10], 5)).toBe(1);
    expect(currentUser(context())).toBeUndefined();
    expect(currentUser({ headers: {}, state: { userInfo: {} as WalineUser } })).toBeUndefined();
    expect(
      currentUser({ headers: {}, state: { userInfo: null as unknown as WalineUser } }),
    ).toBeUndefined();
    expect(
      currentUser({ headers: {}, state: { userInfo: [] as unknown as WalineUser } }),
    ).toBeUndefined();
    expect(isAdmin(context(administrator))).toBe(true);
    expect(requireUser(context(guest))).toBe(guest);
    expect(() => requireUser(context())).toThrow();
    expect(requireAdmin(context(administrator))).toBe(administrator);
    expect(() => requireAdmin(context(guest))).toThrow();
  });

  it('covers formatter fallbacks', async () => {
    const env = setup();
    const userAgent = 'Mozilla/5.0 (Example OS) Example Browser/1.0';
    const source = {
      id: 'c',
      comment: 'x',
      identifier: '/',
      inserted_at: new Date(),
      ua: userAgent,
    };
    const runtime: any = {
      models: env.options.models,
      config: { avatarProxy: 'https://proxy.test' },
      services: env.services,
    };
    const avatar = createAvatarFormatter(runtime);

    await expect(avatar({ ...guest, avatar: 'https://proxy.test/a' })).resolves.toBe(
      'https://proxy.test/a',
    );
    await expect(avatar({ ...guest, avatar: undefined })).resolves.toContain('https://proxy.test');

    const noAvatar = createAvatarFormatter({ ...runtime, config: {}, services: {} });

    await expect(noAvatar(guest)).resolves.toBe('');

    const format = createCommentFormatter(runtime);

    await expect(format({ ...source, ip: '1' }, context(administrator))).resolves.toMatchObject({
      ip: '1',
      ua: userAgent,
      addr: 'region-3',
      orig: 'x',
    });

    const sparseAgent = createCommentFormatter({
      ...runtime,
      services: { userAgent: { parse: () => ({ browser: {}, os: {} }) } },
    });

    await expect(
      sparseAgent({ id: 'c', comment: 'x', identifier: '/', inserted_at: new Date() }, context()),
    ).resolves.toHaveProperty('browser', '');
  });

  it('covers default runtime services', async () => {
    const env = setup();
    const core = createWalineCore({ models: env.options.models });
    await core.comment.create({ comment: 'plain', url: '/' }, context(administrator));
    env.Comment.rows[0].id = 'plain';
    await core.comment.update({ id: 'plain', data: { like: true } }, context(administrator));
  });
});

describe('counter handler', () => {
  it('covers reads, creation, increments and decrements', async () => {
    const { core } = setup();

    await expect(core.thread.getCounters({}, context())).rejects.toMatchObject({
      status: 400,
      details: { field: 'identifier', rule: 'required' },
    });
    await expect(
      core.thread.getCounters({ path: ['/a'], type: ['time', 'like'] }, context()),
    ).resolves.toStrictEqual([{ time: 0, like: 0 }]);
    await expect(core.thread.changeCounter({ path: '/a' }, context())).resolves.toStrictEqual([
      { time: 1 },
    ]);
    await expect(
      core.thread.getCounters({ path: ['/a'], type: ['time'] }, context()),
    ).resolves.toStrictEqual([{ time: 1 }]);
    await expect(
      core.thread.changeCounter({ path: '/missing', action: 'desc' }, context()),
    ).resolves.toStrictEqual([{ time: 0 }]);

    await expect(
      core.thread.changeCounter({ path: '/created', action: 'inc' }, context()),
    ).resolves.toStrictEqual([{ time: 1 }]);
    await expect(
      core.thread.changeCounter({ path: '/a', action: 'inc' }, context()),
    ).resolves.toStrictEqual([{ time: 2 }]);
    await expect(
      core.thread.changeCounter({ path: '/a', action: 'desc' }, context()),
    ).resolves.toStrictEqual([{ time: 1 }]);

    const env = setup();
    env.Counter.rows.push({ id: 'zero', identifier: '/zero', time: 0 });

    await expect(
      env.core.thread.changeCounter({ path: '/zero', action: 'desc' }, context()),
    ).resolves.toStrictEqual([{ time: 0 }]);

    env.Counter.update.mockResolvedValueOnce([]);

    await expect(
      env.core.thread.changeCounter({ path: '/zero', action: 'inc' }, context()),
    ).resolves.toStrictEqual([{ time: 0 }]);

    env.Counter.rows.push({ id: 'unset', identifier: '/unset' });

    await expect(
      env.core.thread.changeCounter({ path: '/unset', action: 'inc' }, context()),
    ).resolves.toStrictEqual([{ time: 1 }]);
    await expect(
      core.thread.changeCounter({ path: '', action: 'inc' }, context()),
    ).rejects.toThrow();
    await expect(
      core.thread.changeCounter({ path: '/a', action: 'bad' as 'inc' }, context()),
    ).rejects.toThrow();
  });

  it('returns a keyed zero when an atomic decrement finds no record', async () => {
    const { core, options } = setup();
    options.models.Counter.change = async () => undefined;

    await expect(
      core.thread.changeCounter(
        { identifier: '/missing', type: 'reaction0', action: 'desc' },
        context(),
      ),
    ).resolves.toStrictEqual([{ reaction0: 0 }]);
  });
});

describe('discussion metadata', () => {
  const path = 'post:123';
  const thread = { url: 'https://blog.example.com/hello', title: 'Hello' };
  const input = { url: path, comment: 'Nice!', thread };

  it('prioritizes identifier and prevents moving an existing comment', async () => {
    const { core } = setup();
    const ctx = context(administrator);
    const saved = await core.comment.create({ ...input, identifier: 'post:new' }, ctx);

    expect(saved).toMatchObject({ identifier: 'post:new', url: 'post:new' });
    await expect(
      core.comment.update(
        {
          id: String(saved.id),
          data: { identifier: 'post:other', comment: 'Changed' },
        },
        ctx,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(core.comment.list({ identifier: '', path }, ctx)).rejects.toMatchObject({
      status: 400,
    });
  });

  it.each([
    'identifier',
    'page_url',
    'Page_Url',
    'title',
    'TITLE',
    'rowid',
    'oid',
    'created_at',
    'UPDATED_AT',
    'inserted_at',
  ])('reserves %s for storage without restricting custom numeric counters', async (type) => {
    const { core, Counter } = setup();
    const ctx = context();

    await expect(core.thread.changeCounter({ path, type }, ctx)).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      core.thread.getCounters({ path, type: ['time', type] }, ctx),
    ).rejects.toMatchObject({
      status: 400,
    });
    expect(Counter.select).not.toHaveBeenCalled();
    await expect(core.thread.changeCounter({ path, type: 'custom_1' }, ctx)).resolves.toStrictEqual(
      [{ custom_1: 1 }],
    );
  });

  it('requires an administrator for updates and checks optional model capabilities', async () => {
    const { core, Counter } = setup();
    const data = { path, ...thread };

    await expect(core.thread.update(data, context())).rejects.toMatchObject({ status: 401 });
    await expect(core.thread.update(data, context(guest))).rejects.toMatchObject({ status: 403 });
    await expect(core.thread.update(data, context(administrator))).rejects.toMatchObject({
      status: 501,
    });
    await expect(core.comment.create(input, context())).resolves.toMatchObject({ url: path });
    expect(Counter.rows).toHaveLength(0);
    await expect(core.thread.get({ path }, context())).resolves.toStrictEqual({
      identifier: path,
      path,
    });
  });

  it.each([
    'file:///page',
    'https://name@blog.example.com/',
    'https://blog.example.com.evil.test/',
    String.raw`https://blog.example.com\@evil.test/`,
    'https://localhost/',
    '//blog.example.com/',
    'https://blog.example.com/\n',
    `https://blog.example.com/${'x'.repeat(4096)}`,
  ])('ignores untrusted URLs on comments and rejects invalid updates (%#)', async (url) => {
    const { core, options } = setup({ config: { secureDomains: ['blog.example.com'] } });
    const register = vi.fn();
    options.models.Counter.registerThread = register;

    await expect(
      core.comment.create({ ...input, thread: { url } }, context()),
    ).resolves.toMatchObject({
      url: path,
    });
    await expect(core.thread.update({ path, url }, context(administrator))).rejects.toMatchObject({
      status: 400,
    });
    expect(register).not.toHaveBeenCalled();
  });

  it('uses configured domains, never an unverified Origin, and skips rejected or spam comments', async () => {
    const ctx = { ...context(), origin: thread.url, referrer: thread.url };
    const { core, options } = setup();
    const register = vi.fn();
    options.models.Counter.registerThread = register;
    await core.comment.create(input, ctx);
    const config = { secureDomains: ['/[/', String.raw`/^blog\.example\.com$/`] };
    const spam = setup({ config: { ...config, forbiddenWords: ['Nice'] } });
    spam.options.models.Counter.registerThread = register;
    await spam.core.comment.create(input, ctx);
    const rejected = setup({ config, hooks: { preSave: hookMock(true) } });
    rejected.options.models.Counter.registerThread = register;

    await expect(rejected.core.comment.create(input, ctx)).rejects.toMatchObject({
      code: 'HOOK_REJECTED',
    });
    expect(register).not.toHaveBeenCalled();

    const allowed = setup({ config });
    allowed.options.models.Counter.registerThread = register;
    await allowed.core.comment.create(input, ctx);

    expect(register).toHaveBeenCalledExactlyOnceWith({
      path,
      url: thread.url,
      title: thread.title,
      overwrite: false,
      updated_at: expect.any(Date),
    });
  });

  it('uses stored metadata for notifications and webhooks even when the caller supplies replacements', async () => {
    const { core, options, services, Counter, Comment } = setup({
      config: { siteUrl: thread.url },
    });
    const register = vi.fn();
    options.models.Counter.registerThread = register;
    Counter.rows.push({ id: 'a', identifier: path, url: thread.url, title: thread.title });
    const replacement = { url: 'https://blog.example.com/other', title: 'Other' };
    const saved = await core.comment.create(
      { ...input, thread: replacement },
      context(administrator),
    );
    const fields = {
      thread: { identifier: path, path, ...thread },
      commentUrl: `${thread.url}#${saved.id}`,
    };

    expect(register).toHaveBeenCalledWith(expect.objectContaining({ overwrite: false }));
    expect(saved).toMatchObject(fields);
    expect(Comment.rows[0]).not.toHaveProperty('thread');
    expect(services.notification.send).toHaveBeenCalledWith(
      expect.objectContaining(fields),
      undefined,
      undefined,
      expect.objectContaining({ site_id: 'default' }),
      fields.thread,
    );
    expect(services.webhook.emit).toHaveBeenCalledWith(
      'new_comment',
      expect.objectContaining({
        comment: expect.objectContaining(fields),
        thread: fields.thread,
      }),
    );
  });

  it('batches distinct identifiers for recent and admin lists and shares one thread per page', async () => {
    const { core, Comment, Counter } = setup();
    Counter.rows.push({ id: 'a', identifier: path, url: thread.url, title: thread.title });
    const row = { identifier: path, comment: 'One', inserted_at: new Date() };
    Comment.rows.push(
      { ...row, id: '1' },
      { ...row, id: '2', rid: '1', pid: '1' },
      { ...row, id: '3', identifier: 'opaque' },
    );
    const recent = await core.comment.listRecent({}, context());

    expect(Counter.select).toHaveBeenCalledExactlyOnceWith({
      identifier: ['IN', [path, 'opaque']],
    });
    expect(recent[1]).toMatchObject({ thread: { path, ...thread }, commentUrl: `${thread.url}#2` });
    expect(recent[2].thread).toStrictEqual({ identifier: 'opaque', path: 'opaque' });
    expect(recent[2]).not.toHaveProperty('commentUrl');

    Counter.select.mockClear();
    const admin = await core.comment.listForAdmin({}, context(administrator));

    expect(Counter.select).toHaveBeenCalledExactlyOnceWith({
      identifier: ['IN', [path, 'opaque']],
    });
    expect(admin.data[0]).toMatchObject({
      thread: { path, ...thread },
      commentUrl: `${thread.url}#1`,
    });

    const page = await core.comment.list({ path }, context());

    expect(page).toMatchObject({ thread: { path, ...thread } });
    expect(page.data[0]).not.toHaveProperty('thread');
  });

  it('resolves legitimate paths and preserves search strings and hash routes', () => {
    const site = 'https://example.com/base/';
    const url = 'https://blog.example.com/?key=x%20y#/articles/2?lang=en';

    expect(resolveCommentUrl({ path: '/page?q=one' }, 12, site)).toBe(`${site}page?q=one#12`);
    expect(resolveCommentUrl({ path, url }, 'a+b')).toBe(
      'https://blog.example.com/?key=x%20y&waline-comment=a%2Bb#/articles/2?lang=en',
    );
    expect(resolveCommentUrl({ path, url: thread.url }, 'a b', site)).toBe(`${thread.url}#a%20b`);
    expect(resolveCommentUrl({ path, url: `${thread.url}?waline-comment=1` }, 2)).toBe(
      `${thread.url}#2`,
    );
    expect(resolveCommentUrl({ path }, 1, site)).toBeUndefined();
    expect(resolveCommentUrl({ path: '/page' }, 1)).toBeUndefined();
    expect(resolveCommentUrl({ path: '//example.org' }, 1, site)).toBeUndefined();
    expect(resolveCommentUrl({ path: String.raw`/\example.org` }, 1, site)).toBeUndefined();
  });
});

describe('auth handler', () => {
  it('covers sessions, login and two-factor flows', async () => {
    const { core, Users, services } = setup();
    Users.rows.push({ ...guest, avatar: '' }, { ...administrator, '2fa': 'x'.repeat(32) });
    const account = Users.rows[0];

    await expect(core.auth.resolveSession({}, context())).resolves.toBeUndefined();
    await expect(core.auth.resolveSession({ token: 'bad' }, context())).resolves.toBeUndefined();
    await expect(
      core.auth.resolveSession({ token: 'token:none' }, context()),
    ).resolves.toBeUndefined();

    const session = await core.auth.resolveSession({ token: 'token:u1' }, context());

    expect(session).toMatchObject({ id: 'u1', token: 'token:u1' });
    expect(session).not.toHaveProperty('password');
    await expect(
      core.auth.resolveSession({ token: 'token:u1' }, { headers: {}, state: {} }),
    ).resolves.not.toHaveProperty('password');
    await expect(
      core.auth.login({ email: guest.email, password: 'hash' }, context()),
    ).resolves.toMatchObject({ token: 'token:u1' });
    await expect(core.auth.login({ email: 'none', password: 'x' }, context())).rejects.toThrow();

    account.type = 'banned';

    await expect(
      core.auth.login({ email: guest.email, password: 'hash' }, context()),
    ).rejects.toThrow();

    account.type = 'verify:1:2';

    await expect(
      core.auth.login({ email: guest.email, password: 'hash' }, context()),
    ).rejects.toThrow();

    account.type = 'guest';
    account.password = 'hash:pw';
    account['2fa'] = 'secret';

    await expect(
      core.auth.login({ email: guest.email, password: 'pw', code: 'bad' }, context()),
    ).rejects.toThrow();
    await expect(
      core.auth.login({ email: guest.email, password: 'pw', code: '123456' }, context()),
    ).resolves.toMatchObject({ id: 'u1' });
    await expect(
      core.auth.getTwoFactorStatus({ email: guest.email }, context()),
    ).resolves.toStrictEqual({ enable: true });
    await expect(core.auth.getTwoFactorStatus({}, context(account))).resolves.toStrictEqual({
      enable: true,
    });
    await expect(core.auth.getTwoFactorStatus({}, context())).rejects.toThrow();
    await expect(
      core.auth.createTwoFactorSecret(
        {},
        context({ ...administrator, id: 'u#1?', '2fa': 'x'.repeat(32) }),
      ),
    ).resolves.toMatchObject({
      secret: 'x'.repeat(32),
      otpauth_url: `otpauth://totp/waline_u%231%3F?secret=${'x'.repeat(32)}`,
    });
    await expect(core.auth.createTwoFactorSecret({}, context(guest))).resolves.toStrictEqual({
      secret: 'secret',
      otpauth_url: 'otp',
    });
    await expect(
      core.auth.enableTwoFactor({ secret: 's', code: 'bad' }, context(guest)),
    ).rejects.toThrow();

    await core.auth.enableTwoFactor({ secret: 's', code: '123456' }, context(guest));

    expect(account['2fa']).toBe('s');
    await expect(core.auth.requestPasswordReset({ email: 'none' }, context())).rejects.toThrow();

    await core.auth.requestPasswordReset({ email: guest.email }, context());
    await core.auth.requestPasswordReset({ email: guest.email }, { headers: {}, state: {} });

    expect(services.notification.passwordReset).toHaveBeenCalled();
  });
});

describe('verification, oauth and database handlers', () => {
  it('covers verification outcomes', async () => {
    const { core, Users } = setup();

    await expect(
      core.verification.verifyEmail({ email: 'none', token: '1' }, context()),
    ).rejects.toThrow();

    Users.rows.push({ ...guest, type: 'guest' });
    const account = Users.rows[0];

    await expect(
      core.verification.verifyEmail({ email: guest.email, token: '1' }, context()),
    ).rejects.toThrow();

    account.type = 'verify:1234:9999999999999';

    await expect(
      core.verification.verifyEmail({ email: guest.email, token: 'bad' }, context()),
    ).rejects.toThrow();

    await core.verification.verifyEmail({ email: guest.email, token: '1234' }, context());

    expect(account.type).toBe('guest');
  });

  it('covers oauth linking, login and account creation', async () => {
    const env = setup();
    env.services.oauth.authorize.mockResolvedValueOnce({} as any);

    await expect(
      env.core.oauth.authorize({ code: 'c', type: 'github' }, context()),
    ).rejects.toThrow();

    env.Users.rows.push({ ...guest, github: 'social' });

    await expect(
      env.core.oauth.authorize({ code: 'c', type: 'github' }, context()),
    ).resolves.toMatchObject({ token: 'token:u1' });

    env.services.oauth.authorize.mockResolvedValueOnce({
      id: 'new-social',
      email: 'x@example.com',
      avatar: 'new-avatar',
    });

    await expect(
      env.core.oauth.authorize({ code: 'c', type: 'github' }, context(guest)),
    ).resolves.toMatchObject({ user: { github: 'new-social' } });

    env.services.oauth.authorize.mockResolvedValueOnce({
      id: 'third-social',
      email: 'x@example.com',
      avatar: 'unused',
    });
    await env.core.oauth.authorize(
      { code: 'c', type: 'twitter' },
      context({ ...guest, avatar: 'existing' }),
    );
    env.services.oauth.authorize.mockResolvedValueOnce({ id: 'another', email: 'new@example.com' });

    await expect(
      env.core.oauth.authorize({ code: 'c', type: 'gitlab' }, context()),
    ).resolves.toHaveProperty('token');

    const noPasswordEnv = setup();
    const noPassword = createWalineCore({
      ...noPasswordEnv.options,
      services: { ...noPasswordEnv.options.services, password: undefined },
    });
    noPasswordEnv.services.oauth.authorize.mockResolvedValueOnce({
      id: 'np',
      email: 'np@example.com',
    });

    await expect(
      noPassword.oauth.authorize({ code: 'c', type: 'gitlab' }, context()),
    ).resolves.toHaveProperty('token');

    const withUsers = setup();
    withUsers.Users.rows.push({ ...administrator });
    withUsers.services.oauth.authorize.mockResolvedValueOnce({
      id: 'guest-social',
      email: 'guest-social@example.com',
    });
    const created = await withUsers.core.oauth.authorize({ code: 'c', type: 'gitlab' }, context());

    expect(created.user.type).toBe('guest');
  });

  it('preserves opaque IDs from legacy backups and never changes them on update', async () => {
    const { core } = setup();
    const admin = context(administrator);
    const id = '0007-x';
    const data = { url: '/post', comment: 'first', objectId: id };
    const result = await core.database.import({ table: 'Comment', data }, admin);

    expect(result).toMatchObject({ id });
    expect(result).not.toHaveProperty('objectId');

    const patch = { id: 'other', objectId: 'other', _id: 'other', comment: 'edited' };
    await core.database.update({ table: 'Comment', id, data: patch }, admin);

    const backup = await core.database.export({}, admin);

    expect(backup.data.Comment).toStrictEqual([{ id, identifier: '/post', comment: 'edited' }]);
    await expect(
      core.database.import({ table: 'Counter', data: { id: 53, objectId: '53', time: 4 } }, admin),
    ).resolves.toStrictEqual({ id: 53, time: 4 });
  });

  it('covers database operations and capability errors', async () => {
    const { core, extra, options } = setup();

    await expect(core.database.export({}, context())).rejects.toThrow();
    await expect(core.database.export({}, context(administrator))).resolves.toMatchObject({
      type: 'waline',
      version: 1,
    });

    await core.database.import(
      { table: 'Any', data: { id: 'drop', value: 1 } },
      context(administrator),
    );

    expect(extra.rows[0]).not.toHaveProperty('id', 'drop');

    await core.database.update(
      {
        table: 'Any',
        id: extra.rows[0].id,
        data: { id: 'drop', created_at: 1, updated_at: 2, value: 2 },
      },
      context(administrator),
    );

    expect(extra.rows[0].value).toBe(2);

    await core.database.clear({ table: 'Any' }, context(administrator));

    expect(extra.rows).toHaveLength(0);

    const noModel = createWalineCore({ ...options, models: { ...options.models, get: undefined } });

    await expect(
      noModel.database.clear({ table: 'Any' }, context(administrator)),
    ).rejects.toThrow();
  });
});

describe('user handler', () => {
  it('covers public and administrator lists', async () => {
    const { core, Comment, Users } = setup();
    Users.rows.push({ ...guest, avatar: 'https://avatar.test/custom' }, { ...administrator });
    Comment.rows.push(
      {
        id: 'c1',
        comment: 'one',
        identifier: '/',
        mail: guest.email,
        user_id: guest.id,
        status: 'approved',
        inserted_at: new Date(),
      },
      {
        id: 'c2',
        comment: 'two',
        identifier: '/',
        mail: guest.email,
        user_id: guest.id,
        status: 'approved',
        inserted_at: new Date(),
      },
      {
        id: 'c3',
        comment: 'anon',
        identifier: '/',
        mail: 'anon@example.com',
        nick: 'Anon',
        status: 'approved',
        inserted_at: new Date(),
      },
    );

    await expect(core.user.list({ pageSize: 10 }, context())).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ count: 2, level: 1 }),
        expect.objectContaining({ nick: 'Anon' }),
      ]),
    );

    const noComment = setup();
    noComment.Comment.count.mockResolvedValueOnce([{ count: 1, mail: 'missing@example.com' }]);

    await expect(noComment.core.user.list({}, context())).resolves.toStrictEqual([]);

    const noLevels = setup({ config: {} });
    noLevels.Comment.count.mockResolvedValueOnce([{ count: 1 }]);

    await expect(noLevels.core.user.list({}, context())).resolves.toStrictEqual([{ count: 1 }]);
    await expect(
      core.user.list({ page: 1, pageSize: 10 }, context(administrator)),
    ).resolves.toMatchObject({ page: 1, pageSize: 10, totalPages: 1 });
    await expect(
      core.user.get({ email: guest.email }, context(administrator)),
    ).resolves.toMatchObject({ id: 'u1' });
    await expect(core.user.get({ email: guest.email }, context(guest))).rejects.toThrow();
  });

  it.each([{ existing: [] }, { existing: [{ ...guest, type: 'verify:1:2' }] }])(
    'ignores protected registration fields (existing: %s)',
    async ({ existing }) => {
      const env = setup();
      env.Users.rows.push({ ...administrator }, ...existing);
      await env.core.user.register(
        {
          email: guest.email,
          password: 'pw',
          display_name: 'Allowed',
          url: 'https://example.com',
          avatar: 'https://example.com/avatar.png',
          github: 'social',
          google: 'target',
          custom_provider: 'target',
          id: 'injected',
          type: 'administrator',
          label: 'Administrator',
          '2fa': 'injected',
        },
        context(),
      );
      const saved = env.Users.rows.find((row) => row.email === guest.email)!;

      expect(saved).toMatchObject({
        display_name: 'Allowed',
        url: 'https://example.com',
        avatar: 'https://example.com/avatar.png',
      });
      expect(saved.id).not.toBe('injected');
      expect(saved.type).not.toBe('administrator');

      for (const key of ['github', 'google', 'custom_provider', '2fa']) {
        expect(saved[key]).toBeUndefined();
      }
      const result = await env.core.oauth.authorize({ code: 'c', type: 'github' }, context());

      expect(result.user.id).not.toBe(saved.id);
    },
  );

  it('checks a new email against the target account', async () => {
    const env = setup();
    env.Users.rows.push({ ...administrator }, { ...guest });

    await expect(
      env.core.user.update(
        { id: guest.id, data: { email: administrator.email } },
        context(administrator),
      ),
    ).rejects.toThrow();
  });

  it('does not allow profile updates to replace OAuth identities', async () => {
    const env = setup();
    env.Users.rows.push({ ...guest, github: 'original' });
    await env.core.user.update(
      { data: { display_name: 'Updated', github: 'social', google: 'target' } },
      context(guest),
    );

    expect(env.Users.rows[0]).toMatchObject({ display_name: 'Updated', github: 'original' });
    expect(env.Users.rows[0].google).toBeUndefined();

    await env.core.user.update({ data: { github: '' } }, context(guest));

    expect(env.Users.rows[0].github).toBe('');

    const result = await env.core.oauth.authorize({ code: 'c', type: 'github' }, context(guest));

    expect(result.user.github).toBe('social');
  });

  it('covers registration, profile updates and removal', async () => {
    const env = setup({ config: { normalUserType: 'verify:1234:9999999999999' } });
    env.Users.rows.push({ ...guest, type: 'guest', password: 'hash' });
    const account = env.Users.rows[0];

    await expect(
      env.core.user.register({ email: guest.email, password: 'pw' }, context()),
    ).rejects.toThrow();

    const result = await env.core.user.register(
      { email: 'new@example.com', password: 'pw' },
      context(),
    );

    expect(result).toStrictEqual({ verify: true });
    expect(env.services.notification.verification).toHaveBeenCalled();

    const fresh = setup();

    await expect(
      fresh.core.user.register({ email: 'first@example.com', password: 'pw' }, context()),
    ).resolves.toStrictEqual({ verify: false });
    expect(fresh.Users.rows[0].type).toBe('administrator');

    const updateVerify = setup({ config: { normalUserType: 'guest' } });
    updateVerify.Users.rows.push({ ...guest, type: 'verify:1:2' });
    await updateVerify.core.user.register({ email: guest.email, password: 'pw' }, context());
    const defaultGuest = setup({ config: {} });
    defaultGuest.Users.rows.push({ ...administrator });
    await defaultGuest.core.user.register(
      { email: 'default@example.com', password: 'pw' },
      context(),
    );

    expect(defaultGuest.Users.rows.at(-1)?.type).toBe('guest');

    await expect(
      env.core.user.update({ id: administrator.id, data: { display_name: 'No' } }, context(guest)),
    ).rejects.toThrow();

    env.Users.rows.push({ ...administrator });

    await expect(
      env.core.user.update({ data: { email: administrator.email } }, context(guest)),
    ).rejects.toThrow();
    await expect(env.core.user.update({ data: {} }, context(guest))).resolves.toBeUndefined();

    const noSocialContext = { ...context(account), state: { userInfo: account } };
    await env.core.user.update(
      { data: { display_name: 'No social', type: 1 as any } },
      noSocialContext,
    );
    await env.core.user.update(
      { data: { display_name: 'Updated', password: 'next', github: 'id', type: 'ignored' } },
      context(guest),
    );
    await env.core.user.update({ data: { email: 'unique@example.com' } }, context(account));

    expect(account.display_name).toBe('Updated');

    await env.core.user.update({ id: guest.id, data: { type: 'banned' } }, context(administrator));

    expect(account.type).toBe('banned');

    await expect(
      env.core.user.remove({ id: administrator.id }, context(administrator)),
    ).rejects.toThrow();
    await expect(env.core.user.remove({ id: 'none' }, context(administrator))).rejects.toThrow();

    const verifyUser = env.Users.rows.find((item) => item.email === 'new@example.com')!;
    await env.core.user.remove({ id: verifyUser.id }, context(administrator));
    await env.core.user.remove({ id: guest.id }, context(administrator));

    expect(account.type).toBe('banned');
  });
});

describe('comment anchors', () => {
  const text = {
    version: 1,
    quote: { exact: '字🦊', prefix: '前', suffix: '后' },
    position: { start: 1, end: 4 },
  } satisfies WalineCommentAnchor;
  const image = {
    version: 1,
    image: { src: '/images/fox.png', alt: 'Fox' },
  } satisfies WalineCommentAnchor;
  const region = {
    version: 2,
    image: {
      ...image.image,
      width: 1200,
      height: 600,
      rect: { x: 0.25, y: 0.125, width: 0.5, height: 0.25 },
    },
  } satisfies WalineCommentAnchor;
  const path = '/post';
  const input = { identifier: path, comment: 'A comment' };

  it('stores canonical JSON, returns structured anchors and preserves them through edits', async () => {
    const { core, Comment } = setup();
    const author = context(guest);
    const anchor = { ...text, extra: 'discard' };
    const created = await core.comment.create({ ...input, anchor }, author);
    const id = String(created.id);

    expect(created.anchor).toStrictEqual(text);
    expect(Comment.rows[0].anchor).toBe(JSON.stringify(text));
    expect(Comment.rows[0].comment).toBe(input.comment);
    await expect(core.comment.list({ path }, context())).resolves.toMatchObject({
      data: [{ id, anchor: text }],
    });
    await expect(
      core.comment.update({ id, data: { comment: 'Edit' } }, author),
    ).resolves.toMatchObject({ anchor: text });
    await expect(
      core.comment.update({ id, data: { like: true } }, context()),
    ).resolves.toMatchObject({ anchor: text });

    const rebind = { id, data: { anchor: image } };

    await expect(
      core.comment.update(
        { id, data: { anchor: { ...text, position: { start: 0, end: 0 } } } },
        author,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(core.comment.update(rebind, context())).rejects.toMatchObject({ status: 401 });
    await expect(
      core.comment.update(rebind, context({ ...guest, id: 'other' })),
    ).rejects.toMatchObject({ status: 403 });
    await expect(core.comment.update(rebind, author)).resolves.toMatchObject({ anchor: image });
    await expect(
      core.comment.update({ id, data: { anchor: text } }, context(administrator)),
    ).resolves.toMatchObject({ anchor: text });
  });

  it('rejects anchors on replies and distinguishes different selections with the same comment', async () => {
    const { core, Comment } = setup();
    const anonymous: WalineContext = { state: {}, headers: {} };
    await core.comment.create({ ...input, anchor: text }, anonymous);

    await expect(core.comment.create({ ...input, anchor: text }, anonymous)).rejects.toMatchObject({
      code: 'DUPLICATE_CONTENT',
    });

    await core.comment.create({ ...input, anchor: image }, anonymous);
    await core.comment.create(input, anonymous);

    expect(Comment.rows[2]).not.toHaveProperty('anchor');

    const reply = { ...input, comment: 'reply', pid: 'new-0', rid: 'new-0' };

    await expect(core.comment.create({ ...reply, anchor: text }, anonymous)).rejects.toMatchObject({
      status: 400,
    });

    const child = await core.comment.create(reply, anonymous);

    await expect(
      core.comment.update({ id: String(child.id), data: { anchor: text } }, context(administrator)),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('persists an image rectangle and returns it in the anchor index and comment list', async () => {
    const { core, Comment } = setup();
    const author = context(guest);
    const reader = context();

    const { id, anchor } = await core.comment.create({ ...input, anchor: region }, author);

    expect(anchor).toStrictEqual(region);
    expect(Comment.rows[0].anchor).toBe(JSON.stringify(region));

    await expect(core.comment.anchors({ path }, reader)).resolves.toMatchObject({
      anchors: [{ id, anchor: region, replyCount: 0 }],
    });
    await expect(core.comment.list({ path, ids: String(id) }, reader)).resolves.toMatchObject({
      data: [{ id, anchor: region }],
    });
  });

  it.each([
    null,
    JSON.stringify(text),
    { ...text, version: 2 },
    { ...image, version: 2 },
    { ...region, version: 3 },
    { ...region, image: { ...region.image, width: 0 } },
    { ...region, image: { ...region.image, height: 0.5 } },
    { ...region, image: { ...region.image, width: Infinity } },
    { ...region, image: { ...region.image, height: Number.MAX_SAFE_INTEGER + 1 } },
    ...[
      { x: 0.75 },
      { y: 0.875 },
      { x: -0.25 },
      { y: Number.NaN },
      { width: 0 },
      { height: -0.5 },
      { height: 1.5 },
      { width: Infinity },
      { x: '0.25' },
    ].map((rect) => {
      const media = { ...region.image, rect: { ...region.image.rect, ...rect } };

      return { version: region.version, image: media };
    }),
    { ...text, image: image.image },
    { ...text, quote: { ...text.quote, exact: '   ' } },
    { ...text, quote: { ...text.quote, prefix: 'x'.repeat(33) } },
    { ...text, quote: { ...text.quote, suffix: 'x'.repeat(33) } },
    {
      ...text,
      quote: { ...text.quote, exact: 'x'.repeat(1001) },
      position: { start: 0, end: 1001 },
    },
    { ...text, position: { start: 1, end: 3 } },
    { ...text, position: { start: -1, end: 2 } },
    { ...text, position: { start: 0.5, end: 3.5 } },
    { ...image, image: { src: '/image', alt: 'x'.repeat(201) } },
    ...[
      'data:text/plain,x',
      'ftp://example.com',
      'https://user:password@example.com/a',
      '//elsewhere',
      String.raw`/\other`,
      'https://',
      'a.png',
      `/${'x'.repeat(2048)}`,
    ].map((src) => ({ version: 1, image: { src, alt: '' } })),
  ])('rejects invalid anchor %#', async (invalid) => {
    const { core, Comment } = setup();
    const anchor = invalid as WalineCommentAnchor;

    await expect(core.comment.create({ ...input, anchor }, context())).rejects.toMatchObject({
      status: 400,
      details: { field: 'anchor' },
    });
    expect(Comment.rows).toHaveLength(0);
  });

  const withThreads = () => {
    const { core, Comment, services } = setup();
    const row = { ...input, inserted_at: new Date() };
    const anchored = { ...row, anchor: JSON.stringify(text) };
    const reply = { ...row, rid: 'a', pid: 'a' };
    Comment.rows.push(
      { ...row, id: '0' },
      { ...anchored, id: 'a' },
      { ...anchored, id: 'b', anchor: JSON.stringify(image) },
      { ...anchored, id: 'c', status: 'waiting', user_id: guest.id },
      { ...anchored, id: 'd', status: 'spam' },
      { ...anchored, id: 'e', identifier: '/elsewhere' },
      { ...reply, id: 'r1' },
      { ...reply, id: 'r2', status: 'waiting', user_id: guest.id },
      { ...reply, id: 'r3', status: 'spam' },
      { ...reply, id: 'r4', identifier: '/elsewhere' },
    );
    return { core, services };
  };

  it('paginates only annotated roots without rendering comment bodies', async () => {
    const { core, services } = withThreads();

    await expect(core.comment.anchors({ path, pageSize: 1 }, context())).resolves.toStrictEqual({
      anchors: [{ id: 'a', anchor: text, replyCount: 1 }],
      page: 1,
      totalPages: 2,
    });
    await expect(
      core.comment.anchors({ path, pageSize: 1, page: 2 }, context()),
    ).resolves.toStrictEqual({
      anchors: [{ id: 'b', anchor: image, replyCount: 0 }],
      page: 2,
      totalPages: 2,
    });
    expect(services.markdown.render).not.toHaveBeenCalled();
  });

  it('keeps reply counts accurate across batches on a full page with numeric IDs', async () => {
    const { core, Comment } = setup();
    const row = { ...input, inserted_at: new Date() };
    const anchor = JSON.stringify({ version: 1, image: { src: 'https://example.org/a', alt: '' } });
    for (let id = 1; id <= 100; id += 1) {
      Comment.rows.push({ ...row, id, anchor });
    }
    Comment.rows.push({ ...row, id: 101, rid: 100, pid: 100 });
    const { anchors } = await core.comment.anchors({ path }, context(guest));

    expect(anchors).toHaveLength(100);
    expect(anchors[99]).toMatchObject({ id: 100, replyCount: 1 });
    expect(Comment.count).toHaveBeenCalledTimes(3);
  });

  it.each([
    { user: undefined, expected: 1 },
    { user: guest, expected: 2 },
    { user: administrator, expected: 3 },
  ])(
    'applies the same visibility to the list, index and selected roots with $expected visible replies',
    async ({ user, expected }) => {
      const { core } = withThreads();
      const viewer = context(user);
      const { anchors } = await core.comment.anchors({ path }, viewer);
      const selected = await core.comment.list({ path, ids: 'a' }, viewer);
      const { data } = await core.comment.list({ path }, viewer);

      expect(anchors).toHaveLength(expected + 1);
      expect(anchors[0].replyCount).toBe(expected);
      expect(selected.count).toBe(expected + 1);
      expect(selected.data[0].children).toHaveLength(expected);
      expect(selected.data).toStrictEqual(data.filter(({ id }) => id === 'a'));
    },
  );

  it('preserves requested order, removes duplicates and skips replies and inaccessible roots', async () => {
    const { core } = withThreads();
    const result = await core.comment.list(
      {
        path,
        ids: 'b,a,0,absent,0,r1,d,e',
        page: 0,
        pageSize: 101,
        sortBy: 'invalid' as 'like_desc',
      },
      context(),
    );

    expect(result).toMatchObject({
      page: 1,
      pageSize: 7,
      totalPages: 1,
      count: 4,
      data: [
        { id: 'b', anchor: image, children: [] },
        { id: 'a', anchor: text, children: [{ id: 'r1' }] },
        { id: '0', children: [] },
      ],
    });
  });

  it('returns an empty page when no requested root is visible', async () => {
    const { core } = withThreads();

    await expect(
      core.comment.list({ path, ids: 'r1,c,d,e,absent' }, context()),
    ).resolves.toStrictEqual({
      page: 1,
      pageSize: 5,
      totalPages: 0,
      count: 0,
      data: [],
    });
  });

  it('matches CSV IDs against numeric storage IDs and custom string IDs', async () => {
    const { core, Comment } = setup();
    const row = { ...input, inserted_at: new Date() };
    const custom = 'c + 1&x=字#';
    Comment.select.mockResolvedValueOnce([
      { ...row, id: 101 },
      { ...row, id: custom },
      { ...row, id: 102 },
    ]);

    const { data } = await core.comment.list({ path, ids: `102,${custom},101` }, context());

    expect(data.map(({ id }) => id)).toStrictEqual([102, custom, 101]);
  });

  it.each([
    '',
    ' ',
    'a,b ',
    'a, b',
    'a,,b',
    'a,',
    ',b',
    null,
    1,
    { ids: 'a' },
    ['a', 'b'],
    Array.from({ length: 101 }, () => 'a').join(','),
  ])('rejects malformed ids before querying storage (%#)', async (ids) => {
    const { core, Comment } = setup();

    await expect(core.comment.list({ path, ids: ids as string }, context())).rejects.toMatchObject({
      status: 400,
      details: { field: 'ids' },
    });
    expect(Comment.select).not.toHaveBeenCalled();
  });

  it('skips corrupt imported anchors and validates query parameters', async () => {
    const { core, Comment } = setup();
    Comment.rows.push({ ...input, id: 'a', inserted_at: new Date(), anchor: '{' });
    const { anchors } = await core.comment.anchors({ path }, context());
    const {
      data: [thread],
    } = await core.comment.list({ path, ids: 'a' }, context());

    expect(anchors).toStrictEqual([]);
    expect(thread).not.toHaveProperty('anchor');
    expect(thread).not.toHaveProperty('rid');
    await expect(core.comment.anchors({ path: '' }, context())).rejects.toMatchObject({
      status: 400,
    });
    await expect(core.comment.anchors({ path, pageSize: 101 }, context())).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe('comment handler', () => {
  const seed = (env: ReturnType<typeof setup>) => {
    env.Users.rows.push({ ...guest }, { ...administrator });
    env.Comment.rows.push(
      {
        id: 'root',
        comment: 'root',
        identifier: '/post',
        mail: guest.email,
        nick: 'Guest',
        user_id: guest.id,
        status: 'approved',
        inserted_at: '2026-01-01',
        ua: 'ua',
        ip: '1.1.1.1',
        sticky: '1',
        like: 2,
      },
      {
        id: 'child',
        comment: 'child',
        identifier: '/post',
        mail: 'child@example.com',
        nick: 'Child',
        pid: 'root',
        rid: 'root',
        status: 'approved',
        inserted_at: '2026-01-02',
        ip: '2.2.2.2',
      },
      {
        id: 'waiting',
        comment: 'wait',
        identifier: '/post',
        mail: guest.email,
        user_id: guest.id,
        status: 'waiting',
        inserted_at: '2026-01-03',
      },
      {
        id: 'spam',
        comment: 'spam',
        identifier: '/post',
        status: 'spam',
        inserted_at: '2026-01-04',
      },
    );
  };

  it('covers lists, recent comments, counts and formatting', async () => {
    const env = setup({ config: { avatarProxy: 'https://proxy.test', levels: [0, 2] } });
    seed(env);

    await expect(env.core.comment.list({ path: '/post' }, context())).resolves.toMatchObject({
      count: 2,
      data: [
        {
          id: 'root',
          level: 0,
          children: [
            expect.objectContaining({
              id: 'child',
              level: 0,
              reply_user: expect.any(Object),
            }),
          ],
        },
      ],
    });

    const list = await env.core.comment.list(
      { identifier: '/post', sortBy: 'insertedAt_asc' },
      context(guest),
    );

    expect(list.data[0]).toHaveProperty('time', Date.parse('2026-01-01'));
    expect(list.data[0]).not.toHaveProperty('inserted_at');
    expect(env.Comment.rows[0].inserted_at).toBe('2026-01-01');
    await expect(
      env.core.comment.list({ path: '/post' }, context(administrator)),
    ).resolves.toHaveProperty('data');
    await expect(env.core.comment.list({ path: '/empty' }, context())).resolves.toMatchObject({
      data: [],
    });

    const orphan = setup();
    orphan.Comment.rows.push(
      { id: 'r', comment: 'r', identifier: '/o', inserted_at: new Date() },
      {
        id: 'o',
        comment: 'o',
        identifier: '/o',
        rid: 'r',
        pid: 'missing',
        inserted_at: new Date(),
      },
    );

    await expect(orphan.core.comment.list({ path: '/o' }, context())).resolves.toHaveProperty(
      'data',
    );

    const onlyId = setup();
    onlyId.Users.rows.push({ ...guest });
    onlyId.Comment.rows.push({
      id: 'id-only',
      comment: 'id',
      identifier: '/id',
      user_id: guest.id,
      status: 'approved',
      inserted_at: new Date(),
    });

    await expect(onlyId.core.comment.list({ path: '/id' }, context())).resolves.toHaveProperty(
      'data.0.level',
      0,
    );

    const onlyMail = setup();
    onlyMail.Comment.rows.push({
      id: 'mail-only',
      comment: 'mail',
      identifier: '/mail',
      mail: guest.email,
      status: 'approved',
      inserted_at: new Date(),
    });

    await expect(onlyMail.core.comment.list({ path: '/mail' }, context())).resolves.toHaveProperty(
      'data.0.level',
      0,
    );
    await expect(
      env.core.comment.list({ path: '/post', sortBy: 'bad' as 'like_desc' }, context()),
    ).rejects.toThrow();
    await expect(env.core.comment.listRecent({ count: 3 }, context())).resolves.toHaveLength(2);
    await expect(env.core.comment.listRecent({ count: 3 }, context(guest))).resolves.toHaveLength(
      3,
    );
    await expect(orphan.core.comment.listRecent({ count: 3 }, context())).resolves.toHaveLength(2);
    await expect(
      env.core.comment.listForAdmin(
        { owner: 'mine', status: 'approved', keyword: 'root' },
        context(administrator),
      ),
    ).resolves.toMatchObject({ spamCount: 1, waitingCount: 1 });
    await expect(
      env.core.comment.listForAdmin({ status: 'spam' }, context(administrator)),
    ).resolves.toHaveProperty('data');
    await expect(env.core.comment.listForAdmin({}, context(administrator))).resolves.toHaveProperty(
      'data',
    );
    await expect(env.core.comment.listForAdmin({}, context(guest))).rejects.toThrow();
    await expect(env.core.comment.count({}, context())).resolves.toBe(2);
    await expect(env.core.comment.count({ url: ['/post'] }, context())).resolves.toStrictEqual([2]);
    await expect(env.core.comment.count({ identifier: '/post' }, context())).resolves.toStrictEqual(
      [2],
    );
    await expect(
      env.core.comment.count({ url: ['/post', '/missing'] }, context()),
    ).resolves.toStrictEqual([2, 0]);
    await expect(env.core.comment.count({ url: '/post' }, context(guest))).resolves.toStrictEqual([
      3,
    ]);
  });

  const derivedUserAgent = { browser: 'Chrome100.1', os: 'TestOS 1' };

  it.each([
    { disableUserAgent: false, publicUserAgent: derivedUserAgent },
    { disableUserAgent: true, publicUserAgent: {} },
  ])(
    'filters comment UA fields by viewer role with disableUserAgent=$disableUserAgent',
    async ({ disableUserAgent, publicUserAgent }) => {
      const { Comment, core } = setup({ config: { disableUserAgent } });
      const ua = 'Mozilla/5.0 (Example OS) Example Browser/1.0';
      Comment.rows.push({
        id: 'c',
        comment: 'x',
        identifier: '/post',
        inserted_at: new Date(),
        ua,
        browser: 'Stored browser',
        os: 'Stored OS',
      });

      const input = { path: '/post' };
      const lists = await Promise.all([
        core.comment.list(input, context()),
        core.comment.list(input, context(guest)),
        core.comment.listForAdmin({}, context(administrator)),
      ]);
      const userAgentFields = lists.map(({ data: [comment] }) =>
        Object.fromEntries(
          Object.entries(comment).filter(([key]) => ['ua', 'browser', 'os'].includes(key)),
        ),
      );

      expect(userAgentFields).toStrictEqual([
        publicUserAgent,
        publicUserAgent,
        { ua, ...derivedUserAgent },
      ]);
    },
  );

  it('normalizes CSV count URLs without splitting array elements', async () => {
    const { core, Comment } = setup();
    const comment = { comment: 'test', inserted_at: new Date() };
    Comment.rows.push(
      { ...comment, id: 'approved', identifier: '/post', status: 'approved' },
      {
        ...comment,
        id: 'waiting',
        identifier: '/post',
        status: 'waiting',
        user_id: guest.id,
      },
      {
        ...comment,
        id: 'spam',
        identifier: '/post',
        status: 'spam',
        user_id: 'another-user',
      },
      { ...comment, id: 'comma', identifier: '/with,comma', status: 'approved' },
    );

    await expect(
      core.comment.count({ url: '/missing,/post,/post' }, context()),
    ).resolves.toStrictEqual([0, 1, 1]);
    await expect(
      core.comment.count({ url: '/missing,/post' }, context(guest)),
    ).resolves.toStrictEqual([0, 2]);
    await expect(
      core.comment.count({ url: ['/with,comma', '/missing'] }, context()),
    ).resolves.toStrictEqual([1, 0]);
    await expect(core.comment.count({ url: '/post' }, context())).resolves.toStrictEqual([1]);
    await expect(
      core.comment.count({ identifier: '/post,/missing' }, context()),
    ).resolves.toStrictEqual([1, 0]);
    await expect(core.comment.count({ url: '' }, context())).resolves.toBe(2);
    await expect(core.comment.count({ url: [] }, context())).resolves.toBe(2);
    await expect(core.comment.count({}, context())).resolves.toBe(2);
  });

  it.each([
    { rootId: 235, parentId: 236, name: 'numeric IDs' },
    { rootId: 'root', parentId: 'parent', name: 'string IDs' },
  ])('creates and lists replies using $name', async ({ rootId, parentId }) => {
    const { core, Comment } = setup();
    const post = { identifier: '/post', status: 'approved', inserted_at: new Date() };
    const legacyReply = `[@Root](#${rootId}): parent`;
    Comment.rows.push(
      { ...post, id: rootId, comment: 'root', nick: 'Root' },
      { ...post, id: parentId, pid: rootId, rid: rootId, comment: legacyReply, nick: 'Parent' },
    );

    await expect(
      core.comment.create(
        { comment: 'first reply', identifier: '/post', pid: rootId, rid: rootId },
        context(),
      ),
    ).resolves.toMatchObject({ pid: rootId, rid: rootId });
    expect(Comment.select).toHaveBeenCalledWith({ id: rootId, identifier: '/post' });

    await expect(
      core.comment.create(
        { comment: 'nested reply', identifier: '/post', pid: parentId, rid: rootId },
        context(administrator),
      ),
    ).resolves.toMatchObject({ pid: parentId, rid: rootId });
    expect(Comment.select).toHaveBeenCalledWith({ id: parentId, identifier: '/post' });

    const { data } = await core.comment.list({ path: '/post' }, context());

    expect(data).toMatchObject([{ id: rootId }]);
    expect(Comment.rows[1].comment).toBe(legacyReply);
    expect(data[0].children).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ comment: `<p>${legacyReply}</p>`, id: parentId }),
        expect.objectContaining({
          comment: '<p>nested reply</p>',
          pid: parentId,
          rid: rootId,
          reply_user: expect.objectContaining({ nick: 'Parent' }),
        }),
      ]),
    );
  });

  it('logs missing and invalid PoW separately without logging proof data', async () => {
    const { options, services, Comment } = setup();
    const logError = vi.fn();
    const pow = { issue: vi.fn(), consume: vi.fn().mockResolvedValue(false) };
    const core = createWalineCore({
      ...options,
      services: { ...services, pow },
      logger: { ...options.logger, error: logError },
    });
    const input = { url: '/', comment: 'Hello' };

    await expect(core.comment.create(input, context())).rejects.toThrow('FORBIDDEN');
    await expect(core.comment.create({ ...input, pow: null }, context())).rejects.toThrow(
      'FORBIDDEN',
    );
    await expect(core.comment.create({ ...input, pow: { answer: 1 } }, context())).rejects.toThrow(
      'FORBIDDEN',
    );
    expect(logError.mock.calls).toEqual([
      ['Missing PoW'],
      ['Invalid or expired PoW'],
      ['Invalid or expired PoW'],
    ]);
    expect(services.captcha.verify).not.toHaveBeenCalled();
    expect(Comment.rows).toHaveLength(0);
  });

  it('keeps CAPTCHA checks alongside PoW and skips both for signed-in users', async () => {
    const { options, services, Comment } = setup();
    const pow = { issue: vi.fn(), consume: vi.fn().mockResolvedValue(true) };
    const core = createWalineCore({ ...options, services: { ...services, pow } });
    const input = { url: '/', comment: 'Hello', pow: { answer: 1 } };
    services.captcha.verify.mockResolvedValueOnce(false);

    await expect(core.comment.create(input, context())).rejects.toThrow('FORBIDDEN');
    expect(Comment.rows).toHaveLength(0);

    await core.comment.create(input, context(guest));

    expect(pow.consume).toHaveBeenCalledExactlyOnceWith(input.pow);
    expect(services.captcha.verify).toHaveBeenCalledTimes(1);
    expect(Comment.rows[0]).not.toHaveProperty('pow');
    expect(options.logger?.error).not.toHaveBeenCalled();
  });

  it('covers comment creation filters and effects', async () => {
    const env = setup();
    env.Users.rows.push({ ...guest }, { ...administrator });

    await expect(env.core.comment.create({ comment: '', url: '/' }, context())).rejects.toThrow();

    const forced = setup({ config: { forceLogin: true } });

    await expect(
      forced.core.comment.create({ comment: 'x', url: '/' }, context()),
    ).rejects.toThrow();

    env.services.captcha.verify.mockResolvedValueOnce(false);

    await expect(env.core.comment.create({ comment: 'x', url: '/' }, context())).rejects.toThrow();

    const denied = setup({ config: { disallowIPList: ['127.0.0.1'] } });

    await expect(
      denied.core.comment.create({ comment: 'x', url: '/' }, context()),
    ).rejects.toThrow();

    env.Comment.rows.push({
      id: 'duplicate',
      comment: 'same',
      identifier: '/',
      inserted_at: new Date(),
      ip: 'other',
    });

    await expect(
      env.core.comment.create({ comment: 'same', url: '/' }, context()),
    ).rejects.toThrow();

    env.Comment.rows.length = 0;
    env.Comment.rows.push({
      id: 'recent',
      comment: 'other',
      identifier: '/',
      inserted_at: new Date('2026-01-01T00:00:00Z'),
      ip: '127.0.0.1',
    });

    await expect(
      env.core.comment.create({ comment: 'new', url: '/' }, context()),
    ).rejects.toThrow();

    env.Comment.rows.length = 0;

    env.services.spam.check.mockResolvedValueOnce(true);
    await env.core.comment.create({ comment: 'spam', url: '/' }, context());

    expect(env.Comment.rows[0].status).toBe('spam');
    expect(env.services.notification.send).not.toHaveBeenCalled();

    const words = setup({ config: { forbiddenWords: ['bad'] } });
    await words.core.comment.create({ comment: 'bad content', url: '/' }, context());

    expect(words.Comment.rows[0].status).toBe('spam');

    const approved = setup({ hooks: { preSave: [hookMock()], postSave: hookMock() } });
    approved.Comment.rows.push({
      id: 'parent',
      comment: 'parent',
      identifier: '/',
      inserted_at: new Date(),
    });
    const saved = await approved.core.comment.create(
      {
        comment: 'hello',
        identifier: '/',
        pid: 'parent',
        at: 'A',
        captcha: { turnstile: 'secret' },
        ignored: 'value',
      },
      context(administrator),
    );

    expect(approved.Comment.rows[1]).not.toHaveProperty('captcha');
    expect(approved.Comment.rows[1]).not.toHaveProperty('ignored');
    expect(approved.Comment.rows[1]).not.toHaveProperty('at');
    expect(approved.Comment.rows[1]).toMatchObject({
      comment: 'hello',
      pid: 'parent',
      rid: 'parent',
    });
    expect(saved.comment).toBe('<p>hello</p>');
    expect(saved.time).toBe(Date.parse('2026-01-01T00:00:00Z'));
    expect(saved).not.toHaveProperty('inserted_at');
    expect(approved.services.webhook.emit).toHaveBeenCalled();
    expect(approved.services.notification.send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'administrator' }),
      expect.objectContaining({ id: 'parent' }),
      undefined,
      expect.objectContaining({ site_id: 'default' }),
      expect.objectContaining({ path: expect.any(String) }),
    );

    const noIp = context();
    noIp.ip = undefined;

    await expect(
      approved.core.comment.create({ comment: 'no ip', url: '/', pid: 'missing' }, noIp),
    ).rejects.toMatchObject({ status: 400 });

    const audited = setup({ config: { audit: true } });
    await audited.core.comment.create({ comment: 'audit', url: '/' }, context());

    expect(audited.Comment.rows[0].status).toBe('waiting');

    const rejected = setup({ hooks: { preSave: hookMock('no') } });

    await expect(
      rejected.core.comment.create({ comment: 'hello', url: '/' }, context(administrator)),
    ).rejects.toThrow();
  });

  it('stores the submitted UA when public UA display is disabled', async () => {
    const { Comment, core } = setup({ config: { disableUserAgent: true } });
    const ua = 'Mozilla/5.0 (Example OS) Example Browser/1.0';
    const saved = await core.comment.create({ comment: 'test', url: '/', ua }, context());

    expect(Comment.rows[0]).toHaveProperty('ua', ua);
    expect(saved).not.toHaveProperty('ua');
    expect(saved).not.toHaveProperty('browser');
    expect(saved).not.toHaveProperty('os');
  });

  it('covers updates, likes and removals', async () => {
    const env = setup({
      hooks: {
        preUpdate: hookMock(),
        postUpdate: hookMock(),
        preDelete: hookMock(),
        postDelete: hookMock(),
      },
    });
    seed(env);

    await expect(
      env.core.comment.update({ id: 'none', data: { comment: 'x' } }, context(guest)),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      env.core.comment.update(
        { id: 'root', data: { comment: 'x' } },
        context({ ...guest, id: 'other' }),
      ),
    ).rejects.toThrow();
    await expect(
      env.core.comment.update({ id: 'root', data: { comment: 'x' } }, context()),
    ).rejects.toThrow();

    const rootComment = env.Comment.rows[0].comment;
    await env.core.comment.update({ id: 'root', data: { like: true } }, context());

    expect(env.Comment.rows[0].like).toBe(3);
    expect(env.Comment.rows[0].comment).toBe(rootComment);

    await env.core.comment.update({ id: 'root', data: { like: false } }, context(guest));

    expect(env.Comment.rows[0].like).toBe(2);

    const waiting = env.Comment.rows.find(({ id }) => id === 'waiting')!;
    waiting.pid = 'root';
    env.Comment.update.mockResolvedValueOnce([{ ...waiting, status: 'approved' }]);
    await env.core.comment.update(
      { id: 'waiting', data: { status: 'approved' } },
      context(administrator),
    );

    expect(env.services.notification.send).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'root' }),
      true,
      expect.objectContaining({ site_id: 'default' }),
      expect.objectContaining({ path: expect.any(String) }),
    );

    env.Comment.update.mockResolvedValueOnce([]);

    await expect(
      env.core.comment.update({ id: 'child', data: { comment: 'x' } }, context(administrator)),
    ).resolves.toBeUndefined();

    const noParent = setup();
    noParent.Comment.rows.push({
      id: 'w',
      comment: 'w',
      identifier: '/',
      status: 'waiting',
      pid: 'missing',
      inserted_at: new Date(),
    });
    noParent.Comment.update.mockResolvedValueOnce([
      { ...noParent.Comment.rows[0], status: 'approved' },
    ]);
    await noParent.core.comment.update(
      { id: 'w', data: { status: 'approved' } },
      context(administrator),
    );
    const rejectUpdate = setup({ hooks: { preUpdate: hookMock('no') } });
    rejectUpdate.Comment.rows.push({
      id: 'c',
      comment: 'x',
      identifier: '/',
      inserted_at: new Date(),
      user_id: guest.id,
    });

    await expect(
      rejectUpdate.core.comment.update({ id: 'c', data: { comment: 'y' } }, context(guest)),
    ).rejects.toThrow();

    await expect(
      env.core.comment.remove({ id: 'root' }, context({ ...guest, id: 'other' })),
    ).rejects.toThrow();

    await env.core.comment.remove({ id: 'root' }, context(guest));

    expect(env.Comment.rows.some(({ id }) => id === 'root')).toBe(false);

    const rejectDelete = setup({ hooks: { preDelete: hookMock('no') } });
    rejectDelete.Comment.rows.push({
      id: 'c',
      comment: 'x',
      identifier: '/',
      inserted_at: new Date(),
      user_id: guest.id,
    });

    await expect(rejectDelete.core.comment.remove({ id: 'c' }, context(guest))).rejects.toThrow();

    env.Comment.rows.push({
      id: 'admin-delete',
      comment: 'x',
      identifier: '/',
      inserted_at: new Date(),
    });
    await env.core.comment.remove({ id: 'admin-delete' }, context(administrator));
  });
});

describe('oauth input boundaries', () => {
  it.each(['_string', 'github?redirect=https://example.com', '../github', 'unknown'])(
    'rejects provider %s before authorization',
    async (type) => {
      const env = setup();

      await expect(env.core.oauth.authorize({ type, code: 'c' }, context())).rejects.toThrow(
        'OAUTH_FAILED',
      );
      expect(env.services.oauth.authorize).not.toHaveBeenCalled();
      expect(env.Users.select).not.toHaveBeenCalled();
    },
  );

  it.each([
    { id: ['IN', []] },
    { id: { $ne: null } },
    { id: true },
    { id: 'valid', email: ['exp', '1'] },
  ])('rejects malformed provider profiles', async (profile) => {
    const env = setup();
    env.services.oauth.authorize.mockResolvedValueOnce(profile as any);

    await expect(
      env.core.oauth.authorize({ type: 'github', code: 'c' }, context()),
    ).rejects.toThrow('OAUTH_FAILED');
    expect(env.Users.select).not.toHaveBeenCalled();
    expect(env.services.token.sign).not.toHaveBeenCalled();
  });
});

describe('untrusted query values', () => {
  it.each(['link', 'mail', 'nick', 'pid', 'rid', 'ua'])(
    'rejects array-valued %s before storage',
    async (field) => {
      const env = setup();

      await expect(
        env.core.comment.create(
          { comment: 'hello', url: '/post', [field]: ['exp', '1'] },
          context(),
        ),
      ).rejects.toThrow('VALIDATION_ERROR');
      expect(env.Comment.select).not.toHaveBeenCalled();
      expect(env.Comment.rows).toHaveLength(0);
    },
  );

  it('rejects query operators in edits and two-factor lookups', async () => {
    const env = setup();

    await expect(
      env.core.comment.update(
        { id: 'one', data: { comment: ['exp', '1'] as any } },
        context(guest),
      ),
    ).rejects.toThrow('VALIDATION_ERROR');
    await expect(
      env.core.auth.getTwoFactorStatus({ email: ['exp', '1'] as any }, context()),
    ).rejects.toThrow('VALIDATION_ERROR');
    await expect(
      env.core.comment.update({ id: 'one', data: { like: ['exp', '1'] as any } }, context(guest)),
    ).rejects.toThrow('VALIDATION_ERROR');
    expect(env.Comment.select).not.toHaveBeenCalled();
    expect(env.Users.select).not.toHaveBeenCalled();
  });
});

describe('hidden comment likes', () => {
  it.each(['waiting', 'spam'])(
    'prevents public access to %s comments through likes',
    async (status) => {
      const env = setup();
      env.Comment.rows.push({
        id: 'hidden',
        inserted_at: '2026-01-01',
        comment: 'secret',
        identifier: '/post',
        status,
        user_id: guest.id,
        like: 0,
      });

      await expect(
        env.core.comment.update({ id: 'hidden', data: { like: true } }, context()),
      ).rejects.toThrow('FORBIDDEN');
      await expect(
        env.core.comment.update(
          { id: 'hidden', data: { like: false } },
          context({ ...guest, id: 'other' }),
        ),
      ).rejects.toThrow('FORBIDDEN');
      expect(env.Comment.rows[0].like).toBe(0);
      await expect(
        env.core.comment.update({ id: 'hidden', data: { like: true } }, context(guest)),
      ).resolves.toBeDefined();
      await expect(
        env.core.comment.update({ id: 'hidden', data: { like: true } }, context(administrator)),
      ).resolves.toBeDefined();
    },
  );
});

describe('public comment like compatibility', () => {
  it.each(['approved', undefined, ''])('allows public likes with status %s', async (status) => {
    const env = setup();
    env.Comment.rows.push({
      id: 'public',
      comment: 'visible',
      identifier: '/post',
      inserted_at: '2026-01-01',
      status,
      like: 0,
    });

    await expect(
      env.core.comment.update({ id: 'public', data: { like: true } }, context()),
    ).resolves.toBeDefined();
    expect(env.Comment.rows[0].like).toBe(1);
  });
});

describe('registration account state', () => {
  it.each(['banned', 'administrator', 'guest'])(
    'does not overwrite an existing %s account',
    async (type) => {
      const env = setup();
      env.Users.rows.push({ ...guest, type, password: 'original' });

      await expect(
        env.core.user.register({ email: guest.email, password: 'replacement' }, context()),
      ).rejects.toThrow('USER_EXIST');
      expect(env.Users.rows[0]).toMatchObject({ type, password: 'original' });
    },
  );
});

describe('password reset origin', () => {
  it('uses the configured origin despite a forged request host', async () => {
    const env = setup();
    env.Users.rows.push({ ...guest });
    await env.core.auth.requestPasswordReset(
      { email: guest.email },
      {
        ...context(),
        serverUrl: 'https://attacker.example',
        headers: { host: 'attacker.example' },
      },
    );
    const url = new URL(env.services.notification.passwordReset.mock.calls[0][1]);

    expect(url.origin).toBe('https://example.com');
    expect(url.pathname).toBe('/ui/profile');
  });

  it.each([undefined, 'file:///tmp/reset', 'https://user@server.example'])(
    'fails closed without a valid canonical URL',
    async (serverUrl) => {
      const env = setup({ config: { serverUrl } });
      env.Users.rows.push({ ...guest });

      await expect(
        env.core.auth.requestPasswordReset({ email: guest.email }, context()),
      ).rejects.toThrow('SERVER_URL_REQUIRED');
      expect(env.services.notification.passwordReset).not.toHaveBeenCalled();
      expect(env.services.token.sign).not.toHaveBeenCalled();
    },
  );
});

describe('site isolation', () => {
  const blog = { site_id: 'blog', name: 'Blog', url: 'https://blog.example.org' };
  const admin = context(administrator);
  const reader: WalineContext = { headers: {}, state: {} };
  const other = { ...reader, site_id: 'blog' };
  const otherAdmin = { ...admin, site_id: 'blog' };
  const path = 'post:123';
  const input = { comment: 'Hello', url: path, mail: 'guest@example.org', nick: 'Guest' };

  const withSites = async () => {
    const { options, Comment, Counter, services } = setup();
    const Site = new MemoryModel<WalineSite & Row>();
    const core = createWalineCore({ ...options, models: { ...options.models, Site } });
    await core.site.create(blog, admin);

    return { core, Site, Comment, Counter, services };
  };

  it('keeps the last site when two deletion requests race on a non-SQL store', async () => {
    const { core, Site } = await withSites();
    const results = await Promise.allSettled([
      core.site.delete({ site_id: 'blog' }, admin),
      core.site.delete({ site_id: 'default' }, admin),
    ]);

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(Site.rows).toHaveLength(1);
  });

  it('moves only the selected site and restores associations after a failed rename', async () => {
    const { core, Site, Comment, Counter } = await withSites();
    await Comment.add({ site_id: 'blog', identifier: path, comment: 'Hi' });
    await Comment.add({ site_id: 'default', identifier: path, comment: 'Hello' });
    await Counter.add({ site_id: 'blog', identifier: path, time: 7 });
    Site.update.mockRejectedValueOnce(new Error('write failed'));

    await expect(core.site.update({ newSiteId: 'moved' }, otherAdmin)).rejects.toThrow(
      'write failed',
    );
    expect(Comment.rows).toMatchObject([{ site_id: 'blog' }, { site_id: 'default' }]);
    expect(Counter.rows).toMatchObject([{ site_id: 'blog', time: 7 }]);

    await core.site.update({ newSiteId: 'moved' }, otherAdmin);

    expect(Comment.rows).toMatchObject([{ site_id: 'moved' }, { site_id: 'default' }]);
    expect(Counter.rows).toMatchObject([{ site_id: 'moved', time: 7 }]);

    await core.site.delete({ site_id: 'moved' }, admin);

    expect(Comment.rows).toMatchObject([{ site_id: 'default' }]);
    expect(Counter.rows).toHaveLength(0);
  });

  it('keeps custom single-site storages working and rejects unsupported sites', async () => {
    const { core, Comment } = setup();
    await core.comment.create(input, reader);

    expect(Comment.rows[0]).not.toHaveProperty('site_id');
    await expect(core.comment.list({ path }, other)).rejects.toMatchObject({ status: 404 });
    await expect(core.site.create(blog, admin)).rejects.toMatchObject({ status: 501 });
  });

  it('rejects malformed IDs, conflicting bodies, duplicate registrations and non-admin access', async () => {
    const { core, Site } = await withSites();

    await Promise.all(
      ['', ' blog', 'a/b', 'A', 'a'.repeat(65)].map(async (site_id) =>
        expect(core.comment.count({ site_id }, reader)).rejects.toMatchObject({ status: 400 }),
      ),
    );

    await expect(core.site.create(blog, admin)).rejects.toMatchObject({ status: 409 });
    await expect(core.site.list({}, context(guest))).rejects.toMatchObject({ status: 403 });
    await expect(core.site.update({ site_id: 'new' }, otherAdmin)).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      core.comment.create({ ...input, site_id: 'default' }, other),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      core.thread.changeCounter({ path, site_id: 'default' }, other),
    ).rejects.toMatchObject({
      status: 400,
    });
    await expect(core.site.update({ url: 'ftp://example.org' }, otherAdmin)).rejects.toMatchObject({
      status: 400,
    });
    expect(Site.rows).toHaveLength(2);
  });

  it('separates annotation indexes, author levels, duplicate checks and moderation counts', async () => {
    const { core } = await withSites();
    const anchor = { version: 1, image: { src: '/sun.jpg', alt: '' } } as const;
    const [first, second] = await Promise.all([
      core.comment.create({ ...input, anchor }, reader),
      core.comment.create({ ...input, anchor }, other),
    ]);
    await core.comment.create({ ...input, comment: 'Again' }, other);

    await expect(core.comment.create({ ...input, anchor }, other)).rejects.toMatchObject({
      code: 'DUPLICATE_CONTENT',
    });
    await expect(core.comment.anchors({ path }, reader)).resolves.toMatchObject({
      anchors: [{ id: first.id }],
    });
    await expect(core.comment.anchors({ path }, otherAdmin)).resolves.toMatchObject({
      anchors: [{ id: second.id }],
    });
    await expect(core.user.list({}, reader)).resolves.toMatchObject([{ count: 1, level: 0 }]);
    await expect(core.user.list({}, other)).resolves.toMatchObject([{ count: 2, level: 1 }]);
    await expect(core.comment.list({ path }, other)).resolves.toMatchObject({
      data: [{ level: 1 }, { level: 1 }],
    });

    await core.comment.update({ id: String(second.id), data: { status: 'spam' } }, otherAdmin);

    await expect(core.comment.listForAdmin({}, admin)).resolves.toMatchObject({
      spamCount: 0,
      data: [{ site_id: 'default' }],
    });
    await expect(core.comment.count({}, other)).resolves.toBe(1);
  });

  it('refuses mismatched roots, foreign parents and ID-based edits even by an administrator', async () => {
    const { core } = await withSites();
    const { id: pid } = await core.comment.create(input, reader);
    const { id: rid } = await core.comment.create(input, other);
    const reply = { ...input, pid, comment: 'Reply' };

    await expect(core.comment.create({ ...reply, rid }, admin)).rejects.toMatchObject({
      status: 400,
    });
    await expect(core.comment.create({ ...reply, url: '/another' }, admin)).rejects.toMatchObject({
      status: 400,
    });
    await expect(core.comment.create(reply, otherAdmin)).rejects.toMatchObject({ status: 400 });
    await expect(
      core.comment.update({ id: String(pid), data: { status: 'spam' } }, otherAdmin),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      core.comment.update({ id: String(pid), data: { site_id: 'blog' } }, admin),
    ).rejects.toMatchObject({ status: 400 });
    await expect(core.comment.remove({ id: String(pid) }, otherAdmin)).rejects.toMatchObject({
      status: 404,
    });
    await expect(core.comment.create(reply, admin)).resolves.toMatchObject({ pid, rid: pid });
  });

  it('keeps metadata and count fields independent and uses site details for notifications', async () => {
    const { core, services, Counter } = await withSites();
    const thread = { url: 'https://blog.example.org/post', title: 'Blog title' };
    await core.thread.changeCounter({ path }, other);
    await core.comment.create({ ...input, thread }, other);
    await core.comment.create({ ...input, thread: { title: 'Replacement' } }, otherAdmin);
    await core.thread.update({ path, title: 'Default title' }, admin);

    expect(Counter.rows).toHaveLength(2);
    await expect(core.thread.get({ path }, other)).resolves.toStrictEqual({
      identifier: path,
      path,
      ...thread,
    });
    await expect(core.thread.get({ path }, reader)).resolves.toStrictEqual({
      identifier: path,
      path,
      title: 'Default title',
    });
    await expect(core.thread.getCounters({ path }, other)).resolves.toStrictEqual([{ time: 1 }]);
    await expect(core.comment.listRecent({ count: 1 }, other)).resolves.toMatchObject([{ thread }]);
    expect(services.notification.send).toHaveBeenCalledWith(
      expect.objectContaining({ site_id: 'blog' }),
      undefined,
      undefined,
      expect.objectContaining(blog),
      { identifier: path, path, ...thread },
    );

    await core.comment.create(
      { ...input, url: '/untrusted', thread: { url: 'https://other.example.org' } },
      other,
    );

    await expect(core.thread.get({ path: '/untrusted' }, other)).resolves.toStrictEqual({
      identifier: '/untrusted',
      path: '/untrusted',
    });

    await Promise.all(
      ['site_id', 'page_url', 'Title'].map(async (type) =>
        expect(core.thread.changeCounter({ path, type }, other)).rejects.toMatchObject({
          status: 400,
        }),
      ),
    );
  });

  it('round-trips site records and counters and scopes legacy imports and relationship repairs', async () => {
    const { core } = await withSites();
    await core.database.import({ table: 'Comment', data: input }, admin);
    await core.database.import({ table: 'Comment', data: input }, otherAdmin);
    await core.database.import(
      {
        table: 'Counter',
        data: { site_id: 'blog', url: path, time: 9, title: 'Blog', createdAt: '2020-01-01' },
      },
      admin,
    );
    const backup = await core.database.export({}, admin);

    expect(backup.data.Thread).toMatchObject([{ site_id: 'blog', created_at: '2020-01-01' }]);

    const target = setup();
    const Site = new MemoryModel<WalineSite & Row>();
    const restored = createWalineCore({
      ...target.options,
      models: { ...target.options.models, Site },
    });
    for (const table of backup.tables) {
      for (const data of backup.data[table as keyof typeof backup.data]) {
        // Restore sites before the rows that reference them.
        // oxlint-disable-next-line no-await-in-loop
        await restored.database.import({ table, data }, admin);
      }
    }

    await expect(restored.site.list({}, admin)).resolves.toMatchObject([
      { site_id: 'default' },
      blog,
    ]);
    await expect(restored.thread.getCounters({ path }, reader)).resolves.toStrictEqual([
      { time: 0 },
    ]);
    await expect(restored.thread.getCounters({ path }, other)).resolves.toStrictEqual([
      { time: 9 },
    ]);
    await expect(restored.thread.get({ path }, other)).resolves.toStrictEqual({
      identifier: path,
      path,
      title: 'Blog',
    });

    const update = { table: 'Comment', id: 'new-1', data: { pid: 'new-0', rid: 'new-0' } };

    await expect(restored.database.update(update, otherAdmin)).rejects.toMatchObject({
      status: 400,
    });
    await expect(restored.database.update(update, admin)).rejects.toMatchObject({ status: 404 });
    await expect(restored.database.clear({ table: 'Site' }, admin)).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      restored.database.import(
        { table: 'Comment', data: { ...input, site_id: 'default' } },
        otherAdmin,
      ),
    ).rejects.toMatchObject({ status: 400 });

    await restored.database.clear({ table: 'Comment' }, otherAdmin);

    await expect(restored.comment.count({}, reader)).resolves.toBe(1);
    await expect(restored.comment.count({}, other)).resolves.toBe(0);
  });
});
