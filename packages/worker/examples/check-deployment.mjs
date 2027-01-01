/* oxlint-disable import/no-nodejs-modules -- This script checks a deployed demo from Node.js. */
import assert from 'node:assert/strict';

import { verifyDemo } from './smoke-flow.mjs';

const [input, ...flags] = process.argv.slice(2);
assert.ok(
  flags.every((flag) => ['--fresh-demo', '--mathjax'].includes(flag)),
  'Unknown check option.',
);
const freshDemo = flags.includes('--fresh-demo');
const mathjax = flags.includes('--mathjax');
assert.ok(!mathjax || freshDemo, '--mathjax requires --fresh-demo.');
assert.ok(input, 'Pass the URL of a deployed Waline demo.');
const base = new URL(input);
assert.ok(['http:', 'https:'].includes(base.protocol), 'Use an HTTP or HTTPS demo URL.');

const request = async (path) => {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(15_000) });
  assert.equal(response.status, 200, `${path} returned HTTP ${response.status}`);

  return response;
};

const page = await request('/');
assert.match(await page.text(), /id="waline"/u);
const admin = await request('/ui/');
assert.match(await admin.text(), /Waline Management System/u);

const path = '/__waline_deployment_check__';
const comments = await request(
  `/api/comment?identifier=${encodeURIComponent(path)}&sortBy=like_desc`,
);
const listed = await comments.json();
assert.equal(listed.errno, 0, JSON.stringify(listed));
assert.ok(Array.isArray(listed.data?.data), 'Comment list does not contain an array.');

const counters = await request(`/api/thread?identifier=${encodeURIComponent(path)}&type=time`);
const counted = await counters.json();
assert.equal(counted.errno, 0, JSON.stringify(counted));
assert.equal(typeof counted.data?.[0]?.time, 'number');

if (freshDemo) {
  await verifyDemo(
    (route, init) =>
      fetch(new URL(route, base), {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      }),
    { mathjax },
  );
}
