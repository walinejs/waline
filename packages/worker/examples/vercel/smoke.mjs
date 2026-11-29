/* oxlint-disable import/no-nodejs-modules -- Assertions run on the local test host. */
import assert from 'node:assert/strict';

import { verifyDemo } from '../smoke-flow.mjs';
import { createLocalEdge } from './local-edge.mjs';

const edge = await createLocalEdge();
const { mathjax } = edge;
try {
  const runtime = edge.createRuntime(mathjax ? 'mathjax' : 'katex');
  if (!mathjax) {
    const misconfigured = await edge.fetch(edge.createRuntime('mathjax'), '/');
    assert.equal(misconfigured.status, 503);
    assert.match(await misconfigured.text(), /excludes MathJax/u);
  }

  const demo = await edge.fetch(runtime, '/');
  assert.equal(demo.status, 200);
  assert.match(await demo.text(), /Waline Worker/u);

  await verifyDemo((path, init) => edge.fetch(runtime, path, init), { mathjax });
} finally {
  edge.close();
}
