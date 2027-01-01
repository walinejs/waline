import { getCaptchaConfig } from '@waline/core';

import type { WalineWorkerBindings } from './types.js';

export const demo = (bindings: WalineWorkerBindings): string => {
  const captcha = JSON.stringify({
    captcha: getCaptchaConfig(bindings),
    recaptchaV3Key: bindings.RECAPTCHA_V3_KEY,
    pow: Boolean(bindings.POW_SECRET?.trim()),
    turnstileKey: bindings.TURNSTILE_KEY,
  }).replaceAll('<', String.raw`\u003c`);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Waline Worker</title>
    <link href="https://unpkg.com/@waline/client@v4/dist/waline.css" rel="stylesheet">
  </head>
  <body>
    <main>
      <h1>Waline Worker</h1>
      <p><a href="/ui/">Manage comments</a></p>
      <div id="waline"></div>
    </main>
    <script type="module">
      import { init } from 'https://unpkg.com/@waline/client@v4/dist/waline.js';

      const params = new URLSearchParams(location.search);
      init({
        el: '#waline',
        site_id: params.get('site_id') ?? undefined,
        identifier: params.get('identifier') ?? undefined,
        path: params.get('identifier') || params.get('path') || '/',
        lang: params.get('lng') || undefined,
        serverURL: location.origin,
        ...${captcha},
      });
    </script>
  </body>
</html>`;
};
