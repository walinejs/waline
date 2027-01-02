export const demo = (): string =>
  `<!doctype html>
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
      });
    </script>
  </body>
</html>`;
