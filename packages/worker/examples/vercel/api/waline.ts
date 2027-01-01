import { createD1Models, createWalineWorker } from '@waline/worker';

import { createD1HttpDatabase } from '../d1-http.js';

export const config = { runtime: 'edge' };

const bindings = {
  JWT_TOKEN: process.env.JWT_TOKEN,
  SITE_NAME: process.env.SITE_NAME,
  SITE_URL: process.env.SITE_URL,
  LOGIN: process.env.LOGIN,
  COMMENT_AUDIT: process.env.COMMENT_AUDIT,
  FORBIDDEN_WORDS: process.env.FORBIDDEN_WORDS,
  IPQPS: process.env.IPQPS,
  LEVELS: process.env.LEVELS,
  AVATAR_PROXY: process.env.AVATAR_PROXY,
  POW_SECRET: process.env.POW_SECRET,
  POW_MAX: process.env.POW_MAX,
  POW_TTL: process.env.POW_TTL,
  CAPTCHA_PROVIDER: process.env.CAPTCHA_PROVIDER,
  CAPTCHA_KEY: process.env.CAPTCHA_KEY,
  CAPTCHA_SECRET: process.env.CAPTCHA_SECRET,
  CAPTCHA_MIN_SCORE: process.env.CAPTCHA_MIN_SCORE,
  TURNSTILE_KEY: process.env.TURNSTILE_KEY,
  TURNSTILE_SECRET: process.env.TURNSTILE_SECRET,
  RECAPTCHA_V3_KEY: process.env.RECAPTCHA_V3_KEY,
  RECAPTCHA_V3_SECRET: process.env.RECAPTCHA_V3_SECRET,
  WALINE_ADMIN_MODULE_ASSET_URL: process.env.WALINE_ADMIN_MODULE_ASSET_URL,
  SERVER_URL: process.env.SERVER_URL,
  REGION_LOOKUP_URL: process.env.REGION_LOOKUP_URL,
  REGION_LOOKUP_TOKEN: process.env.REGION_LOOKUP_TOKEN,
  DISABLE_REGION: process.env.DISABLE_REGION,
  DISABLE_USERAGENT: process.env.DISABLE_USERAGENT,
  OAUTH_URL: process.env.OAUTH_URL,
  SECURE_DOMAINS: process.env.SECURE_DOMAINS,
  AKISMET_KEY: process.env.AKISMET_KEY,
  WEBHOOK: process.env.WEBHOOK,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  MAIL_SUBJECT: process.env.MAIL_SUBJECT,
  MAIL_TEMPLATE: process.env.MAIL_TEMPLATE,
  MAIL_SUBJECT_ADMIN: process.env.MAIL_SUBJECT_ADMIN,
  MAIL_TEMPLATE_ADMIN: process.env.MAIL_TEMPLATE_ADMIN,
  QQ_TEMPLATE: process.env.QQ_TEMPLATE,
  TG_TEMPLATE: process.env.TG_TEMPLATE,
  WX_TEMPLATE: process.env.WX_TEMPLATE,
  SC_TEMPLATE: process.env.SC_TEMPLATE,
  DISCORD_TEMPLATE: process.env.DISCORD_TEMPLATE,
  LARK_TEMPLATE: process.env.LARK_TEMPLATE,
  DISCORD_WEBHOOK: process.env.DISCORD_WEBHOOK,
  TG_BOT_TOKEN: process.env.TG_BOT_TOKEN,
  TG_CHAT_ID: process.env.TG_CHAT_ID,
  LARK_WEBHOOK: process.env.LARK_WEBHOOK,
  LARK_SECRET: process.env.LARK_SECRET,
  SC_KEY: process.env.SC_KEY,
  QMSG_KEY: process.env.QMSG_KEY,
  QMSG_HOST: process.env.QMSG_HOST,
  QQ_ID: process.env.QQ_ID,
  QYWX_AM: process.env.QYWX_AM,
  QYWX_PROXY: process.env.QYWX_PROXY,
  QYWX_PROXY_PORT: process.env.QYWX_PROXY_PORT,
  PUSH_PLUS_KEY: process.env.PUSH_PLUS_KEY,
  PUSH_PLUS_TOPIC: process.env.PUSH_PLUS_TOPIC,
  PUSH_PLUS_TEMPLATE: process.env.PUSH_PLUS_TEMPLATE,
  PUSH_PLUS_CHANNEL: process.env.PUSH_PLUS_CHANNEL,
  PUSH_PLUS_WEBHOOK: process.env.PUSH_PLUS_WEBHOOK,
  PUSH_PLUS_CALLBACKURL: process.env.PUSH_PLUS_CALLBACKURL,
  SENDER_EMAIL: process.env.SENDER_EMAIL,
  SENDER_NAME: process.env.SENDER_NAME,
  AUTHOR_EMAIL: process.env.AUTHOR_EMAIL,
  DISABLE_AUTHOR_NOTIFY: process.env.DISABLE_AUTHOR_NOTIFY,
  LIKE_INC_MAX: process.env.LIKE_INC_MAX,
  MARKDOWN_CONFIG: process.env.MARKDOWN_CONFIG,
  MARKDOWN_TEX: process.env.MARKDOWN_TEX,
  MARKDOWN_HIGHLIGHT: process.env.MARKDOWN_HIGHLIGHT,
  MARKDOWN_KATEX: process.env.MARKDOWN_KATEX,
  MARKDOWN_MATHJAX: process.env.MARKDOWN_MATHJAX,
  MARKDOWN_EMOJI: process.env.MARKDOWN_EMOJI,
  MARKDOWN_SUB: process.env.MARKDOWN_SUB,
  MARKDOWN_SUP: process.env.MARKDOWN_SUP,
};

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
const token = process.env.CLOUDFLARE_D1_API_TOKEN;

const app =
  accountId && databaseId && token && bindings.JWT_TOKEN
    ? createWalineWorker({
        storageType: 'd1',
        models: createD1Models(createD1HttpDatabase({ accountId, databaseId, token })),
      })
    : null;

export default function handler(request: Request): Response | Promise<Response> {
  if (!app) return new Response('Configure the D1 and JWT environment variables.', { status: 503 });

  if (
    bindings.MARKDOWN_TEX === 'mathjax' &&
    (globalThis as { WALINE_BUNDLE_MATHJAX?: boolean }).WALINE_BUNDLE_MATHJAX === false
  ) {
    return new Response(
      'This Edge artifact excludes MathJax. Select KaTeX or deploy the MathJax build.',
      { status: 503 },
    );
  }

  const url = new URL(request.url);
  const path = url.searchParams.get('__waline_path');

  if (path !== null) {
    url.pathname = `/${path}`;
    url.searchParams.delete('__waline_path');
  }

  // On Vercel the client address is supplied through X-Forwarded-For.
  const forwarded = new Request(url, request);
  forwarded.headers.delete('cf-connecting-ip');

  return app.fetch(forwarded, bindings);
}
