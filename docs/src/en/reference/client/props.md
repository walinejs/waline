---
title: Component Props
icon: config
---

## serverURL

- Type: `string`
- Required: Yes

Waline server address url

## site_id

Optional string. Defaults to `default`. If your server hosts [multiple sites](../../guide/features/multi-site.md), use the ID registered in the dashboard. Comments and counters for a given `identifier` are independent on each site.

## identifier

- Type: `string`
- Default: `window.location.pathname`

The discussion identifier shared by comments, pageviews and reactions. Use a page path or a stable key such as `post:123`. Keep this value unchanged when moving a page to retain its discussion and counts.

Use a unique identifier for each discussion within a site. To share comments across translations or alternate URLs, pass the same identifier on each page. For example, `window.location.pathname.replace(/\/$/, '')` gives `/example/` and `/example` the same identifier.

Upgrade the server before deploying the new client. Requests now send `identifier`. The updated server still accepts legacy `path` and `url` parameters. Before starting the updated server, [migrate the discussion columns](../../guide/database.md).

## path

Deprecated alias for [`identifier`](#identifier). If you pass both options, `identifier` takes precedence.

Waline uses `identifier` and `data-identifier` as supplied. If your existing paths contain percent escapes, keep the old configuration or match the stored values before switching. With `path` or the default pathname, Waline decodes the path for comments but keeps it encoded for pageviews.

## page

Optional page metadata. Both fields are optional.

### page.url

Optional string containing the absolute HTTP(S) address readers can visit. Waline uses the page's `<link rel="canonical">` when available and falls back to the current address. Supply an explicit URL for query-based or hash-based routing.

### page.title

Optional string that defaults to `document.title`. The dashboard, notifications and RSS use the registered title.

In a single-page application, pass new values to `update()` when navigating. Changing `identifier` resets omitted page metadata to the current page defaults.

```ts
waline.update({
  identifier: 'post:123',
  page: {
    url: 'https://example.com/#/posts/hello',
    title: 'Hello World',
  },
});
```

Comment submissions only fill missing fields. [Upgrade storage](../../guide/database.md) and configure [trusted domains](../../guide/features/notification.md#discussion-links) first. Changing a registered URL or title requires administrator access.

## annotation

Defaults to `false`. Import `annotation` from `@waline/client/annotation` and pass the result of `annotation({ root: '.article-content' })` to enable [annotations](../../guide/features/annotation.md).

## lang

- Type: `string`
- Default: `navigator.language`
- Details:
  - [Guide → I18n](../../guide/features/i18n.md#set-language)

Display language.

Optional value:

- `'zh'`
- `'zh-CN'`
- `'zh-TW'`
- `'en'`
- `'en-US'`
- `'ar'`
- `'ar-EG'`
- `'de'`
- `'es'`
- `'es-MX'`
- `'fr'`
- `'fr-FR'`
- `'id'`
- `'id-ID'`
- `'it'`
- `'it-IT'`
- `'jp'`
- `'jp-JP'`
- `'ko'`
- `'ko-KR'`
- `'pt-BR'`
- `'ru'`
- `'ru-RU'`
- `'vi'`
- `'vi-VN'`

## locale

- Type: `WalineLocale`
- Default: Built-in value based on `lang`
- Details:
  - [Cookbook → Customize Locale](../../cookbook/customize/locale.md)

Waline Locales.

## emoji

- Type: `(string | WalineEmojiInfo)[] | boolean`

  ```ts
  type WalineEmojiPresets = `http://${string}` | `https://${string}`;

  interface WalineEmojiInfo {
    /** Emoji name show on tab */
    name: string;
    /** Current folder link */
    folder?: string;
    /** Common prefix of Emoji icons */
    prefix?: string;
    /** Type of Emoji icons, will be regarded as file extension */
    type?: string;
    /** Emoji icon show on tab */
    icon: string;
    /** Emoji image list */
    items: string[];
  }
  ```

- Default: `['//unpkg.com/@waline/emojis@1.1.0/weibo']`
- Details:
  - [Guide → Emoji](../../guide/features/emoji.md)

Emoji settings.

## dark

- Type: `string | boolean`
- Default: `false`

Darkmode support

- Setting a boolean will set the dark mode according to its value.
- Set it to `'auto'` will display darkmode due to device settings.
- Filling in a CSS selector will enable darkmode only when the selector match waline ancestor nodes.

::: tip Examples

- **Docusaurus**: It will enable darkmode by setting `data-theme="dark"` on the `<html>` tag itself. So you need to set `'html[data-theme="dark"]'` as `dark` option.

- **hexo-theme-fluid**: It will enable darkmode by setting `data-user-color-scheme="dark"` on the `<html>` tag itself. So you need to set `'html[data-user-color-scheme="dark"]'` as `dark` option.

- **vuepress-theme-hope**: It will enable darkmode by setting `theme-dark` class on the `<body>` tag itself. So you need to set `'body.theme-dark'` as `dark` option.

:::

For details of custom style and darkmode, please see [Custom Style](../../guide/features/style.md).

## commentSorting

- Type: `WalineCommentSorting`
- Default: `'latest'`

Comment list sorting methods. Optional values: `'latest'`, `'oldest'`, `'hottest'`

## meta

- Type: `string[]`
- Default: `['nick','mail','link']`

Reviewer attributes. Optional values: `'nick'`, `'mail'`, `'link'`

## requiredMeta

- Type: `string[]`
- Default: `[]`

Set required fields, default anonymous, optional values:

- `[]`
- `['nick']`
- `['nick','mail']`

## login

Client v4 reads the login requirement with the first comment list. Set `LOGIN=force` on the server to require sign-in. Remove the client `login` option. Its old value cannot override server rules.

Use a matching Server v3 or Worker with `include=config` support. If an older server omits settings, readers can still read comments and draft text. Upgrade the server and use Refresh to enable submission.

Omit `pageSize` and `commentSorting` to use server defaults. Subsequent pages reuse the effective values.

## wordLimit

- Type: `number | [number, number]`
- Default: `0`

Comment word s limit. When a single number is filled in, it 's the maximum number of comment words. No limit when set to `0`.

## pageSize

- Type: `number`
- Default: `10`

number of comments per page.

## imageUploader

- Type: `WalineImageUploader | boolean`

  ```ts
  type WalineImageUploader = (image: File) => Promise<string>;
  ```

- Required: No

- Details:
  - [Cookbook → Upload Image](../../cookbook/customize/upload-image.md)

Custom image upload method. The default behavior is to embed images Base 64 encoded, you can set this to `false` to disable image uploading.

The function should receive an image object and return a Promise that provides the image address.

## highlighter

- Type: `WalineHighlighter | boolean`

  ```ts
  type WalineHighlighter = (code: string, lang: string) => string;
  ```

- Required: No

- Details:
  - [Cookbook → Customize Highlighter](../../cookbook/customize/highlighter.md)

**Code highlighting**, use `hanabi` by default. The function passes in original content of code block and language of the code block. You should return a string directly.

You can pass in a code highlighter of your own, or set to `false` to disable code highlighting.

## texRenderer

- Type: `WalineTeXRenderer | boolean`

  ```ts
  type WalineTeXRenderer = (blockMode: boolean, tex: string) => string;
  ```

- Required: No

- Details:
  - [Cookbook → Customize $\TeX$ Renderer](../../cookbook/customize/tex-renderer.md)
  - [MathJax](https://www.mathjax.org/)
  - [KaTeX](https://katex.org/)

Customize $\TeX$ rendering, the default behavior is to prompt that the preview mode does not support $\TeX$. The function provides two parameters, the first parameter indicates whether it should be rendered in block level, and the second parameter is the string of the $\TeX$ content, and return a HTML string as render result.

You can import $\TeX$ renderer to provide preview feature. We recommend you to use KaTeX or MathJax, or you can set to `false` to disable parsing $\TeX$.

## search

- Type: `WalineSearchOptions | boolean`

  ```ts
  interface WalineSearchImageData extends Record<string, unknown> {
    /** Image link */
    src: string;

    /**
     * Image title
     *
     * Used for alt attribute of image
     */
    title?: string;

    /**
     * Image preview link
     *
     * For better loading performance, we will use this thumbnail first in the list
     *
     * @default src
     */
    preview?: string;
  }

  type WalineSearchResult = WalineSearchImageData[];

  interface WalineSearchOptions {
    /** Search action */
    search: (word: string) => Promise<WalineSearchResult>;

    /**
     * Default result when opening list
     *
     * @default () => search('')
     */
    default?: () => Promise<WalineSearchResult>;

    /**
     * Fetch more action
     *
     * It will be triggered when the list scrolls to the bottom. If your search service supports
     * paging, you should set this to achieve infinite scrolling
     *
     * @default (word) => search(word)
     */
    more?: (word: string, currentCount: number) => Promise<WalineSearchResult>;
  }
  ```

- Required: No
- Details:
  Customize search features, you can disable search function by setting it to `false`.

## noCopyright

- Type: `boolean`
- Default: `false`

Whether hide copyright and version in footer.

::: tip

We hope you can keep it on to support Waline.

:::

## noRss

- Type: `boolean`
- Default: `false`

Whether to hide RSS subscription links.

## captcha

[Configure CAPTCHA on the server](../server/env.md#captcha). The widget reads the provider and public key with the first list and obtains a credential only for anonymous posts and replies. Remove the `captcha` initialization option. Never expose `CAPTCHA_SECRET` in page code.

| Service              | `provider`         |
| -------------------- | ------------------ |
| Cloudflare Turnstile | `turnstile`        |
| Google reCAPTCHA v2  | `recaptcha`        |
| Google reCAPTCHA v3  | `recaptcha-v3`     |
| hCaptcha             | `hcaptcha`         |
| CaptchaFox           | `captcha-fox`      |
| Friendly Captcha v2  | `friendly-captcha` |
| GeeTest v4           | `geetest`          |
| Private Captcha      | `private-captcha`  |
| Prosopo Procaptcha   | `prosopo`          |

## recaptchaV3Key

Use the server variables `RECAPTCHA_V3_KEY` and `RECAPTCHA_V3_SECRET` instead.

## turnstileKey

Use the server variables `TURNSTILE_KEY` and `TURNSTILE_SECRET` instead.

## pow

Set `POW_SECRET` on the server and remove the client flag. Anonymous posts and replies require HTTPS or localhost for Web Crypto. Signed-in users and edits skip this step.

## reaction

- Type: `boolean | string[]`
- Default: `false`

Add emoji interaction function to the article, set it to `true` to provide the default emoji, you can also customize the emoji image by setting the emoji url array, and supports a maximum of 8 emojis.
