---
title: 组件属性
icon: config
---

## serverURL

- 类型: `string`
- 必填: 是

Waline 的服务端地址。

## site_id

可选字符串，默认使用 `default`。多个网站共用服务端时，填写[后台注册的站点标识](../../guide/features/multi-site.md)。同一个 `identifier` 的评论和计数按站点隔离。

## identifier

- 类型: `string`
- 默认值: `window.location.pathname`

评论、阅读量和表情反应共用的讨论标识。可以使用页面路径，也可以使用 `post:123` 这样的固定标识。页面迁址时保持 `identifier` 不变，就能保留原讨论和计数。

同一站点内，每个独立的讨论都应使用唯一标识。要让多语言版本或不同网址共用评论，可以为它们设置相同的标识。例如，用 `window.location.pathname.replace(/\/$/, '')` 可以让 `/example/` 和 `/example` 共用评论。

请先升级服务端，再部署新版客户端。新版客户端请求使用 `identifier`，新版服务端仍接受旧版的 `path` 和 `url` 参数。启动新版服务端前，请先[迁移数据库字段](../../guide/database.md)。

## path

已弃用，保留用于兼容旧配置。同时传入两个选项时，优先使用 [`identifier`](#identifier)。

Waline 会原样使用 `identifier` 和 `data-identifier`。如果原路径含有百分号编码，请沿用旧配置，或在切换前核对已保存的标识。使用 `path` 或默认路径时，客户端会对评论使用的路径解码，浏览量则沿用编码后的路径。

## page

可选的页面信息对象，以下两个字段均可省略。

### page.url

可选字符串，指定读者可以访问的完整 HTTP(S) 地址。默认读取页面的 `<link rel="canonical">`，找不到有效地址时使用当前页面地址。使用查询参数或哈希路由时，可以显式指定地址。

### page.title

可选字符串，默认为 `document.title`。管理后台、通知和 RSS 会显示已登记的标题。

单页应用切换讨论时，可以在 `update()` 中一起传入新值。切换 `identifier` 后，未传入的页面信息会重新从页面读取。

```ts
waline.update({
  identifier: 'post:123',
  page: {
    url: 'https://example.com/#/posts/hello',
    title: 'Hello World',
  },
});
```

页面信息随评论提交，只补齐空字段。请先[升级数据库](../../guide/database.md)并配置[可信域名](../../guide/features/notification.md#讨论链接)。修改已登记的地址或标题需要管理员权限。

## annotation

默认值为 `false`。从 `@waline/client/annotation` 导入 `annotation`，将 `annotation({ root: '.article-content' })` 的返回值传给该属性即可启用[划词评论](../../guide/features/annotation.md)。

## plugins

可选的 `readonly WalinePlugin[]`。每个评论区独立注册一组[客户端插件](../../guide/features/plugins.md)，默认不启用。此实验性 API 仅支持 `apiVersion: 1`。要更换插件，请重新挂载组件或重新创建实例。

## lang

- 类型: `string`
- 默认值: `navigator.language`
- 详情:
  - [功能 → 多语言](../../guide/features/i18n.md#设置语言)

多语言支持。

可选值:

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

- 类型: `Partial<WalineLocale> & { plugins?: Record<string, Record<string, string>> }`
- 默认值: 通过 `lang` 选项自动设置
- 详情:
  - [Cookbook → 自定义语言](../../cookbook/customize/locale.md)

可以单独覆盖 Waline 的某条文案。要覆盖[插件翻译](../../guide/features/plugins.md#翻译和样式)，请按插件名和键名设置，例如 `locale.plugins.formatting.bold`。

## emoji

- 类型: `(WalineEmojiInfo | WalineEmojiPresets)[] | boolean`

  ```ts
  type WalineEmojiPresets = `http://${string}` | `https://${string}`;

  interface WalineEmojiInfo {
    /** 选项卡上的 Emoji 名称 */
    name: string;
    /** 所在文件夹链接 */
    folder?: string;
    /** Emoji 通用路径前缀 */
    prefix?: string;
    /** Emoji 图片的类型，会作为文件扩展名使用 */
    type?: string;
    /** 选项卡显示的 Emoji 图标 */
    icon: string;
    /** Emoji 图片列表 */
    items: string[];
  }
  ```

- 默认值: `['//unpkg.com/@waline/emojis@1.1.0/weibo']`

表情设置，详见 [自定义表情](../../guide/features/emoji.md)

## dark

- 类型: `string | boolean`
- 默认值: `false`

暗黑模式适配。

- 设置布尔值会根据其值来设置暗黑模式。
- 设置 `'auto'` 会根据设备暗黑模式自适应。
- 填入 CSS 选择器会在对应选择器生效时启用夜间模式。

::: tip 针对不同主题的例子

- **Docusaurus**: 它会在 `<html>` 上通过设置 `data-theme="dark"` 开启暗黑模式，那么你需要将 `dark` 选项设置为 `'html[data-theme="dark"]'`。

- **hexo-theme-fluid**: 它会在 `<html>` 上通过设置 `data-user-color-scheme="dark"` 开启暗黑模式。那么你需要将 `dark` 选项设置为 `'html[data-user-color-scheme="dark"]'`。

- **vuepress-theme-hope**: 它会在 `<body>` 上添加`theme-dark` class 来开启暗黑模式。那么你需要将 `dark` 选项设置为 `body.theme-dark`。

:::

自定义样式与暗黑模式详见 [自定义样式](../../guide/features/style.md)。

## commentSorting

- 类型: `WalineCommentSorting`
- 默认值: `'latest'`

评论列表排序方式。可选值: `'latest'`, `'oldest'`, `'hottest'`

## meta

- 类型: `string[]`
- 默认值: `['nick', 'mail', 'link']`

评论者相关属性。可选值: `'nick'`, `'mail'`, `'link'`

## requiredMeta

- 类型: `string[]`
- 默认值: `[]`

设置**必填项**，默认匿名，可选值:

- `[]`
- `['nick']`
- `['nick', 'mail']`

## login

- 类型: `string`
- 默认值: `'enable'`

登录模式状态，可选值:

- `'enable'`: 启用登录 (默认)
- `'disable'`: 禁用登录，用户只能填写信息评论
- `'force'`: 强制登录，用户必须注册并登录才可发布评论

## wordLimit

- 类型: `number | [number, number]`
- 默认值: `0`

评论字数限制。填入单个数字时为最大字数限制。设置为 `0` 时无限制。

## pageSize

- 类型: `number`
- 默认值: `10`

评论列表分页，每页条数。

## imageUploader

- 类型: `WalineImageUploader | boolean`
- 必填: 否
- 详情:

  ```ts
  type WalineImageUploader = (image: File) => Promise<string>;
  ```

- 参考:
  - [Cookbook → 自定义图片上传](../../cookbook/customize/upload-image.md)

自定义图片上传方法。默认行为是将图片 Base 64 编码嵌入，你可以设置为 `false` 以禁用图片上传功能。

函数应该接收图片对象，返回一个提供图片地址的 Promise。

## highlighter

- 类型: `WalineHighlighter | boolean`

  ```ts
  type WalineHighlighter = (code: string, lang: string) => string;
  ```

- 必填: 否

- 详情:
  - [Cookbook → 自定义代码高亮](../../cookbook/customize/highlighter.md)

**代码高亮**，默认使用一个 < 1kb 的简单高亮器。函数传入代码块的原始字符和代码块的语言。你应该直接返回一个字符串。

你可以传入一个自己的代码高亮器，也可以设置为 `false` 以禁用代码高亮功能。

## texRenderer

- 类型: `WalineTeXRenderer | boolean`

  ```ts
  type WalineTeXRenderer = (blockMode: boolean, tex: string) => string;
  ```

- 必填: 否

- 详情:
  - [Cookbook → 自定义 $\TeX$ 渲染器](../../cookbook/customize/tex-renderer.md)
  - [MathJax](https://www.mathjax.org/)
  - [KaTeX](https://katex.org/)

自定义 $\TeX$ 渲染，默认行为是提示预览模式不支持 $\TeX$。函数提供两个参数，第一个参数表示渲染模式是否为块级，第二个参数是 $\TeX$ 的字符串，并返回一段 HTML 字符串作为渲染结果。

你可以自行引入 $\TeX$ 渲染器并提供预览渲染，建议使用 KaTeX 或 MathJax，也可以设置为 `false` 以禁止渲染 $\TeX$。

## search

- 类型: `WalineSearchOptions | boolean`

  ```ts
  interface WalineSearchImageData extends Record<string, unknown> {
    /** 图片链接 */
    src: string;

    /**
     * 图片标题
     *
     * 用于图片的 alt 属性
     */
    title?: string;

    /**
     * 图片缩略图
     *
     * 为了更好的加载性能，我们会优先在列表中使用此缩略图
     *
     * @default src
     */
    preview?: string;
  }

  type WalineSearchResult = WalineSearchImageData[];

  interface WalineSearchOptions {
    /** 搜索操作 */
    search: (word: string) => Promise<WalineSearchResult>;

    /**
     * 打开列表时展示的默认结果
     *
     * @default () => search('')
     */
    default?: () => Promise<WalineSearchResult>;

    /**
     * 获取更多的操作
     *
     * 会在列表滚动到底部时触发，如果你的搜索服务支持分页功能，你应该设置此项实现无限滚动
     *
     * @default (word) => search(word)
     */
    more?: (word: string, currentCount: number) => Promise<WalineSearchResult>;
  }
  ```

- 必填: 否
- 详情:

自定义搜索功能，设置 `false` 可禁用搜索。

## noCopyright

- 类型: `boolean`
- 默认值: `false`

是否隐藏页脚版权信息。

::: tip

我们希望你保持打开以支持 Waline。

:::

## noRss

- 类型: `boolean`
- 默认值: `false`

是否隐藏 RSS 订阅链接。

## captcha

可选对象。匿名用户发布评论或回复时，Waline 会通过 Better Captcha 获取验证令牌。请先[配置服务端](../server/env.md#captcha)，再将 `provider` 设为 `CAPTCHA_PROVIDER` 的值，将 `sitekey` 设为公开的 `CAPTCHA_KEY`。切勿将 `CAPTCHA_SECRET` 写入客户端代码。

可通过 `options` 传入服务支持的组件选项。下例为 hCaptcha 启用深色主题。网站密钥和验证回调由 Waline 管理。

```ts
init({
  el: '#waline',
  serverURL: 'https://waline.example.com',
  captcha: {
    provider: 'hcaptcha',
    sitekey: 'your-public-site-key',
    options: { theme: 'dark' },
  },
});
```

| 服务                 | `provider`         |
| -------------------- | ------------------ |
| Cloudflare Turnstile | `turnstile`        |
| Google reCAPTCHA v2  | `recaptcha`        |
| Google reCAPTCHA v3  | `recaptcha-v3`     |
| hCaptcha             | `hcaptcha`         |
| CaptchaFox           | `captcha-fox`      |
| Friendly Captcha v2  | `friendly-captcha` |
| 极验（GeeTest v4）   | `geetest`          |
| Private Captcha      | `private-captcha`  |
| Prosopo Procaptcha   | `prosopo`          |

使用极验 v4 时，将 `sitekey` 设为公开的验证 ID（`captcha_id`）。Waline 会自动将验证结果序列化后提交给服务端。

每次只使用一种服务。客户端优先使用 `captcha`，未设置时依次检查旧选项 `turnstileKey` 和 `recaptchaV3Key`。

## recaptchaV3Key

- 类型: `string`
- 必填: 否

Google reCAPTCHA v3 的旧版配置。填写公开的网站密钥，并在服务端设置 `RECAPTCHA_V3_SECRET`。

## turnstileKey

- 类型: `string`
- 必填: 否

Cloudflare Turnstile 的旧版配置。填写公开的网站密钥，并在服务端设置 `TURNSTILE_SECRET`。

## pow

- 类型: `boolean`
- 默认值: `false`

服务端设置 `POW_SECRET` 后，请在客户端配置 `pow: true`。浏览器会在每次匿名发布评论或回复前使用 Web Crypto 求解新的工作量证明，需要 HTTPS 或 localhost。已登录用户和编辑评论时无需计算。请勿将密钥写入客户端代码。

## reaction

- 类型: `boolean | string[]`
- 默认值: `false`

为文章增加表情互动功能，设置为 `true` 提供默认表情，也可以通过设置表情地址数组来自定义表情图片，最大支持 8 个表情。
