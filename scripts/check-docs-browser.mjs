/* oxlint-disable import/no-nodejs-modules, import/no-dynamic-require */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const root = path.resolve(process.argv[2] || 'docs/src/.vuepress/dist');
const types = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
};
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const filename = path.resolve(
      root,
      `.${pathname}${pathname.endsWith('/') ? 'index.html' : ''}`,
    );
    assert.ok(filename.startsWith(root + path.sep));
    const body = await readFile(filename);

    res.setHeader('Content-Type', types[path.extname(filename)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');

let browser;
try {
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const routes = [
    ['/', 'Waline', 'zh-CN'],
    ['/en/', 'Waline', 'en-US'],
    ['/guide/get-started/', '快速上手', 'zh-CN'],
  ];

  await Promise.all(
    routes.map(async ([route, heading, locale]) => {
      // Match the site language so the locale suggestion dialog does not intercept navigation.
      const context = await browser.newContext({ locale });
      // Keep CI independent of analytics, search, and comment services.
      await context.route('**/*', (request) =>
        new URL(request.request().url()).origin === origin ? request.continue() : request.abort(),
      );
      const page = await context.newPage();
      const errors = [];

      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error' && message.text().includes('is called without provider')) {
          errors.push(message.text());
        }
      });

      const response = await page.goto(`${origin}${route}`);
      if (!response) throw new Error(`${route}: navigation did not return an HTTP response`);

      assert.equal(response.status(), 200, route);
      assert.match(
        await response.text(),
        /<h1[ >]/u,
        `${route}: heading missing from pre-rendered HTML`,
      );
      await page.waitForFunction(
        () => {
          const container = document.querySelector('#app');

          return (
            container &&
            Object.hasOwn(container, '__vue_app__') &&
            container.querySelector('h1')?.textContent
          );
        },
        null,
        { timeout: 10_000 },
      );
      assert.equal((await page.locator('#app h1').first().textContent()).trim(), heading, route);

      if (route === '/') {
        await page.locator('#app main a[href="/guide/get-started/"]').first().click();
        await page.waitForURL(`${origin}/guide/get-started/`);
        await page.getByRole('heading', { name: '快速上手', exact: true }).first().waitFor();
      }

      assert.deepEqual(errors, [], route);
      await context.close();
      console.log(`Verified docs page: ${route}`);
    }),
  );
} finally {
  try {
    await browser?.close();
  } finally {
    await server[Symbol.asyncDispose]();
  }
}
