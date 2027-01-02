import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { chromium } from 'playwright-core';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const entries = {
  slim: fileURLToPath(import.meta.resolve('@waline/client')),
  component: fileURLToPath(import.meta.resolve('@waline/client/component')),
  full: fileURLToPath(import.meta.resolve('@waline/client/full')),
  umd: require.resolve('@waline/client/full'),
};

for (const path of [...Object.values(entries), require.resolve('@waline/client/style')]) {
  const bytes = await readFile(path);
  assert.doesNotMatch(
    bytes.toString(),
    /wl-formatting-bold|wl-discussion-action|Ouvrir la discussion/u,
  );
  console.log(path, bytes.length, gzipSync(bytes).length);
}

for (const name of ['formatting', 'panel']) {
  for (const extension of ['js', 'umd.js', 'css']) {
    const path = `dist/${name}.${extension}`;
    const bytes = await readFile(path);
    assert.doesNotMatch(bytes.toString(), /__VUE__|@vue\/runtime-core|from ["']vue/u);
    console.log(path, bytes.length, gzipSync(bytes).length);
  }
}

async function clientScript(mode) {
  if (mode === 'full' || mode === 'umd') {
    const { sources } = JSON.parse(await readFile(`${entries[mode]}.map`, 'utf8'));
    assert.equal(sources.filter((id) => id.includes('@vue/runtime-core/dist/')).length, 1);
    return readFile(entries[mode], 'utf8');
  }
  const [result] = await build({
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      lib: { entry: mode === 'component' ? 'component.mts' : entries.slim, formats: ['es'] },
      write: false,
    },
  });

  const chunk = result.output[0];
  const runtimes = Object.keys(chunk.modules).filter((id) =>
    id.includes('@vue/runtime-core/dist/'),
  );
  assert.equal(runtimes.length, 1, `${mode} must use one Vue runtime`);
  return chunk.code;
}

async function mount(page, mode, writes) {
  const script = await clientScript(mode);
  const viewer = { id: 42, display_name: 'Test', email: 'test@example.org' };
  await page.route('https://waline.test/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<div id="waline" style="--waline-theme-color: #abc"></div><aside></aside>',
      });
    }
    if (path === '/client.js') {
      return route.fulfill({ contentType: 'text/javascript', body: script });
    }
    if (path === '/formatting.js' || path === '/panel.js') {
      return route.fulfill({ path: `dist${path}` });
    }
    let data;
    if (path === '/api/token') {
      data = viewer;
    } else if (request.method() === 'GET') {
      data = { count: 0, page: 1, totalPages: 0, data: [] };
    } else {
      const body = request.postDataJSON() ?? {};
      writes.push([request.method(), path, body.comment ?? body.like, body.pid, body.rid]);
      data = {
        ...body,
        id: body.pid ? 2 : 1,
        user_id: viewer.id,
        orig: body.comment,
        time: new Date(),
        children: [],
      };
    }
    return route.fulfill({ json: { errno: 0, errmsg: '', data } });
  });

  await page.goto('https://waline.test/?token=fixture');
  for (const path of [
    require.resolve('@waline/client/style'),
    'dist/formatting.css',
    'dist/panel.css',
  ]) {
    await page.addStyleTag({ path });
  }
  if (mode === 'umd') {
    for (const path of [entries.umd, 'dist/formatting.umd.js', 'dist/panel.umd.js']) {
      await page.addScriptTag({ path });
    }
  }

  await page.evaluate(async (umd) => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text) {
          window.copied = text;
        },
      },
    });
    const client = umd ? window.Waline : await import('/client.js');
    const { formatting } = umd ? window.WalineFormatting : await import('/formatting.js');
    const { panel } = umd ? window.WalinePanel : await import('/panel.js');
    window.host = client.init({
      el: '#waline',
      serverURL: location.origin,
      lang: 'en',
      emoji: false,
      plugins: [
        formatting(),
        panel(),
        {
          name: 'external',
          apiVersion: 1,
          setup({ editor }) {
            window.editor = editor;
          },
        },
      ],
    });
  }, mode === 'umd');

  assert.equal(await page.evaluate(() => typeof window.Vue), 'undefined');
  await page.locator('.wl-login-info').waitFor();
  await page.locator('.wl-empty').waitFor();
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true });

async function checkDiscussion(page) {
  await page.locator('textarea').fill('Main draft');
  await button(page, 'Open discussion').click();
  const dialog = page.getByRole('dialog');
  const editor = dialog.locator('textarea');
  await editor.fill('hello');
  await editor.selectText();
  await button(dialog, 'Bold').click();
  assert.equal(await editor.inputValue(), '**hello**');
  await dialog.getByText('1 Words', { exact: true }).waitFor();
  await button(dialog, 'Preview').click();
  await dialog.locator('strong', { hasText: 'hello' }).waitFor();
  await button(dialog, 'Submit').click();
  await button(dialog, 'Copy link').click();
  await button(dialog, 'Copied').waitFor();
  assert.equal(await page.evaluate(() => window.copied), 'https://waline.test/?waline-comment=1');
  await button(dialog, 'Like').click();
  await button(dialog, 'Cancel like').waitFor();

  await editor.fill('Panel draft');
  await button(dialog, 'Reply').click();
  await editor.fill('reply');
  await button(dialog, 'New comment').click();
  assert.equal(await editor.inputValue(), 'Panel draft');
  await button(dialog, 'Reply').click();
  assert.equal(await editor.inputValue(), 'reply');
  await editor.selectText();
  await button(dialog, 'Bold').click();
  await button(dialog, 'Submit').click();
  await dialog.getByText('**reply**', { exact: true }).waitFor();
  await button(dialog, 'Edit comment').first().click();
  assert.equal(await editor.inputValue(), '**hello**');
  await editor.fill('edited');
  await button(dialog, 'Submit').click();
  await dialog.getByText('edited', { exact: true }).waitFor();
  await button(dialog, 'Delete comment').first().click();
  await dialog.getByText('edited', { exact: true }).waitFor({ state: 'detached' });
  assert.equal(await editor.inputValue(), 'Panel draft');
  await button(dialog, 'Close discussion').click();
  assert.equal(await page.locator('textarea').inputValue(), 'Main draft');
}

async function checkExternalEditor(page) {
  await page.evaluate(() => {
    window.host.update({ lang: 'fr-CA' });
    window.editor.open({ target: document.querySelector('aside'), draftKey: 'external' });
  });
  const external = page.locator('aside');
  await button(external, 'Gras').waitFor();
  await page.evaluate(() => {
    window.host.update({ lang: 'ar-EG', dark: true });
  });
  await external.locator('[dir="rtl"]').waitFor();
  const theme = await external.locator('textarea').evaluate((element) => {
    const style = getComputedStyle(element);
    return [
      style.direction,
      style.getPropertyValue('--waline-theme-color').trim(),
      style.getPropertyValue('--waline-bg-color').trim(),
    ];
  });
  assert.deepEqual(theme, ['rtl', '#abc', '#1e1e1e']);
}

async function check(browser, mode) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  const writes = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());

  await mount(page, mode, writes);
  await checkDiscussion(page);
  await checkExternalEditor(page);
  assert.deepEqual(writes, [
    ['POST', '/api/comment', '**hello**', undefined, undefined],
    ['PUT', '/api/comment/1', true, undefined, undefined],
    ['POST', '/api/comment', '**reply**', 1, 1],
    ['PUT', '/api/comment/1', 'edited', undefined, undefined],
    ['DELETE', '/api/comment/1', undefined, undefined, undefined],
  ]);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`Verified ${mode}`);
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const mode of Object.keys(entries)) await check(browser, mode);
} finally {
  await browser.close();
}
