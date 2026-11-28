export const demo = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Waline Worker</title>
    <link href="https://unpkg.com/@waline/client@v3/dist/waline.css" rel="stylesheet">
  </head>
  <body>
    <main>
      <h1>Waline Worker</h1>
      <p><a href="/ui/">Manage comments</a></p>
      <div id="waline"></div>
    </main>
    <script type="module">
      import { init } from 'https://unpkg.com/@waline/client@v3/dist/waline.js';

      init({ el: '#waline', path: '/', serverURL: location.origin });
    </script>
  </body>
</html>`;
