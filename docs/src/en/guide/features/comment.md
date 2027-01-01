---
title: Comment Counter
icon: counter
order: 8
---

Waline supports displaying the number of comments separately in the non-comment area.

<!-- more -->

## Automatically Update

You can enable comment counting in the `init` function by setting the `comment` option to `true`.

```html
<script type="module">
  import { init } from 'https://unpkg.com/@waline/client@v4/dist/waline.js';

  init({
    el: '#waline',
    // ...
    comment: true, // enable comment counting
  });
</script>
```

On initialization and whenever `identifier` changes, Waline fills each `.waline-comment-count` element with the current discussion's comment count. Use `data-identifier` to show the count for another discussion. It takes precedence over the deprecated `data-path` attribute.

```html
<span class="waline-comment-count" data-identifier="post:123"></span> comments
```

To use a different CSS selector, pass it as the `comment` option.

::: tip Examples

```html
The current page has <span class="waline-comment-count"></span> comments, the home page has
<span data-identifier="/en/" class="waline-comment-count"></span> comments.
```

The current page has <span class="waline-comment-count" /> comments, the home
page has <span data-identifier="/en/" class="waline-comment-count" /> comments.

:::

## Manual Update

Besides automatically update via the `init` function, you can manually update the current page's comment count via the `commentCount` API:

```html
<script type="module">
  import { commentCount } from 'https://unpkg.com/@waline/client@v4/dist/comment.js';

  commentCount({
    serverURL: '<YOUR_SERVER_URL>',
    identifier: 'post:123',

    // optional, for custom selectors, defaults to `'.waline-comment-count'`
    // selector: '.waline-comment-count',
  });
</script>
```

::: info Aborting

Since the comment count fetch is an asynchronous network operation, you may need to cancel an ongoing comment count update operation in certain circumstances.

`commentCount` returns a function that can be called to cancel the update:

```js
const abort = commentCount({
  serverURL: '<YOUR_SERVER_URL>',
  identifier: 'post:123',
});

// After 500ms, if the network request has not been completed, cancel this operation
setTimeout(() => abort(), 500);
```

:::

## Import Counter Only

Sometimes, you may want to display the comment count of some pages in the article list or homepage, but do not want to load the entire Waline. At this point you can use a Gzip < 1KB `comment` module:

```html
<script type="module">
  import { commentCount } from 'https://unpkg.com/@waline/client@v4/dist/comment.js';

  commentCount({
    serverURL: '<YOUR_SERVER_URL>',
    identifier: 'post:123',

    // optional, for custom selectors, defaults to `'.waline-comment-count'`
    // selector: '.waline-comment-count',
  });
</script>
```

<script setup>
import { walineOptions } from '@source/.vuepress/client.ts'
import { commentCount } from '@waline/client/comment'
import { onMounted } from 'vue'
import { useRoute } from 'vuepress/client'

const { serverURL } = walineOptions
const route = useRoute()

onMounted(() => {
  commentCount({
    serverURL,
    identifier: route.path,
  })
})
</script>
