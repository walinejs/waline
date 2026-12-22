---
title: 划词评论
icon: format
order: 9
---

读者可以选中正文或代码片段，点击「写评论」发起讨论。划词评论也会出现在文章评论区，沿用现有的登录、回复和审核设置。

<!-- more -->

## 启用插件

划词评论默认关闭。升级 `@waline/client` 后，在正文和评论容器都已挂载时初始化插件。将 `root` 指向文章正文，将 `el` 指向独立的评论容器。

```js
import { init } from '@waline/client';
import { annotation } from '@waline/client/annotation';
import '@waline/client/style';

const waline = init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  annotation: annotation({
    root: '.article-content',
    exclude: ['.katex', '.mermaid'],
    images: false,
    imageRegions: false,
    display: 'badge',
    storage: 'auto',
  }),
});
```

| 选项           | 默认值    | 说明                                                                                          |
| -------------- | --------- | --------------------------------------------------------------------------------------------- |
| `root`         | 必填      | 正文容器的 CSS 选择器或 `HTMLElement`。                                                       |
| `exclude`      | `[]`      | 额外排除的 CSS 选择器列表。插件已跳过评论区、表单、脚本等内容。                               |
| `images`       | `false`   | 设为 `true` 后，点击可唯一定位且不在链接内的图片即可评论。                                    |
| `imageRegions` | `false`   | 和 `images: true` 一起使用。原生服务端声明支持时，可在图片上框选区域评论。                    |
| `display`      | `'badge'` | 在划词右上角用数字角标显示评论总数（含回复）。设为 `'popover'` 可隐藏角标，点击划线打开讨论。 |
| `storage`      | `'auto'`  | 可选 `'auto'`、`'native'` 或 `'markdown'`，详见下方存储说明。                                 |

::: warning 只在公开内容上启用

提交时会保存所选原文及其前后文。以 UTF-16 代码单元计，选区最多 1000，前后文各最多 32。图片评论会保存图片完整 URL 和替代文本（`alt`）。评论公开后，读者可以读取这些数据。请用 `exclude` 排除私人内容和带临时访问凭据的图片。

:::

## 图片区域评论

点击符合条件的图片，选「框选评论」。拖出矩形或依次点选两个角，提交后重新打开讨论即可看到这个框。短暂进入框选模式不会改变图片原有的导航；退出后照常滚动页面。键盘可以用方向键和回车操作已打开的框选层。

目前只对能唯一定位、未放进链接、不使用 `picture` 或不同响应式源的公开图片提供框选，支持 `object-fit: fill` 和 `contain`，不对裁剪图画框。建议为不同构图使用不同的图片 URL；同 URL、同比例的图片替换不能自动识别。旧服务端或 Markdown 兼容模式仍提供原有的整图评论。新旧锚点使用同一个字段，不需要为矩形再迁移表。

正文选区同时含有文字和图片时，讨论引用里用 `[图片]` 占位，不需要额外加载缩略图。

## 存储与升级

推荐升级服务端并使用原生存储。Waline 将锚点保存在根评论的 `anchor` 字段，按文章路径分页读取锚点。即使评论尚未翻到对应页，正文也会显示划线。点击划线时，插件通过 `GET /api/comment?path=/article&ids=101,102,103` 批量获取尚未加载的根评论及其可见回复，每次最多查询 100 个 ID。

- **MySQL、TiDB、PostgreSQL、SQLite** 使用新版初始化文件建库时已包含该字段。已有数据库缺少该字段时，按实际表前缀修改并执行一次 `ALTER TABLE wl_Comment ADD COLUMN anchor TEXT;`。
- **Cloudflare D1** 使用 Wrangler 应用 `@waline/worker/migrations` 下的待执行迁移，包括 `0003_comment_anchor.sql`。
- **MongoDB、CloudBase、LeanCloud 和 GitHub CSV** 升级服务端即可，无需执行 SQL。

`'native'` 要求服务端支持锚点接口。`'auto'` 优先使用原生存储，仅当旧服务端成功返回普通评论列表时才切换到 Markdown 兼容模式。网络或数据库错误不会触发切换。

若旧服务端拒绝锚点请求，可显式指定 `'markdown'`。该模式将锚点编码到评论开头的 Markdown 引用链接中，并分页读取当前文章的全部可见评论。评论较多时会增加请求量。升级服务端不会自动转换旧引用，若要找全旧划线，请继续使用 `'markdown'`。

## 阅读与维护讨论

点击划线或数字角标即可查看同一处原文的全部讨论。用面板顶部的输入框可以直接发表新评论，无需重新划词。点击某条评论的「回复」可参与该条讨论。面板和页面评论区可以同时输入，各自保留草稿。

面板展开时，可以继续选择其他文字。点击「写评论」后，面板会切换到新选区并显示该处已有的讨论。

划线部分重叠时，可在面板中切换选区。移动端会从屏幕底部打开面板。复制「讨论链接」即可分享 `#waline-annotation-<objectId>` 指向的讨论。

文章修改后，插件会根据原文和上下文重新定位。无法确认位置时，评论区仍会保留引用。对于原生存储的划词评论，登录后的原作者或管理员可以打开讨论，点击「重新定位」，再选择新位置并确认。

## 单页应用

切换文章后，等新正文挂载完成再调用 `waline?.update({ path: window.location.pathname })`。如果 `root` 传入的是已被替换的 DOM 元素，请在更新时传入指向新元素的 `annotation` 配置。卸载评论区时调用 `waline?.destroy()` 清理划线和事件监听。
