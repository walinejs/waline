import type { CaptchaAction, CaptchaConfig } from './captcha.js';
import type { PowService } from './pow.js';

export type Scalar = string | number | boolean | Date | null | undefined;
export type Operator = 'IN' | 'NOT IN' | '>' | '>=' | '<' | '<=' | '!=' | 'LIKE';
export type Condition<T = Scalar> = T | readonly [Operator, T | readonly T[]];

export type Where<T> = Partial<{ [K in keyof T]: Condition<T[K]> }> & {
  _complex?: Where<T> & { _logic?: 'and' | 'or' };
};

export interface SelectOptions<T> {
  desc?: keyof T & string;
  field?: readonly (keyof T & string)[];
  limit?: number;
  offset?: number;
  /**
   * Comment adapters support the virtual `popularity` order field: root likes plus the count and
   * likes of public replies with the same URL and root ID. Compute it before offset/limit; it is
   * not a persisted or returned field.
   */
  order?: readonly {
    field: keyof T & string;
    direction: 'asc' | 'desc';
    nulls?: 'first' | 'last';
  }[];
}

export interface CountOptions<T> {
  group?: readonly (keyof T & string)[];
}

export interface GroupedCount {
  count: number;
  [key: string]: unknown;
}

export interface AddOptions {
  access?: { read?: boolean; write?: boolean };
}

export interface WalineModel<T extends object> {
  select(where: Where<T>, options?: SelectOptions<T>): Promise<T[]>;
  count(where?: Where<T>, options?: CountOptions<T>): Promise<number | GroupedCount[]>;
  add(data: Partial<T>, options?: AddOptions): Promise<T>;
  update(data: Partial<T> | ((current: T) => Partial<T>), where: Where<T>): Promise<T[]>;
  delete(where: Where<T>): Promise<void>;
}

/** Opaque record key. Its value is independent of site_id and the discussion key. */
export type WalineId = string | number;

export interface BaseEntity<ID extends WalineId = WalineId> {
  id: ID;
  created_at?: Date | string;
  updated_at?: Date | string;
}

export interface WalineUser extends BaseEntity {
  email: string;
  display_name?: string;
  url?: string;
  avatar?: string;
  password?: string;
  type: string;
  label?: string;
  '2fa'?: string;
  [provider: string]: unknown;
}

export type WalineCommentAnchor =
  | {
      version: 1;
      quote: { exact: string; prefix: string; suffix: string; images?: number[] };
      /** Offsets in UTF-16 code units, with an exclusive end. */
      position: { start: number; end: number };
    }
  | { version: 1; image: { src: string; alt: string } }
  | {
      version: 2;
      image: {
        src: string;
        alt: string;
        width: number;
        height: number;
        /** Coordinates normalized to the full image, not the rendered element box. */
        rect: { x: number; y: number; width: number; height: number };
      };
    };

export interface WalineSite extends BaseEntity {
  site_id: string;
  name: string;
  url?: string;
}

export interface WalineThread {
  identifier?: string;
  /** Legacy discussion key. */
  path: string;
  url?: string;
  title?: string;
}

export interface WalineComment<Anchor = string | null, Thread = WalineThread> extends BaseEntity {
  site_id?: string;
  comment: string;
  /** Root comments store serialized JSON and expose a structured anchor in responses. */
  anchor?: Anchor;
  identifier: string;
  /** Computed for notifications and responses, never stored with the comment. */
  thread?: Thread;
  commentUrl?: string;
  mail?: string;
  nick?: string;
  link?: string;
  pid?: WalineId;
  rid?: WalineId;
  ua?: string;
  ip?: string;
  user_id?: WalineId;
  status?: string;
  sticky?: boolean | string | number;
  like?: number;
  inserted_at: Date | string;
  [key: string]: unknown;
}

export interface WalineCounter extends BaseEntity {
  site_id?: string;
  identifier: string;
  url?: string | null;
  title?: string | null;
  time?: number;
  reaction0?: number;
  reaction1?: number;
  reaction2?: number;
  reaction3?: number;
  reaction4?: number;
  reaction5?: number;
  reaction6?: number;
  reaction7?: number;
  reaction8?: number;
  [key: string]: unknown;
}

export interface OAuthServiceInfo {
  name: string;
  origin?: string;
}

export interface WalineContext {
  /** Site selected by the host, typically from the site_id query parameter. */
  site_id?: string;
  headers: Record<string, string | undefined>;
  state: {
    userInfo?: WalineUser;
    token?: string;
    oauthServices?: OAuthServiceInfo[];
  };
  ip?: string;
  origin?: string;
  referrer?: string;
  requestUrl?: string;
  serverUrl?: string;
  signal?: AbortSignal;
}

export interface WalineModels {
  /** Omit only for legacy, single-site storage. */
  Site?: WalineModel<WalineSite> & {
    /** Reject additional sites until the storage is ready for them. */
    requireMultiSite?(): Promise<void>;
    /** Rename or delete a site together with its comments and threads. */
    changeSite?(
      site_id: string,
      replacement?: Pick<WalineSite, 'site_id' | 'name' | 'url'> & { updated_at: Date },
    ): Promise<void>;
  };
  Comment: WalineModel<WalineComment> & {
    adjustLike?(id: WalineId, delta: number, site_id?: string): Promise<WalineComment | undefined>;
  };
  Counter: WalineModel<WalineCounter> & {
    registerThread?(input: {
      site_id?: string;
      path: string;
      url?: string;
      title?: string;
      overwrite: boolean;
      updated_at: Date | string;
    }): Promise<void>;
    change?(input: {
      site_id?: string;
      path: string;
      type: string;
      action: 'inc' | 'desc';
      updated_at: Date | string;
    }): Promise<number | undefined>;
  };
  Users: WalineModel<WalineUser> & {
    createAccount?(
      data: Partial<WalineUser>,
      replacePending?: boolean,
    ): Promise<WalineUser | undefined>;
  };
  get?(name: string): WalineModel<Record<string, unknown>>;
}

export interface WalineConfig {
  siteName?: string;

  serverUrl?: string;
  siteUrl?: string;
  secureDomains?: string | readonly (string | RegExp)[] | null;
  audit?: boolean;
  avatarProxy?: string;
  disableRegion?: boolean;
  disableUserAgent?: boolean;
  disallowIPList?: string[];
  forbiddenWords?: string[];
  forceLogin?: boolean;
  pageSize?: number;
  sortBy?: 'insertedAt_desc' | 'insertedAt_asc' | 'like_desc';
  ipQps?: number;
  levels?: number[] | false;
  likeIncMax?: number;
  normalUserType?: string;
  storage?: string;
}

export interface WalineServices {
  token?: {
    sign(subject: string): Promise<string> | string;
    verify(token: string): Promise<string> | string;
  };
  password?: {
    hash(value: string): Promise<string>;
    verify(value: string, hash: string): Promise<boolean>;
    upgrade?(value: string, hash: string): Promise<string | undefined>;
  };
  twoFactor?: {
    create(email?: string): Promise<{ secret: string; otpauth_url: string }>;
    verify(secret: string, code: string): Promise<boolean>;
  };
  pow?: PowService;
  captcha?: {
    publicConfig?: () => CaptchaConfig | false | null;
    verify(input: unknown, ctx: WalineContext, action?: CaptchaAction): Promise<boolean>;
  };
  spam?: { check(comment: Partial<WalineComment>, ctx: WalineContext): Promise<boolean> };
  markdown?: { render(value: string): Promise<string> | string };
  avatar?: { stringify(value: Partial<WalineComment> | WalineUser): Promise<string> | string };
  region?: { lookup(ip: string, depth: number): Promise<string> | string };
  userAgent?: {
    parse(value?: string): {
      browser?: { name?: string; version?: string };
      os?: { name?: string; version?: string };
    };
  };
  notification?: {
    send(
      comment: Partial<WalineComment<WalineCommentAnchor | string | null>>,
      parent?: Partial<WalineComment<WalineCommentAnchor | string | null>>,
      approved?: boolean,
      site?: WalineSite,
      thread?: WalineThread,
    ): Promise<void>;
    passwordReset?(user: WalineUser, url: string): Promise<void>;
    verification?(user: WalineUser, url: string): Promise<void>;
  };
  webhook?: { emit(type: string, data: unknown): Promise<void> };
  oauth?: { authorize(input: OAuthAuthorizeInput, ctx: WalineContext): Promise<OAuthProfile> };
  fetch?: typeof globalThis.fetch;
  clock?: { now(): Date };
  random?: { value(): number };
}

export interface OAuthAuthorizeInput {
  code: string;
  type: string;
  redirect?: string;
  state?: string;
}
export interface OAuthProfile {
  id: string;
  email: string;
  name?: string;
  url?: string;
  avatar?: string;
}

export type HookName =
  | 'preSave'
  | 'postSave'
  | 'preUpdate'
  | 'postUpdate'
  | 'preDelete'
  | 'postDelete';
export type WalineHook = (payload: unknown, extra?: unknown, ctx?: WalineContext) => unknown;
export type WalineHooks = Partial<Record<HookName, WalineHook | WalineHook[]>>;
export interface WalineLogger {
  debug(...args: unknown[]): void;
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export interface CreateWalineCoreOptions {
  models: WalineModels;
  config?: WalineConfig;
  services?: WalineServices;
  hooks?: WalineHooks;
  logger?: Partial<WalineLogger>;
}
