import { describe, expect, it } from 'vitest';

import { createMarkdownService } from '../src/markdown.js';

describe('edge Markdown', () => {
  it('uses configured KaTeX macros in comments', () => {
    const markdown = createMarkdownService({
      MARKDOWN_TEX: 'katex',
      MARKDOWN_KATEX: JSON.stringify({ macros: { [String.raw`\demo`]: '42' } }),
    });

    expect(markdown.render(String.raw`$\demo$`)).toContain('<mn>42</mn>');
  });

  it('highlights JavaScript fences and supports disabling the highlighter', () => {
    const code = '```js\nconst value = 42;\n```';

    expect(createMarkdownService({}).render(code)).toContain('<span class="token keyword">const');
    expect(createMarkdownService({ MARKDOWN_HIGHLIGHT: 'false' }).render(code)).not.toContain(
      'token keyword',
    );
  });

  it('renders MathJax with the bundled TeX font and configured macros', async () => {
    const markdown = createMarkdownService({
      MARKDOWN_TEX: 'mathjax',
      MARKDOWN_MATHJAX: JSON.stringify({ tex: { macros: { demo: String.raw`\mathbb{R}` } } }),
    });
    const result = await markdown.render(String.raw`$\demo$`);

    expect(result).toContain('<svg');
    expect(result).not.toContain('merror');
  });
});

describe('edge Markdown emoji', () => {
  const image =
    '<img class="wl-emoji" src="//unpkg.com/@waline/emojis@1/weibo/weibo_laugh.png" alt="weibo_laugh">';

  it('keeps text before consecutive client emoji', async () => {
    const html = await createMarkdownService({}).render(`1 < 2 上午${image}${image}下午`);

    expect(html).toBe(`<p>1 &lt; 2 上午${image}${image}下午</p>\n`);
  });

  it('renders custom presets and escapes attribute values', async () => {
    const html = await createMarkdownService({}).render(
      '<img class="wl-emoji" src="https://emoji.example/ok/a?x=1&y=2" alt="a&b">',
    );

    expect(html).toBe(
      '<p><img class="wl-emoji" src="https://emoji.example/ok/a?x=1&amp;y=2" alt="a&amp;b"></p>\n',
    );
  });

  it.each(['/emoji/a.png', './emoji/a.png', 'a.png'])(
    'recognizes the old class name with relative path %s',
    async (src) => {
      const html = await createMarkdownService({}).render(
        `<img class="vemoji" src="${src}" alt="a">`,
      );

      expect(html).toBe(`<p><img class="wl-emoji" src="${src}" alt="a"></p>\n`);
    },
  );

  it.each([
    image.replace('<img ', '<span '),
    image.replace('wl-emoji', 'wl-emoji-preview'),
    image.replace(' src=', ' data-src='),
    image.replace(' alt=', ' style="color:red" alt='),
    image.replace('//unpkg.com', 'file:///emoji'),
  ])('keeps non-emoji markup escaped: %s', async (text) => {
    const html = await createMarkdownService({}).render(text);

    expect(html).toContain('&lt;');
    expect(html).not.toContain('<img ');
  });

  it('keeps client emoji literal inside inline code', async () => {
    const html = await createMarkdownService({}).render(`\`${image}\``);

    expect(html).toContain('<code>&lt;img ');
    expect(html).not.toContain('<img ');
  });

  it('preserves raw shortcodes in text, code spans and links', async () => {
    const html = await createMarkdownService({}).render(
      ':weibo_laugh: ``:weibo_laugh:`` [link](https://example.com/:weibo_laugh:)',
    );

    expect(html).toBe(
      '<p>:weibo_laugh: <code>:weibo_laugh:</code> <a href="https://example.com/:weibo_laugh:">link</a></p>\n',
    );
  });

  it('keeps baked images when emoji shortcodes are disabled', async () => {
    const html = await createMarkdownService({ MARKDOWN_EMOJI: 'false' }).render(
      `:weibo_laugh: :smile: ${image}`,
    );

    expect(html).toBe(`<p>:weibo_laugh: :smile: ${image}</p>\n`);
  });

  it('still escapes other raw HTML', async () => {
    const html = await createMarkdownService({}).render(
      '<script>alert(1)</script><img src=x onerror=alert(1)>',
    );

    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img ');
  });

  it('does not touch markdown links and quote anchors', async () => {
    const html = await createMarkdownService({}).render(
      '[@GEORGEWU](#12) 见 https://kulafan.com/links/',
    );

    expect(html).toContain('href="#12"');
    expect(html).toContain('href="https://kulafan.com/links/"');
  });
});
