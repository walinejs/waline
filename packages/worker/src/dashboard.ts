import { getCaptchaConfig } from '@waline/core';
import type { OAuthServiceInfo } from '@waline/core';

import { serverEndpoint } from './server-url.js';
import type { WalineWorkerBindings } from './types.js';

const inlineJson = (value: unknown): string =>
  JSON.stringify(value ?? null).replaceAll('<', String.raw`\u003c`);

export const dashboard = (
  bindings: WalineWorkerBindings,
  services: OAuthServiceInfo[],
  secureDomains?: string[],
  asset?: string,
): string => `<!doctype html>
<html><head><meta charset="utf-8"><title>Waline Management System</title><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><script>
window.WALINE_SERVER_PACKAGE = '@waline/worker';
window.SECURE_DOMAINS = ${inlineJson(secureDomains)};
window.SITE_URL = ${inlineJson(bindings.SITE_URL)};
window.SITE_NAME = ${inlineJson(bindings.SITE_NAME)};
window.captcha = ${inlineJson(getCaptchaConfig(bindings))};
window.recaptchaV3Key = ${inlineJson(bindings.RECAPTCHA_V3_KEY)};
window.turnstileKey = ${inlineJson(bindings.TURNSTILE_KEY)};
window.oauthServices = ${inlineJson(services)};
window.serverURL = ${inlineJson(bindings.SERVER_URL ? serverEndpoint(bindings.SERVER_URL, '/api/').href : null)}
  ?? new URL('/api/', location.href).href;
</script><script src="${asset ?? bindings.WALINE_ADMIN_MODULE_ASSET_URL ?? 'https://unpkg.com/@waline/admin'}"></script></body></html>`;
