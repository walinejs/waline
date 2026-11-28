import { createD1Models, createWalineWorker } from '@waline/worker';

import { createD1HttpDatabase } from '../d1-http.js';

export const config = { runtime: 'edge' };

const bindings = {
  JWT_TOKEN: process.env.JWT_TOKEN,
  SITE_NAME: process.env.SITE_NAME,
  SITE_URL: process.env.SITE_URL,
  SERVER_URL: process.env.SERVER_URL,
  OAUTH_URL: process.env.OAUTH_URL,
  SECURE_DOMAINS: process.env.SECURE_DOMAINS,
};

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
const token = process.env.CLOUDFLARE_D1_API_TOKEN;

const app =
  accountId && databaseId && token && bindings.JWT_TOKEN
    ? createWalineWorker({
        models: createD1Models(createD1HttpDatabase({ accountId, databaseId, token })),
      })
    : null;

export default function handler(request: Request): Response | Promise<Response> {
  if (!app) return new Response('Configure the D1 and JWT environment variables.', { status: 503 });

  const url = new URL(request.url);
  const path = url.searchParams.get('__waline_path');

  if (path !== null) {
    url.pathname = `/${path}`;
    url.searchParams.delete('__waline_path');
  }

  return app.fetch(new Request(url, request), bindings);
}
