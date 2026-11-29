/* oxlint-disable import/no-nodejs-modules -- Templates are compiled locally with Node.js. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import nunjucks from 'nunjucks';

const [input, output] = process.argv.slice(2);
assert.ok(input && output, 'Pass the template JSON file and the output module path.');
const templates = JSON.parse(await readFile(input, 'utf8'));
assert.ok(
  Array.isArray(templates) && templates.every((template) => typeof template === 'string'),
  'Provide a JSON array of template strings.',
);

const entries = [...new Set(templates)].map((template, index) => {
  const code = nunjucks.precompileString(template, {
    name: `notification-${index}`,
    wrapper: ([compiled]) => `(function () { ${compiled.template} })()`,
  });

  return `[${JSON.stringify(template)}, ${code}]`;
});

const source = `import nunjucks from 'nunjucks/browser/nunjucks-slim.js';
const templates = new Map([${entries.join(',')}]);
const htmlEnvironment = new nunjucks.Environment([], { autoescape: true });
const textEnvironment = new nunjucks.Environment([], { autoescape: false });
htmlEnvironment.addFilter('safe', (value) => String(value ?? ''));

export function renderNotificationTemplate(template, data, html) {
  const compiled = templates.get(template);
  if (!compiled) return undefined;
  const environment = html ? htmlEnvironment : textEnvironment;

  return new nunjucks.Template({ type: 'code', obj: compiled }, environment).render(data);
}
`;

const { outputFiles } = await build({
  stdin: { contents: source, resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
  bundle: true,
  write: false,
  minify: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  plugins: [
    {
      name: 'disable-runtime-template-compilation',
      setup(plugin) {
        // esbuild's Go regular expression parser does not support JavaScript's u flag.
        // oxlint-disable-next-line eslint/require-unicode-regexp
        const filter = /nunjucks-slim\.js$/;
        plugin.onLoad({ filter }, async ({ path }) => {
          const runtime = await readFile(path, 'utf8');
          const compiler =
            /var source = compiler\.compile\(this\.tmplStr,[^\n]+\n\s*var func = new Function\(source\);[^\n]*\n\s*props = func\(\);/u;
          const globalFallback = 'Function("return this")() || (1,eval)("this")';
          assert.ok(runtime.includes(globalFallback), 'The Nunjucks global fallback has changed.');
          assert.ok(compiler.test(runtime), 'The Nunjucks compiler entry has changed.');

          return {
            contents: runtime
              .replace(compiler, "throw new Error('Only precompiled templates are supported');")
              .replace(globalFallback, 'globalThis'),
          };
        });
      },
    },
  ],
});

const [{ text }] = outputFiles;
assert.ok(
  !/\b(?:eval|Function)\s*\(/u.test(text),
  'The output contains dynamic JavaScript compilation.',
);
await writeFile(output, text);
