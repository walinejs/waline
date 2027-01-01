---
title: Pageview Counter
icon: counter
order: 7
---

Waline supports pageview counting.

<!-- more -->

## Using with comment

If you are using Waline's commenting service, you can enable pageview statistics by setting the `pageview` option to `true` during initialization:

```js
Waline.init({
  el: '#waline',
  // ...
  pageview: true, // pageview statistics
});
```

On initialization and whenever `identifier` changes, Waline increments the current page's view count once and displays it in each `.waline-pageview-count` element. Use `data-identifier` to display another page's count without incrementing it. It takes precedence over the deprecated `data-path` attribute.

```html
Pageviews: <span class="waline-pageview-count" data-identifier="post:123"></span>
```

To use a different CSS selector, pass it as the `pageview` option.

::: tip Examples

```html
The current page has been viewed
<span class="waline-pageview-count"></span>
times.
```

The current page has been viewed
<span class="waline-pageview-count" /> times.

:::

## Use Alone

If you only need to use the pageview statistics function, you can import the pageview module provided by Waline, its Gzip size is < 1KB.

```html
<ul>
  <li>
    Current page views:
    <span class="waline-pageview-count"></span>
  </li>
  <li>
    Page Views:
    <span class="waline-pageview-count" data-identifier="/"></span>
  </li>
</ul>
<script type="module">
  import { pageviewCount } from 'https://unpkg.com/@waline/client@v4/dist/pageview.js';

  pageviewCount({
    serverURL: '<YOUR_SERVER_URL>',
    identifier: 'post:123',

    // optional, for custom selectors, defaults to `'.waline-pageview-count'`
    // selector: '.waline-pageview-count',

    // optional, whether to increase the number of visits when fetching, the default is `true`
    // update: true,
  });
</script>
```

- Current pageviews: <span class="waline-pageview-count" />

- Homepage Pageviews: <span class="waline-pageview-count" data-identifier="/" />

::: info Abort

Since pageview fetching is an asynchronous network operation, you may need to cancel an ongoing pageview update operation under certain circumstances.

`pageviewCount` returns a function that can be called to cancel the update:

```html
<script type="module">
  import { pageviewCount } from 'https://unpkg.com/@waline/client@v4/dist/pageview.js';

  const abort = pageviewCount({
    serverURL: '<YOUR_SERVER_URL>',
    identifier: 'post:123',
  });

  // After 500ms, if the network request has not been completed, cancel this operation
  setTimeout(() => abort(), 500);
</script>
```

:::
