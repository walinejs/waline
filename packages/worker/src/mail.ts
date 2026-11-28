import type { WalineServices } from '@waline/core';

import type { WalineWorkerBindings } from './types.js';

type Notification = NonNullable<WalineServices['notification']>;

const post = async (
  url: string,
  payload: object,
  accepted?: (response: Response) => Promise<boolean>,
): Promise<boolean> => {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });

    return response.ok && (!accepted || (await accepted(response)));
  } catch {
    return false;
  }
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

const notifyChannels = (
  bindings: WalineWorkerBindings,
  comment: Parameters<Notification['send']>[0],
  body: string,
): Promise<boolean[]> => {
  const { DISCORD_WEBHOOK: discord, TG_BOT_TOKEN: telegram, TG_CHAT_ID: chatId } = bindings;
  const siteName = bindings.SITE_NAME ?? 'Waline';
  const channels: Promise<boolean>[] = [];
  const path = comment.url ?? '';
  const link =
    bindings.SITE_URL && path.startsWith('/') && !path.startsWith('//')
      ? `${bindings.SITE_URL.replace(/\/$/u, '')}${path}#${comment.objectId ?? ''}`
      : '';
  const message = `[${siteName}] ${body}${link ? `\n\n${link}` : ''}`;

  if (discord) {
    channels.push(
      post(discord, {
        content: message.slice(0, 2000),
        allowed_mentions: { parse: [] },
      }),
    );
  }
  if (telegram && chatId) {
    channels.push(
      post(
        `https://api.telegram.org/bot${encodeURIComponent(telegram).replace('%3A', ':')}/sendMessage`,
        {
          chat_id: chatId,
          text: message.slice(0, 4096),
        },
      ),
    );
  }
  if (bindings.PUSH_PLUS_KEY) {
    channels.push(
      post(
        'https://www.pushplus.plus/send',
        {
          token: bindings.PUSH_PLUS_KEY,
          title: `[${siteName}] New comment`,
          content: message.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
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
        `[${siteName}] New comment`,
        message,
      ).catch(() => false),
    );
  }

  if (bindings.SC_KEY) {
    channels.push(
      post(
        `https://sctapi.ftqq.com/${encodeURIComponent(bindings.SC_KEY)}.send`,
        { title: `[${siteName.replaceAll(/[\r\n]/gu, ' ')}] New comment`, desp: message },
        async (response) => {
          const result = (await response.json()) as { code?: number } | null;

          return result?.code === 0;
        },
      ),
    );
  }

  return Promise.all(channels);
};

export const createMailService = (bindings: WalineWorkerBindings): Notification | undefined => {
  const { RESEND_API_KEY: apiKey, SENDER_EMAIL: sender, SENDER_NAME: senderName } = bindings;
  const { DISCORD_WEBHOOK: discord, TG_BOT_TOKEN: telegram, TG_CHAT_ID: chatId } = bindings;
  const hasMail = Boolean(apiKey && sender);
  if (
    !hasMail &&
    !discord &&
    !(telegram && chatId) &&
    !bindings.PUSH_PLUS_KEY &&
    !bindings.LARK_WEBHOOK &&
    !bindings.SC_KEY
  ) {
    return undefined;
  }

  const siteName = bindings.SITE_NAME ?? 'Waline';
  const from = senderName ? `${senderName} <${sender}>` : sender;
  const send = async (to: string, subject: string, text: string): Promise<void> => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: `[${siteName}] ${subject}`, text }),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) throw new Error(`Email delivery failed with HTTP ${response.status}`);
  };

  return {
    verification: hasMail
      ? async (account): Promise<void> => {
          if (!bindings.SERVER_URL) {
            throw new Error('SERVER_URL is required for verification email');
          }

          const url = new URL('/api/verification', bindings.SERVER_URL);
          const [, code] = account.type.split(':');
          url.searchParams.set('email', account.email);
          url.searchParams.set('token', code);
          await send(
            account.email,
            'Confirm registration',
            `Confirm your registration: ${url.href}`,
          );
        }
      : undefined,
    passwordReset: hasMail
      ? async (account, url): Promise<void> => {
          await send(
            account.email,
            'Reset password',
            `Open your profile to change your password: ${url}`,
          );
        }
      : undefined,
    async send(comment, parent, approved): Promise<void> {
      const deliveries: Promise<void>[] = [];
      const disabled = Boolean(bindings.DISABLE_AUTHOR_NOTIFY);
      const email = comment.mail?.toLowerCase();
      const parentEmail = parent?.mail?.toLowerCase();
      const selfReply =
        comment.user_id && parent?.user_id
          ? comment.user_id === parent.user_id
          : email === parentEmail;
      const content =
        typeof comment.rawComment === 'string' ? comment.rawComment : (comment.comment ?? '');
      const body = `Comment from ${comment.nick ?? 'Anonymous'}:\n\n${content}`;

      if (!disabled && !approved && comment.type !== 'administrator') {
        deliveries.push(
          notifyChannels(bindings, comment, body).then((results) =>
            !results.includes(true) && hasMail && bindings.AUTHOR_EMAIL
              ? send(bindings.AUTHOR_EMAIL, 'New comment', body)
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
        deliveries.push(send(parentEmail, 'New reply', body));
      }

      await Promise.allSettled(deliveries);
    },
  };
};
