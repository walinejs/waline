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
});
