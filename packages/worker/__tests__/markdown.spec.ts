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
