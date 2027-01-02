---
title: Client plugins
icon: api
order: 11
---

Use a plugin to add **Bold** to the Markdown toolbar or **Copy link** to each comment. You choose the plugins for each comment section. Waline handles sign-in, CAPTCHA, word limits and comment actions.

<!-- more -->

::: warning Experimental API

Waline currently supports only `apiVersion: 1`. Plugins run alongside site scripts without a sandbox. Install only plugins you trust. The server must still validate data and permissions independently.

:::

## Add a Bold button

Save the plugin as `formatting.ts`. Import the type from `@waline/client/plugin` and render the button with the Vue functions in `ctx.runtime`. Each button acts on its own editor, including when readers reply or edit a comment.

```ts
import type { WalinePlugin } from '@waline/client/plugin';

export function formatting(): WalinePlugin {
  return {
    name: 'formatting',
    apiVersion: 1,
    locales: {
      en: { bold: 'Bold' },
      fr: { bold: 'Gras' },
    },
    setup(ctx) {
      const { h } = ctx.runtime;

      return {
        slots: {
          'editor.toolbar': ({ editor, enabled }) =>
            h(
              'button',
              {
                type: 'button',
                disabled: !enabled,
                onClick: () => editor.wrapSelection('**', '**'),
              },
              ctx.t('bold'),
            ),
        },
      };
    },
  };
}
```

Pass the plugin in the [`plugins`](../../reference/client/props.md#plugins) array when you initialize Waline. You can override a single label for your site.

```ts
import { init } from '@waline/client';

import '@waline/client/waline.css';

import { formatting } from './formatting.js';

const waline = init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  identifier: 'post:123',
  plugins: [formatting()],
  locale: {
    plugins: {
      formatting: { bold: 'Make bold' },
    },
  },
});
```

Select `hello` and click **Make bold**. The editor now contains `**hello**`. The word count updates along with the preview if it is open.

## Choose a client entry point

The same plugin can use all four builds. Waline supplies `h`, `ref` and `computed` through `ctx.runtime`. The `@waline/client/plugin` entry exports only types, so use `import type`.

| Entry point   | Integration                                                                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slim ESM      | Import `init` from `@waline/client`. Share the application's Vue installation.                                                                                                           |
| Full ESM      | Import `init` from `@waline/client/full`. Waline bundles Vue.                                                                                                                            |
| UMD           | Load `waline.umd.js` followed by the example's `formatting.umd.js`. Pass `plugins: [WalineFormatting.formatting()]` to `Waline.init()`. No global `Vue` is required.                     |
| Vue component | Import `Waline` from `@waline/client/component` and bind `:plugins="plugins"` on the component. Configure the bundler to resolve a single copy of Vue for the component and application. |

Use render functions for compatibility across builds. Compiled Vue single-file components can import template helpers directly, and UMD plugins cannot assume those imports resolve to Waline's bundled Vue. See [formatting.mts](https://github.com/walinejs/waline/blob/feat/next/example/plugins/formatting.mts) and the [build script](https://github.com/walinejs/waline/blob/feat/next/example/plugins/build.mjs) for an example that ships separate ESM, UMD and CSS files.

## Register and render a plugin

Before fetching comments, Waline calls each plugin's synchronous `setup(ctx)` once, in array order. You can reuse a definition across comment sections. Keep mutable state inside `setup` to give each instance its own state. Waline keeps the first plugin with a given name and skips incompatible versions, failed setups and setups that return a promise. The console identifies each conflicting or skipped plugin.

Return render functions in the `slots` field of the setup result. Several plugins can contribute to one slot in registration order. If one fails to render, the other plugins and built-in controls stay available.

| Slot                                                        | Render function arguments                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `root.before`, `root.after`                                 | `{ page, summary }`. The summary includes the comment count `count`, `currentPage` and `totalPages`.               |
| `root.overlay`                                              | `{ mount, editor }`. The root element of the comment section and this plugin's `ctx.editor`.                       |
| `editor.beforeInput`, `editor.afterInput`, `editor.toolbar` | `{ editor, operation, enabled }`. The operation is `post`, `reply` or `edit`.                                      |
| `comment.beforeContent`, `comment.afterContent`             | `{ comment, rootId }`. The read-only comment and the ID of the root comment in the thread.                         |
| `comment.actions`                                           | `{ comment, rootId, actions }`. Boolean flags for `reply`, `like`, `edit` and `delete` indicate available actions. |

In editor slots, call `editor.insertText(text)`, `editor.wrapSelection(before, after)` or `editor.focus()`. Disable your controls when `enabled` is false. Use the editor supplied to the current slot each time readers switch editors.

## Reuse the comment list and editor

The read-only `ctx.page` exposes `serverURL`, `site_id`, `identifier`, the original language tag `lang` and `signal`. The viewer object `ctx.viewer` exposes only `signedIn`, `canPost` and `canModerate`. Plugins can check these flags without receiving access tokens or full user profiles.

Read `ctx.comments.list` for the loaded root comments and their replies. This list is read-only. Use `await ctx.comments.refresh()` to reload the first page as the current viewer. To display a subset in a panel, return `ctx.runtime.h(ctx.components.CommentList, { comments: ctx.comments.list.slice(0, 3) })` from a render function. Waline matches IDs to loaded records and renders its built-in cards with reply, like, edit and delete actions.

Once the target `HTMLElement` is mounted, open the editor with `const session = ctx.editor.open({ target, draftKey: 'discussion' })`. Use `session.focus()` to focus the editor and `session.close()` before removing the target. Each instance supports one active editing session. Closing an older session leaves the current one intact.

Waline keeps panel drafts in memory, scoped by comment section, site and discussion, plugin name and `draftKey`. Reopen a panel with the same key to restore the draft. Changing accounts or destroying the instance clears these drafts. Private panel state and draft keys stay out of comment requests. See [panel.mts](https://github.com/walinejs/waline/blob/feat/next/example/plugins/panel.mts) for a discussion panel and a **Copy link** action.

## Handle submissions and notifications

Return callbacks in the `hooks` field of the setup result. Only `beforeSubmit` can transform or cancel a submission. This plugin trims whitespace and asks readers to replace a template placeholder.

```ts
import type { WalinePlugin } from '@waline/client/plugin';

export const checkTemplate: WalinePlugin = {
  name: 'check-template',
  apiVersion: 1,
  setup() {
    return {
      hooks: {
        beforeSubmit({ text }) {
          if (text.includes('[TODO]')) {
            return { cancel: true, message: 'Please replace [TODO]' };
          }

          return { text: text.trim() };
        },
      },
    };
  },
};
```

Waline awaits each `beforeSubmit({ text, operation, signal })` in registration order. Return `{ text }` to pass new text to the next plugin or `undefined` to keep the current text. Returning `{ cancel: true, message }` or throwing stops submission, shows the reason and preserves the draft. Use the supplied `signal` to cancel asynchronous work.

Waline checks that the final text is nonempty and within the word limit, verifies permissions, then processes emoji, CAPTCHA and the request. Plugins can change only the text. When the response arrives, Waline checks the original discussion and identity and preserves any newer draft.

Waline sends the following read-only notifications without waiting for callbacks to finish. A failed callback leaves other plugins and completed actions intact.

| Callback                              | When it runs                                                                             |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `onMounted()`                         | The comment section has mounted. You can access the DOM.                                 |
| `afterFetch(summary)`                 | The first fetch, a refresh or loading more comments has updated the list and pagination. |
| `afterSubmit({ operation, comment })` | A post, reply or edit has succeeded and updated the comment state.                       |
| `afterDelete(comment)`                | The list has been updated after deletion. The argument is the deleted comment.           |
| `onPageChange(page)`                  | The `identifier`, `site_id` or `serverURL` has changed.                                  |
| `onSessionChange(viewer)`             | The reader has signed in, signed out or switched accounts.                               |

## Navigate and unmount

With plugins enabled, `waline?.update({ lang: 'fr' })` or an update limited to `lang`, `locale` and `dark` preserves the discussion and plugin state. For other updates, pass the discussion ID explicitly, as in `waline?.update({ identifier: 'post:124' })`. For a directly mounted Vue component, update the corresponding props.

When the discussion or identity changes, Waline aborts pending reads, replaces `ctx.page.signal` and notifies plugins. Capture the current signal when you start asynchronous work. Check its `aborted` flag before displaying the result.

Register functions that remove listeners and clear timers with `ctx.onDispose(fn)`. Calling `waline?.destroy()` or unmounting the Vue component aborts the active signal and runs cleanups once in reverse registration order. A failed cleanup does not interrupt the remaining callbacks.

The plugin list is fixed for the lifetime of the instance. To change it, destroy and initialize Waline again or remount the Vue component. The `update()` method excludes `plugins`. Waline skips setup for empty lists, `el: null` and standalone counters.

## Translations and styles

Call `ctx.t('bold')` while rendering to update the label when the language changes. Waline checks `locale.plugins.formatting.bold` first, then the plugin's exact locale and its alias, the base language and its alias, English, and finally the key `bold`. Site overrides apply across languages. Each plugin has its own namespace and can support languages beyond those bundled with Waline. See [locales.mts](https://github.com/walinejs/waline/blob/feat/next/example/plugins/locales.mts).

Load plugin CSS separately with an import such as `import './formatting.css'`. Scope selectors to the plugin's classes and use [Waline CSS variables](../../reference/client/style.md) such as `--waline-theme-color`. Waline's editor inherits the comment section's theme variables and text direction when mounted in an external container.

## Upgrade a plugin

Check the `apiVersion` supported by the target client. Type-check the plugin against the new `@waline/client/plugin` definitions and review release notes for slot and hook changes. Test submission, navigation and teardown with the entry point your site uses before declaring support for a new API version. Existing options such as `imageUploader`, `highlighter` and `texRenderer` remain available.
