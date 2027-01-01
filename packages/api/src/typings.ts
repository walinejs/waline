export type WalineCommentStatus = 'approved' | 'waiting' | 'spam';

export type WalineUserType = 'administrator' | 'guest';

/** Text positions are UTF-16 offsets into the article's eligible text nodes. */
export type WalineCommentAnchor =
  | {
      version: 1;
      quote: {
        exact: string;
        prefix: string;
        suffix: string;
        /** UTF-16 offsets in exact where selected images appeared, in document order. */
        images?: number[];
      };
      position: { start: number; end: number };
    }
  | {
      version: 1;
      image: { src: string; alt: string };
    }
  | {
      version: 2;
      image: {
        src: string;
        alt: string;
        width: number;
        height: number;
        rect: { x: number; y: number; width: number; height: number };
      };
    };

/** An identifier remains stable when the page URL or title changes. */
export interface WalineThread {
  identifier?: string;
  /** Legacy discussion key. */
  path: string;
  url?: string;
  title?: string;
}

export type WalineCommentData = (
  | { identifier: string; url?: string }
  | { identifier?: undefined; url: string }
) & {
  /** Optional page metadata for this discussion. */
  thread?: Pick<WalineThread, 'url' | 'title'>;

  /** Optional selection for a root comment. */
  anchor?: WalineCommentAnchor;

  /** User Nickname */
  nick: string;

  /** User email */
  mail?: string;

  /** User link */
  link?: string;

  /** Content of comment */
  comment: string;

  /** User Agent */
  ua: string;

  /**
   * Parent comment id
   *
   * Only available when replying comment
   */

  pid?: string | number;

  /**
   * Root comment id
   *
   * Only available when replying comment
   */
  rid?: string | number;

  /**
   * User id being at
   *
   * Only available when replying comment
   */
  at?: string;

  /** Single-use token from the configured CAPTCHA provider. */
  captcha?: string;

  /** Legacy reCAPTCHA v3 token */
  recaptchaV3?: string;

  /** Legacy Turnstile token */
  turnstile?: string;

  /** Proof of work for anonymous comments */
  pow?: { salt: string; answer: number; expires: number; signature: string };
};

export interface BaseWalineResponseComment {
  identifier?: string;
  /** Page metadata returned with comments from multiple discussions. */
  thread?: WalineThread;

  /** Resolved deep link, when a page address is available. */
  commentUrl?: string;

  /** Comment ID */
  id: string | number;

  /** Timestamp of the comment */
  time: number;
  inserted_at?: string;

  /** Content of comment */
  comment: string;

  /**
   * Original comment content
   *
   * 原始评论内容
   */
  orig: string;

  /**
   * Comment like number
   *
   * 评论喜欢数
   */
  like: number;

  /** User Nickname */
  nick: string;

  /** User link */
  link: string;

  /** User avatar */
  avatar: string;

  /**
   * User type
   *
   * Only available with logged in user 用户类型
   *
   * 仅在登录用户时可用
   */
  type?: WalineUserType;

  /**
   * User ID
   *
   * Only available with logged in user 用户 ID
   *
   * 仅在登录用户时可用
   */
  // FIXME: Rename it to `userId`
  user_id?: string | number;

  /**
   * User location
   *
   * Not available with `DISABLE_REGION=true` 用户位置
   *
   * `DISABLE_REGION=true` 时不可用
   */
  addr?: string;

  /**
   * Raw User-Agent, available only to administrators.
   *
   * 原始 UA，仅管理员可见。
   */
  ua?: string;

  /**
   * Browser derived from the User-Agent. With `DISABLE_USERAGENT=true`, only administrators receive
   * this field.
   *
   * 从 UA 解析出的浏览器。设置 `DISABLE_USERAGENT=true` 时仅管理员可见。
   */
  browser?: string;

  /**
   * Operating system derived from the User-Agent. With `DISABLE_USERAGENT=true`, only
   * administrators receive this field.
   *
   * 从 UA 解析出的操作系统。设置 `DISABLE_USERAGENT=true` 时仅管理员可见。
   */
  os?: string;

  /**
   * User level
   *
   * Only available when `LEVELS` is set 用户等级
   *
   * 仅在 `LEVELS` 设置时可用
   */
  level?: number;

  /**
   * User label
   *
   * 用户标签
   */
  label?: string;

  /**
   * Comment status
   *
   * For administrators, `approved` `spam` `waiting` can be get, for others, the only value is
   * `approved` 评论状态
   *
   * 管理员可获得 `approved`、`spam` 和 `waiting`，其他用户只能获得 `approved`
   */
  status?: WalineCommentStatus;
}

export interface WalineChildComment extends BaseWalineResponseComment {
  /** Parent comment id */

  pid: string | number;

  /** Root comment id */
  rid: string | number;

  /** User id being at */
  at?: string;

  /** Reply user information */
  reply_user?: {
    nick: string;
    link: string;
    avatar: string;
  };
}

export interface WalineRootComment extends BaseWalineResponseComment {
  anchor?: WalineCommentAnchor;

  /**
   * Whether the comment is sticky
   *
   * 是否置顶
   */
  sticky: boolean;

  /**
   * Child comments
   *
   * 子评论
   */
  children: WalineChildComment[];
}

export type WalineComment = WalineRootComment | WalineChildComment;
