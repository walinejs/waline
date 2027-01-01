const { createReadStream, existsSync } = require('node:fs');
const path = require('node:path');
const { getCaptchaConfig } = require('@waline/core');
const inlineJson = require('../utils/inline-json.js');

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
    window.SECURE_DOMAINS = ${inlineJson(think.config('secureDomains'))};
    window.SITE_URL = ${inlineJson(process.env.SITE_URL)};
    window.SITE_NAME = ${inlineJson(process.env.SITE_NAME)};
    window.captcha = ${inlineJson(getCaptchaConfig(process.env))};
    window.recaptchaV3Key = ${inlineJson(process.env.RECAPTCHA_V3_KEY)};
    window.turnstileKey = ${inlineJson(process.env.TURNSTILE_KEY)};
    window.oauthServices = ${inlineJson(ctx.state.oauthServices || [])};
    window.serverURL = ${inlineJson(`${ctx.serverURL}/api/`)};
    </script>
    <script src="${asset || '//unpkg.com/@waline/admin'}"></script>
  </body>
</html>`;
  };
};
