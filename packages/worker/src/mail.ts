import { resolveCommentUrl } from '@waline/core';
import type { WalineServices, WalineThread } from '@waline/core';

import { serverEndpoint } from './server-url.js';
import type { NotificationTemplateRenderer, WalineWorkerBindings } from './types.js';

type Notification = NonNullable<WalineServices['notification']>;

const SCX_KEY_REGEX = /^scx-(?<uid>[1-9][0-9]{0,19})-(?<secret>.+)$/u;
const SCTP_KEY_REGEX = /^sctp(?<uid>[0-9]+)t/u;

export const resolveServerChanUrl = (sendKey: string): string => {
  const key = sendKey.trim();

  if (!key) {
    throw new Error('ServerChan SendKey is required');
  }

  if (key.startsWith('scx-')) {
    const match = SCX_KEY_REGEX.exec(key);

    if (!match?.groups) {
      throw new Error('Invalid ServerChan Max SendKey format');
    }

    return `https://${match.groups.uid}.max.ft07.com/${encodeURIComponent(key)}.send`;
  }

  if (key.startsWith('sctp')) {
    const match = SCTP_KEY_REGEX.exec(key);

    if (!match?.groups) {
      throw new Error('Invalid ServerChan3 SendKey format');
    }

    return `https://${match.groups.uid}.push.ft07.com/send/${encodeURIComponent(key)}.send`;
  }

  return `https://sctapi.ftqq.com/${encodeURIComponent(key)}.send`;
};

const post = async (
  url: string,
  payload: object | URLSearchParams,
  accepted?: (response: Response) => Promise<boolean>,
): Promise<boolean> => {
  const form = payload instanceof URLSearchParams;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
      body: form ? payload : JSON.stringify(payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });

    return response.ok && (!accepted || (await accepted(response)));
  } catch {
    return false;
  }
};

const sendServerChan = async (sendKey: string, title: string, desp: string): Promise<boolean> => {
  const url = resolveServerChanUrl(sendKey);

  return post(url, { title: title.replaceAll(/[\r\n]/gu, ' '), desp }, async (response) => {
    const result = (await response.json()) as { code?: number } | null;

    return result?.code === 0;
  });
};

const larkAccepted = async (response: Response): Promise<boolean> => {
  const result = (await response.json()) as { code?: number; StatusCode?: number } | null;

  return (result?.code ?? result?.StatusCode) === 0;
};

const sendLark = async (
  url: string,
  secret: string | undefined,
  title: string,
  text: string,
): Promise<boolean> => {
  const payload = {
    msg_type: 'post',
    content: { post: { en_us: { title, content: [[{ tag: 'text', text }]] } } },
  };

  if (!secret) return post(url, payload, larkAccepted);

  const timestamp = String(Math.floor(Date.now() / 1000));
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`${timestamp}\n${secret}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new Uint8Array());
  const bytes = new Uint8Array(signature);
  const sign = btoa(String.fromCodePoint(...bytes));

  return post(url, { ...payload, timestamp, sign }, larkAccepted);
};

const sendQmsg = (
  bindings: WalineWorkerBindings,
  key: string,
  message: string,
): Promise<boolean> => {
  const host = (bindings.QMSG_HOST?.trim() ? bindings.QMSG_HOST : 'https://qmsg.zendee.cn').replace(
    /\/$/u,
    '',
  );
  const legacy = Boolean(bindings.QMSG_HOST?.trim()) || Boolean(bindings.QQ_ID);
  const endpoint = legacy ? 'send' : 'v3/send';
  const body = new URLSearchParams({ msg: message.slice(0, 1800) });
  if (bindings.QQ_ID) body.set('qq', bindings.QQ_ID);

  return post(`${host}/${endpoint}/${encodeURIComponent(key)}`, body, async (response) => {
    const result = (await response.json()) as { success?: boolean; code?: number } | null;

    return result?.success ?? (legacy && result?.code === 200);
  });
};

const sendWeCom = async (
  bindings: WalineWorkerBindings,
  config: string,
  { title, message, link }: { title: string; message: string; link: string },
): Promise<boolean> => {
  const [corpId, secret, touser, agentId, thumbMediaId] = config.split(',');
  if (!corpId || !secret || !touser || !agentId || !thumbMediaId) return false;

  const base = new URL('https://qyapi.weixin.qq.com');
  const proxy = bindings.QYWX_PROXY;
  if (proxy) {
    const url = new URL(proxy.includes('://') ? proxy : `http://${proxy}`);
    if (bindings.QYWX_PROXY_PORT) url.port = bindings.QYWX_PROXY_PORT;
    base.href = url.origin;
  }

  const tokenUrl = new URL('/cgi-bin/gettoken', base);
  tokenUrl.search = new URLSearchParams({ corpid: corpId, corpsecret: secret }).toString();
  const tokenResponse = await fetch(tokenUrl, {
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  });
  if (!tokenResponse.ok) return false;
  const token = (await tokenResponse.json()) as { errcode?: number; access_token?: string } | null;
  if (token?.errcode !== 0 || !token.access_token) return false;

  const sendUrl = new URL('/cgi-bin/message/send', base);
  sendUrl.searchParams.set('access_token', token.access_token);
  const content = message
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '<br/>');

  return post(
    sendUrl.href,
    {
      touser,
      agentid: agentId,
      msgtype: 'mpnews',
      mpnews: {
        articles: [
          {
            title,
            thumb_media_id: thumbMediaId,
            author: 'Waline Comment',
            content_source_url: link,
            content,
            digest: message,
          },
        ],
      },
    },
    async (response) => {
      const result = (await response.json()) as { errcode?: number } | null;

      return result?.errcode === 0;
    },
  );
};

const escapeHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const renderMailTemplate = (
  template: string,
  data: Record<string, object | undefined>,
  html: boolean,
): string =>
  template.replaceAll(
    /\{\{\s*(?<scope>self|parent|site|thread)\.(?<key>[a-zA-Z_][\w]*)\s*(?:\|\s*safe\s*)?\}\}/gu,
    (_match, scope: string, key: string) => {
      const fields = data[scope] as Record<string, unknown> | undefined;
      const value = fields && Object.hasOwn(fields, key) ? fields[key] : undefined;
      const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';

      return html
        ? text
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;')
        : text;
    },
  );

const commentContent = (comment: Parameters<Notification['send']>[0]): string =>
  typeof comment.rawComment === 'string' ? comment.rawComment : (comment.comment ?? '');

const isAuthorNotificationDisabled = (value?: string): boolean =>
  typeof value === 'string' && !['', '0', 'false'].includes(value.toLowerCase());

interface CommentNotification extends Record<string, object | undefined> {
  self: Parameters<Notification['send']>[0];
  parent: Parameters<Notification['send']>[1];
  thread: WalineThread;
  site: { site_id: string; name: string; url?: string; postUrl: string };
}

const createCommentNotification = (
  comment: CommentNotification['self'],
  parent: CommentNotification['parent'],
  bindings: WalineWorkerBindings,
  [site, metadata]: [Parameters<Notification['send']>[3]?, WalineThread?],
): { data: CommentNotification; body: string } => {
  const content = commentContent(comment);
  const { nick = 'Anonymous', id } = comment;
  const siteName = site?.name ?? bindings.SITE_NAME ?? 'Waline';
  const siteUrl = site?.url === '' ? bindings.SITE_URL : (site?.url ?? bindings.SITE_URL);
  const siteId = site?.site_id ?? comment.site_id ?? 'default';
  const thread = metadata ?? comment.thread ?? { path: comment.identifier ?? '' };
  const link =
    comment.commentUrl ?? (id === undefined ? undefined : resolveCommentUrl(thread, id, siteUrl));
  const page = thread.title ? ` on ${thread.title}` : '';
  const body = `Comment from ${nick}${page}:\n\n${content}${link ? `\n\n${link}` : ''}`;
  return {
    body,
    data: {
      self: { ...comment, comment: content },
      parent,
      thread,
      site: { site_id: siteId, name: siteName, url: siteUrl, postUrl: link ?? '' },
    },
  };
};

const notifyChannels = async (
  bindings: WalineWorkerBindings,
  data: CommentNotification,
  body: string,
  renderTemplate: NotificationTemplateRenderer,
): Promise<boolean[]> => {
  const { DISCORD_WEBHOOK: discord, TG_BOT_TOKEN: telegram, TG_CHAT_ID: chatId } = bindings;
  const { name: siteName, postUrl: link } = data.site;
  const channels: Promise<boolean>[] = [];
  const message = `[${siteName}] ${body}`;
  const render = (template: string | undefined, fallback: string, html = false): string =>
    template ? (renderTemplate(template, data, html) ?? fallback) : fallback;
  const title = render(bindings.MAIL_SUBJECT_ADMIN, `[${siteName}] New comment`);

  if (discord) {
    channels.push(
      post(discord, {
        content: render(bindings.DISCORD_TEMPLATE, message).slice(0, 2000),
        allowed_mentions: { parse: [] },
      }),
    );
  }
  if (telegram && chatId && /^\d+:[\w-]+$/u.test(telegram)) {
    channels.push(
      post(`https://api.telegram.org/bot${telegram}/sendMessage`, {
        chat_id: chatId,
        text: render(bindings.TG_TEMPLATE, message).slice(0, 4096),
      }),
    );
  }
  if (bindings.PUSH_PLUS_KEY) {
    const content = render(bindings.MAIL_TEMPLATE_ADMIN, escapeHtml(message), true);
    channels.push(
      post(
        'https://www.pushplus.plus/send',
        {
          token: bindings.PUSH_PLUS_KEY,
          title,
          content,
          topic: bindings.PUSH_PLUS_TOPIC,
          template: bindings.PUSH_PLUS_TEMPLATE,
          channel: bindings.PUSH_PLUS_CHANNEL,
          option: bindings.PUSH_PLUS_WEBHOOK,
          callbackUrl: bindings.PUSH_PLUS_CALLBACKURL,
        },
        async (response) => {
          const result = (await response.json()) as { code?: number } | null;

          return result?.code === 200;
        },
      ),
    );
  }

  if (bindings.LARK_WEBHOOK) {
    channels.push(
      sendLark(
        bindings.LARK_WEBHOOK,
        bindings.LARK_SECRET,
        title,
        render(bindings.LARK_TEMPLATE, message),
      ).catch(() => false),
    );
  }

  const scKey = bindings.SC_KEY?.trim();
  if (scKey) {
    channels.push(
      sendServerChan(scKey, title, render(bindings.SC_TEMPLATE, message)).catch(() => false),
    );
  }

  if (bindings.QMSG_KEY) {
    channels.push(sendQmsg(bindings, bindings.QMSG_KEY, render(bindings.QQ_TEMPLATE, message)));
  }

  if (bindings.QYWX_AM) {
    channels.push(
      sendWeCom(bindings, bindings.QYWX_AM, {
        title,
        message: render(bindings.WX_TEMPLATE, message),
        link,
      }).catch(() => false),
    );
  }

  return Promise.all(channels);
};

type SendMail = (to: string, subject: string, text: string, html?: string) => Promise<void>;

const resendSender =
  (apiKey: string | undefined, from: string | undefined): SendMail =>
  async (to, subject, text, html) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) throw new Error(`Email delivery failed with HTTP ${response.status}`);
  };

const hasPushChannel = (bindings: WalineWorkerBindings): boolean =>
  [
    bindings.DISCORD_WEBHOOK,
    bindings.TG_BOT_TOKEN && bindings.TG_CHAT_ID,
    bindings.PUSH_PLUS_KEY,
    bindings.LARK_WEBHOOK,
    bindings.SC_KEY?.trim(),
    bindings.QMSG_KEY,
    bindings.QYWX_AM,
  ].some(Boolean);

export const createMailService = (
  bindings: WalineWorkerBindings,
  customRenderer?: NotificationTemplateRenderer,
): Notification | undefined => {
  const renderTemplate: NotificationTemplateRenderer = (template, data, html) =>
    customRenderer?.(template, data, html) ?? renderMailTemplate(template, data, html);
  const { RESEND_API_KEY: apiKey, SENDER_EMAIL: sender, SENDER_NAME: senderName } = bindings;
  const hasMail = Boolean(apiKey && sender);
  if (!hasMail && !hasPushChannel(bindings)) return undefined;

  const siteName = bindings.SITE_NAME ?? 'Waline';
  const from = senderName ? `${senderName} <${sender}>` : sender;
  const send = resendSender(apiKey, from);

  return {
    verification: hasMail
      ? async (account): Promise<void> => {
          if (!bindings.SERVER_URL) {
            throw new Error('SERVER_URL is required for verification email');
          }

          const url = serverEndpoint(bindings.SERVER_URL, '/api/verification');
          const [, code] = account.type.split(':');
          url.searchParams.set('email', account.email);
          url.searchParams.set('token', code);
          await send(
            account.email,
            `[${siteName}] Confirm registration`,
            `Confirm your registration: ${url.href}`,
          );
        }
      : undefined,
    passwordReset: hasMail
      ? async (account, url): Promise<void> => {
          await send(
            account.email,
            `[${siteName}] Reset password`,
            `Open your profile to change your password: ${url}`,
          );
        }
      : undefined,
    async send(comment, parent, approved, ...context): Promise<void> {
      const deliveries: Promise<void>[] = [];
      const disabled = isAuthorNotificationDisabled(bindings.DISABLE_AUTHOR_NOTIFY);
      const email = comment.mail?.toLowerCase();
      const parentEmail = parent?.mail?.toLowerCase();
      const authorId = String(comment.user_id ?? '');
      const parentId = String(parent?.user_id ?? '');
      const selfReply = authorId && parentId ? authorId === parentId : email === parentEmail;
      const { data, body } = createCommentNotification(comment, parent, bindings, context);
      const deliver = (to: string, subject: string, template?: string): Promise<void> =>
        send(
          to,
          renderTemplate(subject, data, false) ?? subject,
          body,
          template ? renderTemplate(template, data, true) : undefined,
        );

      if (!disabled && !approved && comment.type !== 'administrator') {
        deliveries.push(
          notifyChannels(bindings, data, body, renderTemplate).then((results) =>
            !results.includes(true) && hasMail && bindings.AUTHOR_EMAIL
              ? deliver(
                  bindings.AUTHOR_EMAIL,
                  bindings.MAIL_SUBJECT_ADMIN ?? `[${data.site.name}] New comment`,
                  bindings.MAIL_TEMPLATE_ADMIN,
                )
              : undefined,
          ),
        );
      }

      if (
        hasMail &&
        parentEmail &&
        !/@mail\.[a-z0-9-]+$/iu.test(parentEmail) &&
        !selfReply &&
        parent?.type !== 'administrator' &&
        comment.status !== 'waiting'
      ) {
        deliveries.push(
          deliver(
            parentEmail,
            bindings.MAIL_SUBJECT ?? `[${data.site.name}] New reply`,
            bindings.MAIL_TEMPLATE,
          ),
        );
      }

      await Promise.allSettled(deliveries);
    },
  };
};
