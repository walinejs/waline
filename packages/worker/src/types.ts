/* oxlint-disable typescript/method-signature-style */
import type {
  CreateWalineCoreOptions,
  WalineConfig,
  WalineContext,
  WalineHooks,
  WalineLogger,
  WalineModels,
  WalineServices,
} from '@waline/core';
import type { Context } from 'hono';

export interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
  meta?: { changes?: number; last_row_id?: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<unknown>;
}

export interface WalineWorkerBindings {
  DB?: D1Database;
  JWT_TOKEN?: string;
  SECURE_DOMAINS?: string;
  SITE_NAME?: string;
  SITE_URL?: string;
  SERVER_URL?: string;
  OAUTH_URL?: string;
  WALINE_ADMIN_MODULE_ASSET_URL?: string;
  POW_SECRET?: string;
  POW_MAX?: string;
  POW_TTL?: string;
  CAPTCHA_PROVIDER?: string;
  CAPTCHA_KEY?: string;
  CAPTCHA_SECRET?: string;
  CAPTCHA_MIN_SCORE?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_KEY?: string;
  RECAPTCHA_V3_SECRET?: string;
  RECAPTCHA_V3_KEY?: string;
  LOGIN?: string;
  COMMENT_AUDIT?: string;
  DISABLE_REGION?: string;
  REGION_LOOKUP_URL?: string;
  REGION_LOOKUP_TOKEN?: string;
  DISABLE_USERAGENT?: string;
  AVATAR_PROXY?: string;
  LEVELS?: string;
  FORBIDDEN_WORDS?: string;
  IPQPS?: string;
  LIKE_INC_MAX?: string;
  AKISMET_KEY?: string;
  WEBHOOK?: string;
  RESEND_API_KEY?: string;
  MAIL_SUBJECT?: string;
  MAIL_TEMPLATE?: string;
  MAIL_SUBJECT_ADMIN?: string;
  MAIL_TEMPLATE_ADMIN?: string;
  QQ_TEMPLATE?: string;
  TG_TEMPLATE?: string;
  WX_TEMPLATE?: string;
  SC_TEMPLATE?: string;
  DISCORD_TEMPLATE?: string;
  LARK_TEMPLATE?: string;
  DISCORD_WEBHOOK?: string;
  TG_BOT_TOKEN?: string;
  TG_CHAT_ID?: string;
  LARK_WEBHOOK?: string;
  LARK_SECRET?: string;
  SC_KEY?: string;
  QMSG_KEY?: string;
  QMSG_HOST?: string;
  QQ_ID?: string;
  QYWX_AM?: string;
  QYWX_PROXY?: string;
  QYWX_PROXY_PORT?: string;
  PUSH_PLUS_KEY?: string;
  PUSH_PLUS_TOPIC?: string;
  PUSH_PLUS_TEMPLATE?: string;
  PUSH_PLUS_CHANNEL?: string;
  PUSH_PLUS_WEBHOOK?: string;
  PUSH_PLUS_CALLBACKURL?: string;
  SENDER_EMAIL?: string;
  SENDER_NAME?: string;
  AUTHOR_EMAIL?: string;
  DISABLE_AUTHOR_NOTIFY?: string;
  MARKDOWN_EMOJI?: string;
  MARKDOWN_SUB?: string;
  MARKDOWN_SUP?: string;
  MARKDOWN_TEX?: string;
  MARKDOWN_HIGHLIGHT?: string;
  MARKDOWN_KATEX?: string;
  MARKDOWN_MATHJAX?: string;
  MARKDOWN_CONFIG?: string;
  [key: string]: unknown;
}

export interface WorkerResolverContext<Bindings extends object = WalineWorkerBindings> {
  bindings: Bindings;
  context: Context<{ Bindings: Bindings }>;
  request: Request;
}

export type Resolvable<T, Bindings extends object = WalineWorkerBindings> =
  | T
  | ((context: WorkerResolverContext<Bindings>) => T | Promise<T>);

export type NotificationTemplateRenderer = (
  template: string,
  data: Record<string, object | undefined>,
  html: boolean,
) => string | undefined;

export interface WalineWorkerOptions<Bindings extends object = WalineWorkerBindings> {
  models?: Resolvable<WalineModels, Bindings>;
  config?: Resolvable<WalineConfig, Bindings>;
  services?: Resolvable<WalineServices, Bindings>;
  hooks?: Resolvable<WalineHooks, Bindings>;
  logger?: Resolvable<Partial<WalineLogger>, Bindings>;
  core?: Resolvable<CreateWalineCoreOptions, Bindings>;
  tablePrefix?: string;
  storageType?: string;
  adminAssetUrl?: string;
  renderNotificationTemplate?: NotificationTemplateRenderer;
  oauthServices?: { name: string; origin?: string }[];
  onError?: (error: unknown, context: WalineContext) => void | Promise<void>;
}
