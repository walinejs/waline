---
title: 浏览量统计
icon: counter
order: 7
---

Waline 支持浏览量统计。

<!-- more -->

## 和评论一起使用

如果你正在使用 Waline 的评论服务，你可以在初始化时设置 `pageview` 选项为 `true` 来开启浏览量统计功能:

```html
<div id="article-info">
  <!-- ... -->
  阅读量: <span class="waline-pageview-count"></span>
  <!-- ... -->
</div>
<!-- 文章内容 -->
<div id="waline"></div>
<script type="module">
  import { init } from 'https://unpkg.com/@waline/client@v3/dist/waline.js';

  init({
    el: '#waline',
    // ...
    pageview: true, // 浏览量统计
  });
</script>
```

初始化或更改 `identifier` 时，Waline 会将当前页的浏览量增加一次，并将结果填入每个 `.waline-pageview-count` 元素。要显示其他页面的浏览量且不增加其计数，请在元素上设置 `data-identifier`，它优先于已弃用的 `data-path` 属性。

```html
阅读量: <span class="waline-pageview-count" data-identifier="post:123"></span>
```

你也可以将 `pageview` 设为自定义的 CSS 选择器。

::: tip 例子

```html
当前页阅读量为: <span class="waline-pageview-count"></span>
```

当前页阅读量为:
<span class="waline-pageview-count" />

:::

## 单独使用

如果你只需要使用浏览量统计功能，你可以导入 Waline 提供的 pageview 模块，它的 Gzip 大小 < 1KB。

```html
<ul>
  <li>
    当前页面浏览量:
    <span class="waline-pageview-count"></span>
  </li>
  <li>
    主页浏览量:
    <span class="waline-pageview-count" data-identifier="/"></span>
  </li>
</ul>
<script type="module">
  import { pageviewCount } from 'https://unpkg.com/@waline/client@v3/dist/pageview.js';

  pageviewCount({
    serverURL: '<YOUR_SERVER_URL>',
    identifier: 'post:123',

    // 可选的，用于自定选择器，默认为 `'.waline-pageview-count'`
    // selector: '.waline-pageview-count',

    // 可选的，是否在获取时增加访问量，默认为 `true`
    // update: true,
  });
</script>
```

- 当前页面浏览量: <span class="waline-pageview-count" />

- 主页浏览量: <span class="waline-pageview-count" data-identifier="/" />

::: info 中途取消

由于浏览量获取是一个异步网络操作，你可能需要在特定情况下取消正在执行的浏览量更新操作。

`pageviewCount` 会返回一个函数，调用后即可取消此次更新:

```html
<script type="module">
  import { pageviewCount } from 'https://unpkg.com/@waline/client@v3/dist/pageview.js';

  const abort = pageviewCount({
    serverURL: '<YOUR_SERVER_URL>',
    identifier: 'post:123',
  });

  // 在 500ms 后，如果网络请求仍未完成，取消本次操作
  setTimeout(() => abort(), 500);
</script>
```

:::
