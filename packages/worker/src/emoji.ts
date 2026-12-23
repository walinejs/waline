import type { MarkdownIt, StateInline } from 'markdown-it/browser';

// Match the markup emitted by parseEmoji, including its former class name.
const EMOJI_TAG =
  /^<img class="(?:wl-emoji|vemoji)" src="(?<src>[^\s"<>]+)" alt="(?<alt>[^"<>\r\n]*)" ?\/?>/u;
const URL_SCHEME = /^[a-z][a-z\d+.-]*:/iu;

const emojiImageRule = (state: StateInline, silent: boolean): boolean => {
  if (!state.src.startsWith('<img ', state.pos)) return false;

  const match = EMOJI_TAG.exec(state.src.slice(state.pos, state.posMax));
  if (!match?.groups) return false;

  const src = state.md.normalizeLink(match.groups.src);
  if (!state.md.validateLink(src)) return false;
  // Custom presets may use relative paths or omit the folder entirely.
  if (URL_SCHEME.test(src) && !/^https?:\/\//iu.test(src)) return false;

  if (!silent) {
    const token = state.push('wl_emoji', 'img', 0);

    token.attrSet('class', 'wl-emoji');
    token.attrSet('src', src);
    token.attrSet('alt', match.groups.alt);
  }

  state.pos += match[0].length;

  return true;
};

/**
 * Render Waline emoji images without enabling raw HTML.
 *
 * @param parser - Markdown-it parser instance
 */
export const wlEmoji = (parser: MarkdownIt): void => {
  parser.inline.ruler.before('html_inline', 'wl_emoji_image', emojiImageRule);
};
