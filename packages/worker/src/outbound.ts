import type { WalineServices } from '@waline/core';

import type { WalineWorkerBindings } from './types.js';

export const createOutboundServices = ({
  AKISMET_KEY: akismetKey,
  WEBHOOK: webhookUrl,
  SITE_URL: siteUrl,
}: WalineWorkerBindings): Pick<WalineServices, 'spam' | 'webhook'> => ({
  spam:
    akismetKey && !['false', '0'].includes(akismetKey.toLowerCase())
      ? {
          async check(comment, context): Promise<boolean> {
            const blog = siteUrl ?? context.serverUrl;
            if (!blog || !comment.ip) return false;

            const body = new URLSearchParams({
              api_key: akismetKey,
              blog,
              user_ip: comment.ip,
              user_agent: comment.ua ?? '',
              comment_type: 'comment',
              comment_author: comment.nick ?? '',
              comment_content: comment.comment ?? '',
            });

            try {
              const response = await fetch('https://rest.akismet.com/1.1/comment-check', {
                method: 'POST',
                body,
                redirect: 'manual',
                signal: AbortSignal.timeout(3000),
              });

              return response.ok && (await response.text()).trim() === 'true';
            } catch {
              return false;
            }
          },
        }
      : undefined,
  webhook: webhookUrl
    ? {
        async emit(type, data): Promise<void> {
          const response = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ type, data }),
            redirect: 'manual',
            signal: AbortSignal.timeout(5000),
          });

          if (!response.ok) throw new Error(`Webhook HTTP request failed with ${response.status}`);
        },
      }
    : undefined,
});
