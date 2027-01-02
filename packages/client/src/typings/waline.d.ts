import type { WalineCaptchaOptions } from '@waline/api/captcha';

import type { WalineAnnotation } from '../annotation/index.js';
import type { WalinePlugin } from '../plugin/types.js';
import type {
  WalineCommentSorting,
  WalineEmojiInfo,
  WalineEmojiPresets,
  WalineHighlighter,
  WalineImageUploader,
  WalineLoginStatus,
  WalineMeta,
  WalineSearchOptions,
  WalineTeXRenderer,
} from './base.js';
import type { WalineLocale } from './locale.js';

export interface WalineIdentifierOptions {
  /**
   * 站点内唯一且稳定的讨论标识，例如 `post:123`。
   *
   * A stable discussion identifier unique within the site, such as `post:123`.
   *
   * @default window.location.pathname
   */
  identifier?: string;

  /** @deprecated Use `identifier` instead. Ignored when `identifier` is set. */
  path?: string;
}

export interface WalineProps extends WalineIdentifierOptions {
  /** Experimental v1 plugins, registered once per mounted comment section. */
  plugins?: readonly WalinePlugin[];

  /** Optional annotation plugin from @waline/client/annotation. */
  annotation?: WalineAnnotation | false;

  /**
   * Waline 的服务端地址
   *
   * Waline server address url
   */
  serverURL: string;

  /** Public site identifier. Omit to use the default site. */
  site_id?: string;

  page?: {
    /**
     * 讨论所在页面的完整网址，默认使用 canonical 链接或当前页面地址。
     *
     * Absolute page URL. Defaults to the canonical URL or current page address.
     */
    url?: string;

    /**
     * 讨论所在页面的标题，默认使用 document.title。
     *
     * Page title. Defaults to document.title.
     */
    title?: string;
  };

  /**
   * 评论者相关属性
   *
   * `Meta` 可选值: `'nick'`, `'mail'`, `'link'`
   *
   * Reviewer attributes.
   *
   * Optional values for `Meta`: `'nick'`, `'mail'`, `'link'`
   *
   * @default ['nick', 'mail', 'link']
   */
  meta?: WalineMeta[];

  /**
   * 设置**必填项**，默认昵称为匿名
   *
   * Set required fields, default anonymous with nickname
   *
   * @default [ ]
   */
  requiredMeta?: WalineMeta[];

  /**
   * 评论字数限制。填入单个数字时为最大字数限制
   *
   * 设置为 `0` 时无限制
   *
   * Comment word s limit. When a single number is filled in, it 's the maximum number of comment
   * words.
   *
   * No limit when set to `0`.
   *
   * @default 0
   */
  wordLimit?: number | [number, number];

  /**
   * 评论列表分页，每页条数
   *
   * Number of pages per page
   *
   * @default 10
   */
  pageSize?: number;

  /**
   * Waline 显示语言
   *
   * 可选值:
   *
   * - `'zh'`
   * - `'zh-cn'`
   * - `'zh-CN'`
   * - `'zh-tw'`
   * - `'zh-TW'`
   * - `'en'`
   * - `'en-US'`
   * - `'en-us'`
   * - `'jp'`
   * - `'jp-jp'`
   * - `'jp-JP'`
   * - `'pt-br'`
   * - `'pt-BR'`
   * - `'ru'`
   * - `'ru-ru'`
   * - `'ru-RU'`
   * - `'fr-FR'`
   * - `'fr'`
   *
   * Display language for waline
   *
   * Optional value:
   *
   * - `'zh'`
   * - `'zh-cn'`
   * - `'zh-CN'`
   * - `'zh-tw'`
   * - `'zh-TW'`
   * - `'en'`
   * - `'en-US'`
   * - `'en-us'`
   * - `'jp'`
   * - `'jp-jp'`
   * - `'jp-JP'`
   * - `'pt-br'`
   * - `'pt-BR'`
   * - `'ru'`
   * - `'ru-ru'`
   * - `'ru-RU'`
   * - `'fr-FR'`
   * - `'fr'`
   *
   * @default navigator.language
   */
  lang?: string;

  /**
   * 自定义 waline 语言显示
   *
   * @see [自定义语言](https://waline.js.org/guide/features/i18n.html)
   *
   * Custom display language in waline
   * @see [I18n](https://waline.js.org/en/guide/features/i18n.html)
   */
  locale?: Partial<WalineLocale> & { plugins?: Record<string, Record<string, string>> };

  /**
   * 评论列表排序方式
   *
   * Sorting method for comment list
   *
   * @default 'latest'
   */
  commentSorting?: WalineCommentSorting;

  /**
   * 是否启用暗黑模式适配
   *
   * 设置 `'auto'` 会根据设备暗黑模式自适应。填入 CSS 选择器会在对应选择器生效时启用夜间模式。
   *
   * Whether to enable darkmode support
   *
   * Setting `'auto'` will display darkmode due to device settings. Filling in CSS selector will
   * enable darkmode only when the selector match waline ancestor nodes.
   */
  dark?: string | boolean;

  /**
   * 登录模式状态，可选值:
   *
   * - `'enable'`: 启用登录 (默认)
   * - `'disable'`: 禁用登录，用户只能填写信息评论
   * - `'force'`: 强制登录，用户必须注册并登录才可发布评论
   *
   * Login mode status, optional values:
   *
   * - `'enable'`: enable login (default)
   * - `'disable'`: Login is disabled, users should fill in information to comment
   * - `'force'`: Forced login, users must login to comment
   *
   * @default 'enable'
   */
  login?: WalineLoginStatus;

  /**
   * 是否在页脚隐藏版权信息
   *
   * 为了支持 Waline，我们强烈建议你开启它
   *
   * Whether hide copyright in footer
   *
   * We strongly recommended you to keep it on to support waline
   */
  noCopyright?: boolean;

  /**
   * 是否隐藏 RSS 订阅入口
   *
   * Whether to hide RSS subscription links
   *
   * @default false
   */
  noRss?: boolean;

  /**
   * 匿名评论验证码配置，优先于旧版验证码选项。
   *
   * CAPTCHA for anonymous comments. Takes precedence over the legacy keys.
   */
  captcha?: WalineCaptchaOptions;

  /**
   * Recaptcha v3 客户端 key
   *
   * Recaptcha v3 client key
   */
  recaptchaV3Key?: string;

  /**
   * Turnstile 客户端 key
   *
   * Turnstile client key
   */
  turnstileKey?: string;

  /** Enable proof of work for anonymous comments. Requires POW_SECRET on the server. */
  pow?: boolean;

  /**
   * 文章反应
   *
   * Article reaction
   *
   * @default false
   */
  reaction?: string[] | boolean;

  /**
   * 设置表情包
   *
   * Set Emojis
   *
   * @default ['//unpkg.com/@waline/emojis@1.1.0/weibo']
   */
  emoji?: (WalineEmojiInfo | WalineEmojiPresets)[];

  /**
   * 设置搜索功能
   *
   * Customize Search feature
   */
  search?: WalineSearchOptions | boolean;

  /**
   * 代码块高亮器
   *
   * Code fence highlighter
   */

  highlighter?: WalineHighlighter;

  /**
   * 自定义图片上传方法，方便更好的存储图片
   *
   * 方法执行时会将图片对象传入。
   *
   * Custom image upload callback to manage picture by yourself.
   *
   * We will pass a picture file object when execute it.
   */

  imageUploader?: WalineImageUploader;

  /**
   * 自定义数学公式处理方法，用于预览。
   *
   * Custom math formula parse callback for preview.
   */
  texRenderer?: WalineTeXRenderer;
}
