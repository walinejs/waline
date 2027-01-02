---
title: Client API
icon: config
---

## Client API

Waline provides three APIs:

- `init`: Initialize Waline

- `commentCount`: Count comments

- `pageviewCount`: Count pageviews

As well as:

- `RecentComment`: Waline recent comments widget

- `UserList`: User List

- `version`: Waline client version

## init

The `init` API accepts a `WalineInitOptions` options and returns a `WalineInstance`.

Type:

```ts
const init: (options: WalineInitOptions) => WalineInstance;
```

Return:

```ts
interface WalineInstance {
  /**
   * Element where Waline is mounted
   *
   * When initialized with `el: null`, it will be `null`
   */
  el: HTMLElement | null;

  /**
   * Update Waline instance
   *
   * With plugins, updates limited to `lang`, `locale` and `dark` keep the discussion. Otherwise,
   * omitting `identifier` and `path` uses `window.location.pathname`.
   */
  update: (newOptions?: Partial<Omit<WalineInitOptions, 'el' | 'plugins'>>) => void;

  /** Unmount and destroy Waline instance */
  destroy: () => void;
}
```

The initialization options accept all [Waline Component Props](props.md), in addition, the following options are added.

### el

- Type: `string | HTMLElement | null`
- Default: `'#waline'`

The DOM element to be mounted on initialization. It must be a valid **CSS selector string** or HTMLElement Object.

If you only want the counter below, set this option to `null`.

### comment

- Type: `boolean | string`
- Default: `false`

Article comment count counter, when filled in a string, it will be used as a CSS selector.

### pageview

- Type: `boolean | string`
- Default: `false`

Pageview counter. When filled in a string, it will be used as a CSS selector.

## commentCount

The `commentCount` function receives the `WalineCommentCountOptions` option and updates the number of article comments on the page, and returns a function `WalineAbort` that can cancel the current operation.

Type:

```ts
const commentCount: (options: WalineCommentCountOptions) => WalineAbort;
```

Options:

```ts
interface WalineCommentCountOptions {
  /** Waline server url */
  serverURL: string;

  /**
   * Comment count CSS selector
   *
   * @default '.waline-comment-count'
   */
  selector?: string;

  /**
   * Default discussion identifier
   *
   * @default window.location.pathname
   */
  identifier?: string;

  /** @deprecated Use identifier instead. */
  path?: string;
}
```

Returns:

```ts
type WalineAbort = (reason?: any) => void;
```

## pageviewCount

The `pageviewCount` function receives the `WalinePageviewCountOptions` option, updates the pageview count on the page, and returns a `WalineAbort` function that can cancel the current operation.

Type:

```ts
const pageviewCount: (options: WalinePageviewCountOptions) => WalineAbort;
```

Options:

```ts
interface WalinePageviewCountOptions {
  /** Waline server url */
  serverURL: string;

  /**
   * Pageview CSS selector
   *
   * @default '.waline-pageview-count'
   */
  selector?: string;

  /**
   * Discussion identifier for the current page
   *
   * @default window.location.pathname
   */
  identifier?: string;

  /** @deprecated Use identifier instead. */
  path?: string;

  /**
   * Whether to increment the current page’s view count
   *
   * @default true
   */
  update?: boolean;
}
```

Returns:

```ts
type WalineAbort = (reason?: any) => void;
```

## Widgets

### Star

Pass the same [`identifier`](props.md#identifier) to `Star` and `init` to associate ratings with the discussion.

```ts
import { Star } from '@waline/client/full';

Star({
  el: '#rating',
  serverURL: 'https://comments.example.com',
  identifier: 'post:123',
});
```

### RecentComments

`RecentComments` is a widget displaying recent comments.

Type:

```ts
const RecentComments: (options: WalineRecentCommentsOptions) => Promise<WalineRecentCommentsResult>;
```

Options:

```ts
interface WalineRecentCommentsOptions {
  /** Waline serverURL */
  serverURL: string;

  /** Fetch number of latest comments */
  count: number;

  /** Element to be mounted */
  el?: string | HTMLElement;
}
```

Returns:

```ts
interface WalineRecentCommentsResult {
  /** Comment Data */
  comments: RecentCommentData[];

  /** Umount widget */
  destroy: () => void;
}
```

### UserList

`UserList` is a widget that displays user interaction leader boards or comment walls.

Type:

```ts
const RecentComments: (options: WalineRecentCommentsOptions) => Promise<WalineRecentCommentsResult>;
```

Options:

```ts
interface WalineUserListOptions {
  /** Waline serverURL */
  serverURL: string;

  /** Fetch number of user list */
  count: number;

  /** Element to be mounted */
  el?: string | HTMLElement;

  /**
   * Language of error message
   *
   * @default navigator.language
   */
  lang?: string;

  /**
   * Custom display language in waline
   *
   * @see [I18n](https://waline.js.org/en/guide/features/i18n.html)
   */
  locale?: WalineLocale;

  /** List mode or avatar wall mode */
  mode?: 'list' | 'wall';
}
```

Returns:

```ts
interface WalineUserListResult {
  /** User Data */
  users: WalineUser[];

  /** Umount widget */
  destroy: () => void;
}
```
