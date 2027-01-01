---
title: Import in project
icon: import
order: 2
---

Waline official client provides various versions of files. You can import and use the official client in several ways.

<!-- more -->

## NPM Packages

Waline official client has been released to [npm](https://www.npmjs.com/package/@waline/client) via `@waline/client`, you can install it with the following command:

::: code-tabs#shell

@tab pnpm

```bash
pnpm add -D @waline/client
```

@tab npm

```bash
npm i -D @waline/client
```

@tab yarn

```bash
yarn add -D @waline/client
```

:::

For the modules exported by `@waline/client`, see [Client Reference → Files](../../reference/client/file.md).

## Import in Normal Project

Here is an example of importing and using `@waline/client` in a normal website project.

::: code-tabs#lang

@tab TS

```ts
import { init } from '@waline/client';
import '@waline/client/style';

init({
  el: '#waline',
  // ...
});
```

@tab JS

```js
import { init } from '@waline/client';
import '@waline/client/style';

init({
  el: '#waline',
  // ...
});
```

:::

## Import in Vue Project

Since `@waline/client` itself is based on Vue3, we directly export a responsive Vue component.

All properties of components are reactive, you can find all supported properties in [Client Reference → Component Props](../../reference/client/props.md).

::: details Demo

```vue
<template>
  <Waline :serverURL="serverURL" :identifier="identifier" />
</template>
<script setup>
import { Waline } from '@waline/client/component';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import '@waline/client/style';

const serverURL = 'https://waline.vercel.app';
const route = useRoute();
const identifier = computed(() => route.path);
</script>
```

When the route changes, the reactive `identifier` updates and Waline loads the comments for the new route.

:::

## Import in React project

With a simple wrapper, you can turn Waline into a React component:

```tsx
import { type WalineInstance, type WalineInitOptions, init } from '@waline/client';
import React, { useEffect, useRef } from 'react';
import '@waline/client/style';

export type WalineOptions = Omit<WalineInitOptions, 'el'> & { identifier: string };

export const Waline = (props: WalineOptions) => {
  const walineInstanceRef = useRef<WalineInstance | null>(null);
  const containerRef = React.createRef<HTMLDivElement>();

  useEffect(() => {
    walineInstanceRef.current = init({
      ...props,
      el: containerRef.current,
    });

    return () => walineInstanceRef.current?.destroy();
  }, []);

  useEffect(() => {
    walineInstanceRef.current?.update(props);
  }, [props]);

  return <div ref={containerRef} />;
};
```
