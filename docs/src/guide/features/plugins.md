---
title: 客户端插件
icon: api
order: 11
---

用客户端插件给 Markdown 工具栏加一个「加粗」按钮，或在每条评论旁放一个「复制链接」按钮。插件按评论区启用，登录、验证码、字数限制和评论操作仍由 Waline 处理。

<!-- more -->

::: warning 实验性 API

当前仅支持 `apiVersion: 1`。插件和站点脚本在同一页面运行，没有沙盒隔离。请只安装可信插件，服务端仍须独立校验数据和权限。

:::

## 添加加粗按钮

将插件保存为 `formatting.ts`。从 `@waline/client/plugin` 导入类型，用 `ctx.runtime` 提供的 Vue 函数渲染按钮。每次点击都会作用于按钮所属的编辑器，包括回复和编辑已有评论的输入框。

```ts
import type { WalinePlugin } from '@waline/client/plugin';

export function formatting(): WalinePlugin {
  return {
    name: 'formatting',
    apiVersion: 1,
    locales: {
      en: { bold: 'Bold' },
      'zh-CN': { bold: '加粗' },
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

初始化时把插件放入 [`plugins`](../../reference/client/props.md#plugins) 数组。站点可以只替换这个插件的按钮文字。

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
      formatting: { bold: '粗体' },
    },
  },
});
```

选中 `hello`，点击「粗体」，输入框中的内容会变为 `**hello**`，字数和已打开的预览也会更新。

## 选择客户端入口

四种入口共用同一份插件。插件通过 `ctx.runtime` 获取 `h`、`ref` 和 `computed`。`@waline/client/plugin` 只导出类型，请使用 `import type`。

| 入口     | 接入方式                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slim ESM | 从 `@waline/client` 导入 `init`，与应用共用一份 Vue。                                                                                             |
| Full ESM | 从 `@waline/client/full` 导入 `init`，使用 Waline 内置的 Vue。                                                                                    |
| UMD      | 依次加载 `waline.umd.js` 和示例的 `formatting.umd.js`，在 `Waline.init()` 中传入 `plugins: [WalineFormatting.formatting()]`。页面无需全局 `Vue`。 |
| Vue 组件 | 从 `@waline/client/component` 导入 `Waline`，在组件上绑定 `:plugins="plugins"`。让打包工具将组件和应用的 Vue 解析到同一份依赖。                   |

要兼容全部入口，请使用渲染函数。Vue 单文件组件编译出的模板可能自行导入 Vue 辅助函数，UMD 插件无法保证这些函数来自 Waline 内置的 Vue。可参考独立示例 [formatting.mts](https://github.com/walinejs/waline/blob/feat/next/example/plugins/formatting.mts) 和 [构建脚本](https://github.com/walinejs/waline/blob/feat/next/example/plugins/build.mjs) 分别发布 ESM、UMD 和样式文件。

## 注册和渲染

Waline 在首次读取评论前，按数组顺序同步调用每个插件的 `setup(ctx)`。同一份插件定义可以供多个评论区使用。将可变状态放在 `setup` 内，每个实例便有独立的状态。插件重名时保留第一个。版本不兼容、初始化失败或返回 Promise 的插件会被跳过，控制台会显示插件名。

在 `setup` 返回的 `slots` 中声明渲染函数。一个插槽可以有多个插件，按注册顺序显示。某个插件渲染出错时，只停用该处出错的内容。

| 插槽                                                        | 渲染函数参数                                                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `root.before`、`root.after`                                 | `{ page, summary }`，其中 `summary` 包含评论数 `count`、当前页 `currentPage` 和总页数 `totalPages`。     |
| `root.overlay`                                              | `{ mount, editor }`，分别为评论区根元素和当前插件的 `ctx.editor`。                                       |
| `editor.beforeInput`、`editor.afterInput`、`editor.toolbar` | `{ editor, operation, enabled }`。操作类型为新评论 `post`、回复 `reply` 或编辑 `edit`。                  |
| `comment.beforeContent`、`comment.afterContent`             | `{ comment, rootId }`，分别为只读评论和所在讨论的根评论 ID。                                             |
| `comment.actions`                                           | `{ comment, rootId, actions }`。用 `actions` 中的 `reply`、`like`、`edit` 和 `delete` 判断哪些操作可用。 |

编辑器插槽中的 `editor` 可以调用 `insertText(text)`、`wrapSelection(before, after)` 和 `focus()`。当 `enabled` 为 `false` 时，禁用对应按钮。请使用当前插槽的参数，切换输入框后不要复用旧编辑器。

## 复用评论列表和编辑器

`ctx.page` 提供只读的 `serverURL`、`site_id`、`identifier`、原始语言标签 `lang` 和 `signal`。`ctx.viewer` 只提供登录状态 `signedIn`、发言权限 `canPost` 和管理权限 `canModerate`。插件无需获取登录令牌或完整用户资料。

`ctx.comments.list` 是已加载的只读根评论列表，包含回复。调用 `await ctx.comments.refresh()` 可按当前用户身份重新加载第一页。要在自定义面板中显示其中几条，可以在渲染函数内返回 `ctx.runtime.h(ctx.components.CommentList, { comments: ctx.comments.list.slice(0, 3) })`。Waline 按 ID 匹配已加载的记录，沿用内置卡片的回复、点赞、编辑和删除操作。

面板容器 `target`（`HTMLElement`）挂载后，用 `const session = ctx.editor.open({ target, draftKey: 'discussion' })` 打开编辑器。用 `session.focus()` 聚焦，在移除容器前调用 `session.close()`。每个实例同时只有一个活动编辑会话，旧会话的关闭操作不会影响新会话。

切换面板时，Waline 在内存中按评论区实例、站点和讨论、插件名、`draftKey` 分开保存草稿。重新打开时用相同的键恢复草稿。切换账号或销毁实例会清除这些草稿。面板的私有状态和草稿键不会随评论提交。完整的讨论面板和复制链接示例见 [panel.mts](https://github.com/walinejs/waline/blob/feat/next/example/plugins/panel.mts)。

## 处理提交和通知

在 `setup` 返回的 `hooks` 中声明回调。只有 `beforeSubmit` 可以修改提交内容或取消提交。例如，以下插件会去掉首尾空白，并提醒读者替换模板占位符。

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
            return { cancel: true, message: '请替换 [TODO]' };
          }

          return { text: text.trim() };
        },
      },
    };
  },
};
```

Waline 按注册顺序等待每个 `beforeSubmit({ text, operation, signal })`。返回 `{ text }` 会将新文本传给下一个插件，返回 `undefined` 则保留原文。返回 `{ cancel: true, message }` 或抛出错误会停止提交、显示原因并保留草稿。异步操作应使用传入的 `signal` 响应取消。

Waline 检查最终文本是否为空、字数及权限，再处理表情、验证码和提交请求。插件只能修改文本。已发出的请求返回时，Waline 会检查原讨论和登录身份，保留读者后来输入的草稿。

以下通知只供读取。Waline 不等待通知完成，单个回调失败不会影响其他插件或导致重复提交。

| 回调                                  | 调用时机                                             |
| ------------------------------------- | ---------------------------------------------------- |
| `onMounted()`                         | 评论区挂载完成，可以访问 DOM。                       |
| `afterFetch(summary)`                 | 首次加载、刷新或加载更多成功，列表和分页信息已更新。 |
| `afterSubmit({ operation, comment })` | 新评论、回复或编辑成功，评论状态已更新。             |
| `afterDelete(comment)`                | 删除成功，列表已更新。参数为被删除的评论。           |
| `onPageChange(page)`                  | `identifier`、`site_id` 或 `serverURL` 改变。        |
| `onSessionChange(viewer)`             | 登录、退出或切换账号。                               |

## 切换页面和卸载

使用插件时，调用 `waline?.update({ lang: 'fr' })` 或仅修改 `locale`、`dark` 会保留当前讨论和插件状态。其他更新建议显式传入 `identifier`，例如 `waline?.update({ identifier: 'post:124' })`。直接使用 Vue 组件时，更新对应属性即可。

切换讨论或身份后，Waline 会中止尚未完成的读取请求、替换 `ctx.page.signal` 并通知插件。启动异步任务时保存当时的信号，完成时检查它的 `aborted` 属性，避免显示过期结果。

用 `ctx.onDispose(fn)` 登记清理监听器和定时器的函数。调用 `waline?.destroy()` 或卸载 Vue 组件时，Waline 会中止当前信号，并从最后登记的函数开始依次清理，每个函数只执行一次。某个函数失败不会中断其余清理。

插件列表在实例存续期间固定。`update()` 不接受 `plugins`，更换插件时请销毁并重新初始化，或重新挂载 Vue 组件。未配置插件、`el: null` 和独立计数器都不会初始化插件。

## 翻译和样式

在渲染时调用 `ctx.t('bold')`，语言切换后按钮文字会自动更新。Waline 依次查找站点的 `locale.plugins.formatting.bold`、插件的完整语言标签及别名、基础语言及别名、英文，最后返回键名 `bold`。站点配置的标签适用于所有语言。插件可支持 Waline 尚未内置的语言，各插件的同名键互不影响。示例见 [locales.mts](https://github.com/walinejs/waline/blob/feat/next/example/plugins/locales.mts)。

单独加载插件的 CSS，例如 `import './formatting.css'`。用插件自己的类名限定选择器，颜色使用 [Waline 样式变量](../../reference/client/style.md)，如 `--waline-theme-color`。外部容器中的 Waline 编辑器会沿用评论区的主题变量和文字方向。

## 升级插件

升级前请确认插件支持目标客户端的 `apiVersion`。用新版本的 `@waline/client/plugin` 重新检查类型，对照变更记录调整插槽和钩子，再用站点实际采用的入口测试提交、切换讨论和卸载。仅在完成对应版本的适配后修改 `apiVersion`。现有的 `imageUploader`、`highlighter` 和 `texRenderer` 选项可以继续使用。
