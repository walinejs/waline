# Upgrading the Node.js server

Starting with version 3, the Node.js package is `@waline/server`. Existing versions and [releases of `@waline/vercel`](https://github.com/walinejs/waline/releases/tag/%40waline%2Fvercel%401.45.0) remain available. Updating the old dependency will not install the new major version.

Back up your database and review the [other v3 changes](https://github.com/walinejs/waline/issues/4184) before upgrading. Use Node.js 26 and run these commands in your deployment project.

```sh
npm uninstall @waline/vercel
npm install @waline/server@3
```

Replace `require('@waline/vercel')` with `require('@waline/server')` and keep your existing handler options. For self-hosting, use `node node_modules/@waline/server/vanilla.js`. Update any package paths in scripts and bundler settings, then deploy the entry point, manifest and lockfile together.

The rename alone preserves your database, environment variables (including `JWT_TOKEN`) and `serverURL`. Docker users can keep the same image repository and use `lizheming/waline:3.0.0` or `lizheming/waline:3.0.0-alpine`. Worker deployments continue to use `@waline/worker`.
