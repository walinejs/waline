import type { MarkdownIt, StateCore, StateInline } from 'markdown-it/browser';

// Default emoji pack of `@waline/client`. The client bakes `:name:` shortcodes into
// `<img class="wl-emoji" …>` **before** submitting a comment, so the exact same pack has to be
// resolved here for rows written by older clients that still contain the raw shortcode.
const EMOJI_PACK = '//unpkg.com/@waline/emojis@1.1.0/weibo/';

const EMOJI_IMAGE = /^(?:https?:)?\/\/[^\s"'<>]+\.(?:png|gif|jpe?g|webp|svg)(?:\?[^\s"'<>]*)?$/iu;
const EMOJI_CLASS = /(?:^|\s)class\s*=\s*["']?[^"'>]*\bwl-emoji\b/iu;
const SRC_ATTRIBUTE = /\bsrc\s*=\s*["'](?<src>[^"']+)["']/iu;
const ALT_ATTRIBUTE = /\balt\s*=\s*["'](?<alt>[^"']*)["']/iu;
const SHORTCODE = /:weibo_(?<name>[\da-z_]+):/giu;

const emojiImage = (src: string, alt: string): string =>
  `<img class="wl-emoji" src="${src}" alt="${alt}" />`;

// Keep the emoji images baked by the client instead of escaping them. `html` is disabled on
// purpose, so only this very narrow tag shape is allowed through: the class has to contain
// `wl-emoji` and `src` has to be an absolute image URL. The tag is rebuilt from the matched
// attributes, which drops anything else (`onerror`, `style`, …).
const emojiImageRule = (state: StateInline, silent: boolean): boolean => {
  if (!state.src.startsWith('<', state.pos)) return false;

  const end = state.src.indexOf('>', state.pos);

  if (end === -1) return false;

  const tag = state.src.slice(state.pos, end + 1);

  if (tag.length > 800 || tag.includes('\n') || !EMOJI_CLASS.test(tag)) return false;

  const src = SRC_ATTRIBUTE.exec(tag)?.groups?.src;

  if (!src || !EMOJI_IMAGE.test(src)) return false;

  if (!silent) {
    const token = state.push('html_inline', '', 0);

    token.content = emojiImage(src, ALT_ATTRIBUTE.exec(tag)?.groups?.alt ?? '');
    token.markup = 'wl-emoji';
  }

  state.pos = end + 1;

  return true;
};

// Normalize the raw shortcodes written by older clients, so the rule above can pick them up.
// Inline code spans are skipped, so `` `:weibo_laugh:` `` stays literal.
const emojiShortcodeRule = (state: StateCore): void => {
  for (const token of state.tokens) {
    if (token.type !== 'inline' || !token.content.includes(':weibo_')) continue;

    token.content = token.content
      .split('`')
      .map((part, index) =>
        index % 2 === 0
          ? part.replaceAll(SHORTCODE, (shortcode: string, name: string) =>
              name ? emojiImage(`${EMOJI_PACK}weibo_${name}.png`, `weibo_${name}`) : shortcode,
            )
          : part,
      )
      .join('`');
  }
};

/**
 * Render Waline emoji natively, the same way the Node server does by enabling `html` for the emoji
 * tag it accepts.
 *
 * @param parser - Markdown-it parser instance
 */
export const wlEmoji = (parser: MarkdownIt): void => {
  parser.inline.ruler.before('linkify', 'wl_emoji_image', emojiImageRule);
  parser.core.ruler.before('inline', 'wl_emoji_shortcode', emojiShortcodeRule);
};
