const { createReadStream, existsSync } = require('node:fs');
const path = require('node:path');

// oxlint-disable-next-line func-names
module.exports = function () {
  return (ctx) => {
    let asset = process.env.WALINE_ADMIN_MODULE_ASSET_URL;
    if (!asset && think.env === 'development') {
      const bundle = path.resolve(__dirname, '../../../admin/dist/admin.js');
      if (existsSync(bundle)) {
        asset = '/ui/admin.js';
        if (ctx.path === asset) {
          ctx.type = 'application/javascript';
          ctx.body = createReadStream(bundle);
          return;
        }
      }
    }
    ctx.type = 'html';
    ctx.body = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>Waline Management System</title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
  </head>
  <body>
    <script>
    window.SECURE_DOMAINS = ${JSON.stringify(think.config('secureDomains') ?? null).replaceAll('<', String.raw`\u003c`)};
    window.SITE_URL = ${JSON.stringify(process.env.SITE_URL)};
    window.SITE_NAME = ${JSON.stringify(process.env.SITE_NAME)};
    window.recaptchaV3Key = ${JSON.stringify(process.env.RECAPTCHA_V3_KEY)};
    window.turnstileKey = ${JSON.stringify(process.env.TURNSTILE_KEY)};
    window.oauthServices = ${JSON.stringify(ctx.state.oauthServices || [])};
    window.serverURL = '${ctx.serverURL}/api/';
    </script>
    <script src="${asset || '//unpkg.com/@waline/admin'}"></script>
  </body>
</html>`;
  };
};
