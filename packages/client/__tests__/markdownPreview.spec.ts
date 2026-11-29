// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { defaultTeXRenderer } from '../src/config/index.js';
import { parseMarkdown } from '../src/utils/markdown.js';

describe('markdown preview', () => {
  it('retains formatted Markdown, emoji, highlighted code and MathML', () => {
    const html = parseMarkdown('**Hello** :smile: $a$\n\n```js\nconst x = 1;\n```', {
      emojiMap: { smile: 'https://example.com/smile.png' },
      highlighter: () => '<span class="token" style="color: red">const x = 1;</span>',
      texRenderer: defaultTeXRenderer,
    });

    expect(html).toContain('<strong>Hello</strong>');
    expect(html).toContain('<img class="wl-emoji" src="https://example.com/smile.png"');
    expect(html).toContain('<span class="token" style="color: red">const x = 1;</span>');
    expect(html).toContain('<mi>a</mi>');
  });

  it('retains the supported MathJax wrapper and SVG', () => {
    const html = parseMarkdown('$a$', {
      emojiMap: {},
      highlighter: null,
      texRenderer: () =>
        '<mjx-container class="MathJax" jax="SVG"><svg viewBox="0 0 10 10"><path d="M0 0h5v5z"></path></svg></mjx-container>',
    });

    expect(html).toContain('<mjx-container class="MathJax" jax="SVG">');
    expect(html).toContain('<path d="M0 0h5v5z"></path>');
  });

  it('omits forms and style sheets from previews', () => {
    const html = parseMarkdown(
      '<form><input name="nickname"></form>\n\n<style>p { color: red }</style>\n\n**Keep this**',
      { emojiMap: {}, highlighter: null, texRenderer: null },
    );

    expect(html).not.toContain('<form');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<style');
    expect(html).toContain('<strong>Keep this</strong>');
  });
});
