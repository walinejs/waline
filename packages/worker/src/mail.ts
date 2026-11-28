import type { WalineServices } from '@waline/core';

import type { WalineWorkerBindings } from './types.js';

type Notification = NonNullable<WalineServices['notification']>;

export const createMailService = (bindings: WalineWorkerBindings): Notification | undefined => {
  const { RESEND_API_KEY: apiKey, SENDER_EMAIL: sender, SENDER_NAME: senderName } = bindings;
  if (!apiKey || !sender) return undefined;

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
    async verification(account): Promise<void> {
      if (!bindings.SERVER_URL) throw new Error('SERVER_URL is required for verification email');

      const url = new URL('/api/verification', bindings.SERVER_URL);
      const [, code] = account.type.split(':');
      url.searchParams.set('email', account.email);
      url.searchParams.set('token', code);
      await send(account.email, 'Confirm registration', `Confirm your registration: ${url.href}`);
    },
    async passwordReset(account, url): Promise<void> {
      await send(
        account.email,
        'Reset password',
        `Open your profile to change your password: ${url}`,
      );
    },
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

      if (!disabled && !approved && comment.type !== 'administrator' && bindings.AUTHOR_EMAIL) {
        deliveries.push(send(bindings.AUTHOR_EMAIL, 'New comment', body));
      }

      if (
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
