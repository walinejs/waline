# Waline plugin examples

The **formatting** plugin wraps the current selection in Markdown bold markers.
The **panel** plugin adds a copy-link action to each comment and opens a native
dialog with a separate draft and Waline's built-in comment list. Both use the
experimental v1 API and the host's Vue runtime.

## Build and test the packed client

Use Node.js 26.15.1, pnpm 12.30.1 and Google Chrome. From the repository root,
build the packages and copy the examples to an independent npm project. Packing
both packages tests the API and client from the same revision.

```sh
pnpm install --frozen-lockfile
pnpm api:build
pnpm client:build

sandbox=$(mktemp -d)
cp example/plugins/*.css example/plugins/*.mjs example/plugins/*.mts example/plugins/package.json "$sandbox/"
pnpm --dir packages/api pack --pack-destination "$sandbox"
pnpm --dir packages/client pack --pack-destination "$sandbox"
cd "$sandbox"
npm install ./waline-api-*.tgz ./waline-client-*.tgz
npm test
```

The test type-checks and builds the plugins, then runs Chrome headlessly with
Slim ESM, Full ESM, UMD and a directly mounted Vue component. Playwright mocks
the comment API, sign-in and clipboard. It checks Markdown editing, posting,
replying, editing, liking, deleting, copying a link, draft recovery, language changes
and an external editor's theme and text direction.

Each output line lists a file, its byte length and its gzip byte length
(`node:zlib` defaults). To estimate transfer size, add the selected plugin's
JavaScript and CSS to the corresponding client assets. Slim and component
sizes exclude dependencies supplied by the host application.

## Use the built plugins

`npm run build` creates independent ESM, UMD and CSS files under `dist/`.
Import the plugins and styles you want.

```js
import { init } from '@waline/client';
import '@waline/client/style';

import { formatting } from './dist/formatting.js';

import './dist/formatting.css';
import { panel } from './dist/panel.js';

import './dist/panel.css';

init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  plugins: [formatting(), panel()],
  locale: { plugins: { formatting: { bold: 'Make bold' } } },
});
```

For a script-tag site, load Waline's CSS and UMD script, followed by
`formatting.css`, `panel.css`, `formatting.umd.js` and `panel.umd.js`.
The scripts register globals for the factories. Vue is bundled with Waline.

```js
Waline.init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  plugins: [WalineFormatting.formatting(), WalinePanel.panel()],
});
```
