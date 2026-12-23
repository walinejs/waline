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
  const baked = (name: string): string =>
    `<img class="wl-emoji" src="//unpkg.com/@waline/emojis@1.1.0/weibo/weibo_${name}.png" alt="weibo_${name}">`;

  it('keeps the emoji images baked by the client', () => {
    const html = createMarkdownService({}).render(`写笔记的好工具${baked('laugh')}明天继续`);

    expect(html).toContain('<img class="wl-emoji"');
    expect(html).toContain('weibo_laugh.png');
    expect(html).not.toContain('&lt;img');
  });

  it('renders every emoji of a comment', () => {
    const html = createMarkdownService({}).render(
      `${baked('laugh')}${baked('joy')}${baked('grin')}`,
    );

    expect(html.split('<img class="wl-emoji"').length - 1).toBe(3);
  });

  it('renders the shortcodes written by older clients', () => {
    const html = createMarkdownService({}).render(':weibo_laugh::weibo_joy:');

    expect(html.split('<img class="wl-emoji"').length - 1).toBe(2);
    expect(html).not.toContain(':weibo_');
  });

  it('leaves shortcodes inside inline code untouched', () => {
    expect(createMarkdownService({}).render('`:weibo_laugh:`')).toContain(':weibo_laugh:');
  });

  it('still escapes other raw HTML', () => {
    const html = createMarkdownService({}).render(
      '<script>alert(1)</script><img src=x onerror=alert(1)>',
    );

    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('onerror="');
  });

  it('does not touch markdown links and quote anchors', () => {
    const html = createMarkdownService({}).render('[@GEORGEWU](#12) 见 https://kulafan.com/links/');

    expect(html).toContain('href="#12"');
    expect(html).toContain('href="https://kulafan.com/links/"');
  });
});
