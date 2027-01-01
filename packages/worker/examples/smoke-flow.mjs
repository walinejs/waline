/* oxlint-disable import/no-nodejs-modules -- Assertions run in the local test host. */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHmac, randomUUID } from 'node:crypto';

import { hash } from 'bcryptjs';

const verifyDemoPage = async (fetchDemo) => {
  const response = await fetchDemo('/?identifier=/demo&lng=en');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/html/u);
  const html = await response.text();
  assert.match(html, /id="waline"/u);
  assert.match(html, /params\.get\('identifier'\)/u);
  assert.match(html, /params\.get\('lng'\)/u);
};

const verifyReactions = async (request) => {
  const increment = () =>
    request('/api/thread?type=reaction0', { method: 'POST', data: { identifier: '/demo' } });
  const results = await Promise.all(Array.from({ length: 4 }, increment));
  assert.deepEqual(
    results
      .flat()
      .map(({ reaction0 }) => reaction0)
      .toSorted(),
    [1, 2, 3, 4],
  );
  assert.deepEqual(await request('/api/thread?identifier=/demo&type=reaction0'), [
    { reaction0: 4 },
  ]);
};

const verifyCounterTypes = async (request) => {
  const path = '/counter-types';
  const types = ['time', ...Array.from({ length: 9 }, (_, index) => `reaction${index}`)];
  const change = (type, action) =>
    request(`/api/thread?type=${type}`, { method: 'POST', data: { identifier: path, action } });

  assert.deepEqual(await change('time', 'desc'), [0]);
  const increments = await Promise.all(types.map((type) => change(type, 'inc')));
  assert.deepEqual(
    increments,
    types.map((type) => [{ [type]: 1 }]),
  );
  assert.deepEqual(await change('reaction8', 'desc'), [{ reaction8: 0 }]);
  assert.deepEqual(await change('reaction8', 'desc'), [{ reaction8: 0 }]);

  const params = new URLSearchParams([
    ['identifier', path],
    ...types.map((type) => ['type', type]),
  ]);
  const values = Object.fromEntries(types.map((type) => [type, Number(type !== 'reaction8')]));
  assert.deepEqual(await request(`/api/thread?${params}`), [values]);
};

const totp = (secret) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = Array.from(secret, (symbol) =>
    alphabet.indexOf(symbol).toString(2).padStart(5, '0'),
  ).join('');
  const bytes = Buffer.from(
    (bits.match(/[01]{8}/gu) ?? []).map((byte) => Number.parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  const timeStep = Math.floor(Date.now() / 30_000);
  counter.writeBigUInt64BE(BigInt(timeStep));
  const digest = createHmac('sha1', bytes).update(counter).digest();
  const offset = digest[19] % 16;
  const value = (digest.readUInt32BE(offset) % 0x80000000) % 1_000_000;

  return String(value).padStart(6, '0');
};

const verifyTwoFactor = async (request, token, credentials) => {
  const { secret, otpauth_url: uri } = await request('/api/token/2fa', { token });
  assert.match(secret, /^[A-Z2-7]{32}$/u);
  assert.equal(new URL(uri).searchParams.get('secret'), secret);

  const code = totp(secret);
  await request('/api/token/2fa', { method: 'POST', token, data: { secret, code } });
  const status = await request(`/api/token/2fa?email=${encodeURIComponent(credentials.email)}`);
  assert.equal(status.enable, true);

  const withoutCode = await request('/api/token', { method: 'POST', data: credentials, raw: true });
  assert.notEqual(withoutCode.errno, 0);
  const login = await request('/api/token', { method: 'POST', data: { ...credentials, code } });
  assert.ok(login.token);
};

const verifyModeration = async (request, adminToken) => {
  const credentials = { email: 'guest@example.test', password: randomUUID() };
  await request('/api/user', { method: 'POST', data: credentials });
  const { token, objectId } = await request('/api/token', { method: 'POST', data: credentials });
  const path = '/moderation';
  const comment = await request('/api/comment', {
    method: 'POST',
    token,
    data: { identifier: path, comment: 'Awaiting review' },
  });
  assert.equal(comment.status, 'waiting');
  const before = await request(`/api/comment?identifier=${path}`);
  assert.equal(before.count, 0);

  await request(`/api/comment/${comment.objectId}`, {
    method: 'PUT',
    token: adminToken,
    data: { status: 'approved' },
  });
  const after = await request(`/api/comment?identifier=${path}`);
  assert.equal(after.count, 1);
  assert.match(after.data[0].comment, /Awaiting review/u);

  await request('/api/user', { method: 'PUT', token, data: { display_name: 'Demo Guest' } });
  const profile = await request('/api/token', { token });
  assert.equal(profile.display_name, 'Demo Guest');
  const users = await request('/api/user?pageSize=10', { token: adminToken });
  assert.ok(
    users.data.some((user) => user.objectId === objectId && user.display_name === 'Demo Guest'),
  );

  await request(`/api/user?id=${objectId}`, { method: 'DELETE', token: adminToken });
  const banned = await request('/api/token', { token });
  assert.equal(banned, undefined);
};

const readFeed = async (fetchDemo, path) => {
  const response = await fetchDemo(path);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /application\/rss\+xml/u);

  return response.text();
};

const verifyFeeds = async (fetchDemo, userId) => {
  const feed = await readFeed(fetchDemo, '/api/comment/rss?identifier=/demo');
  assert.match(feed, /&lt;em&gt;Edited demo comment&lt;\/em&gt;/u);
  assert.match(feed, /Imported reply/u);
  const params = new URLSearchParams({ user_id: userId, count: '1' });
  const replies = await readFeed(fetchDemo, `/comment/rss?${params}`);
  assert.match(replies, /Imported reply/u);
  assert.doesNotMatch(replies, /Edited demo comment/u);
};

const verifySites = async (request, fetchDemo, token, defaultCommentId) => {
  const site = { site_id: 'blog', name: 'Second site', url: 'https://blog.example' };
  await request('/api/site', { method: 'POST', token, data: site });
  const thread = { title: 'Second page', url: 'https://blog.example/page' };
  const comment = await request('/api/comment?site_id=blog', {
    method: 'POST',
    token,
    data: { identifier: '/demo', comment: 'Other site only', thread },
  });
  const other = await request('/api/comment?site_id=blog&identifier=/demo', { token });
  assert.equal(other.count, 1);
  assert.equal(other.data[0].objectId, comment.objectId);
  const denied = await request(`/api/comment/${defaultCommentId}?site_id=blog`, {
    method: 'PUT',
    token,
    data: { like: true },
    raw: true,
  });
  assert.notEqual(denied.errno, 0);

  const reaction = await request('/api/thread?site_id=blog&type=reaction0', {
    method: 'POST',
    data: { identifier: '/demo', type: 'reaction0' },
  });
  assert.deepEqual(reaction, [{ reaction0: 1 }]);
  assert.deepEqual(await request('/api/thread?identifier=/demo&type=reaction0'), [
    { reaction0: 4 },
  ]);
  const feed = await readFeed(fetchDemo, '/api/comment/rss?site_id=blog&identifier=/demo');
  assert.match(feed, /Second site Comments for Second page/u);
  assert.ok(feed.includes(`${thread.url}#${comment.objectId}`));
  assert.doesNotMatch(feed, /Imported reply/u);
};

const verifyDeletion = async (request, { id, replyId, token, fetchDemo }) => {
  await request(`/api/comment/${id}`, { method: 'DELETE', token });
  const afterDelete = await request('/api/comment?identifier=/demo');
  assert.equal(afterDelete.count, 0);
  const afterDeleteBackup = await request('/api/db', { token });
  assert.ok(!afterDeleteBackup.data.Comment.some(({ objectId }) => objectId === replyId));
  const feed = await readFeed(fetchDemo, '/api/comment/rss?identifier=/demo');
  assert.doesNotMatch(feed, /<item>/u);
};

const verifyCommentUpdates = async (request, id, token) => {
  await request(`/api/comment?id=${id}&method=put`, {
    method: 'POST',
    token,
    data: { comment: '*Edited demo comment*' },
  });
  await Promise.all(
    Array.from({ length: 4 }, () =>
      request(`/api/comment/${id}`, {
        method: 'PUT',
        token,
        data: { like: true },
      }),
    ),
  );
  const edited = await request('/api/comment?identifier=/demo&sortBy=like_desc');
  assert.match(edited.data[0].comment, /<em>Edited demo comment<\/em>/u);
  assert.equal(edited.data[0].like, 4);
};

const registerFirstUsers = async (request) => {
  const credentials = ['demo', 'other'].map((name) => ({
    email: `${name}@example.test`,
    password: randomUUID(),
  }));
  await Promise.all(credentials.map((data) => request('/api/user', { method: 'POST', data })));
  const accounts = await Promise.all(
    credentials.map((data) => request('/api/token', { method: 'POST', data })),
  );
  assert.deepEqual(accounts.map(({ type }) => type).toSorted(), ['administrator', 'guest']);
  const admin = accounts.find(({ type }) => type === 'administrator');
  const guest = accounts.find(({ type }) => type === 'guest');
  const adminProfile = await request('/api/token', { token: admin.token });
  const guestProfile = await request('/api/token', { token: guest.token });
  assert.equal(adminProfile.storage, 'd1');
  assert.equal(guestProfile.storage, undefined);
  const adminIndex = accounts.indexOf(admin);

  const duplicateRegistration = await request('/api/user?lang=zh-CN', {
    method: 'POST',
    data: credentials[adminIndex],
    raw: true,
  });
  assert.equal(duplicateRegistration.errmsg, '用户已存在');

  return { token: admin.token, credentials: credentials[adminIndex] };
};

const verifyImportedAccountAndCounters = async (request, token) => {
  const credentials = { email: 'imported@example.test', password: randomUUID() };
  const user = await request('/api/db?table=Users', {
    method: 'POST',
    token,
    data: {
      objectId: 'legacy-account',
      email: credentials.email,
      password: await hash(credentials.password, 10),
      display_name: 'Imported account',
      type: 'guest',
    },
  });
  assert.notEqual(user.objectId, 'legacy-account');
  const login = await request('/api/token', { method: 'POST', data: credentials });
  assert.equal(login.objectId, user.objectId);

  const counts = { time: 7, reaction0: 2 };
  const pageUrl = 'https://blog.example.test/imported';
  await request('/api/db?table=Counter', {
    method: 'POST',
    token,
    data: { url: '/imported', page_url: pageUrl, title: 'Original', ...counts },
  });
  await request('/api/thread', {
    method: 'PUT',
    token,
    data: { identifier: '/imported', title: 'Updated' },
  });
  assert.deepEqual(await request('/api/thread?identifier=/imported'), {
    identifier: '/imported',
    path: '/imported',
    url: pageUrl,
    title: 'Updated',
  });
  const backup = await request('/api/db', { token });
  assert.ok(backup.data.Users.some(({ objectId }) => objectId === user.objectId));
  const counter = backup.data.Thread.find(({ identifier }) => identifier === '/imported');
  assert.equal(counter.time, counts.time);
  assert.equal(counter.url, pageUrl);
  assert.equal(counter.title, 'Updated');
  assert.deepEqual(await request('/api/thread?identifier=/imported&type=time&type=reaction0'), [
    counts,
  ]);
};

export const verifyDemo = async (fetchDemo, { mathjax = true } = {}) => {
  const request = async (path, { method = 'GET', data, token, raw = false } = {}) => {
    const response = await fetchDemo(path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const payload = await response.json();
    if (raw) return payload;
    assert.equal(payload.errno, 0, `${method} ${path}: ${JSON.stringify(payload)}`);

    return payload.data;
  };
  await verifyDemoPage(fetchDemo);
  const { token, credentials } = await registerFirstUsers(request);
  const created = await request('/api/comment', {
    method: 'POST',
    token,
    data: {
      identifier: '/demo',
      comment: [
        '**Edge runtime demo**',
        '```ts\nconst value: number = 42;\n```',
        String.raw`$\mathbb{R}$`,
      ].join('\n\n'),
    },
  });
  const listed = await request('/api/comment?identifier=/demo&sortBy=like_desc');
  assert.equal(listed.count, 1);
  assert.equal(listed.data[0].identifier, '/demo');
  assert.equal(listed.data[0].objectId, created.objectId);
  assert.match(
    listed.data[0].comment,
    /<strong>Edge runtime demo<\/strong>[\s\S]*<span class="token builtin">number<\/span>/u,
  );
  assert.match(listed.data[0].comment, mathjax ? /<svg/u : /<math/u);

  const imported = await request('/api/db?table=Comment', {
    method: 'POST',
    token,
    data: {
      objectId: 'legacy-reply',
      url: '/demo',
      comment: 'Imported reply',
      link: null,
      status: 'approved',
    },
  });
  assert.notEqual(imported.objectId, 'legacy-reply');
  await request(`/api/db?table=Comment&objectId=${imported.objectId}`, {
    method: 'PUT',
    token,
    data: { rid: created.objectId, pid: created.objectId, user_id: created.user_id },
  });
  const backup = await request('/api/db', { token });
  assert.equal(backup.type, 'waline');
  const reply = backup.data.Comment.find((item) => item.objectId === imported.objectId);
  assert.equal(reply.rid, created.objectId);
  assert.equal(reply.pid, created.objectId);
  assert.equal(reply.user_id, created.user_id);
  assert.equal(reply.link, null);

  await verifyCommentUpdates(request, created.objectId, token);
  await verifyReactions(request);
  await verifyCounterTypes(request);

  await verifyFeeds(fetchDemo, created.user_id);
  await verifySites(request, fetchDemo, token, created.objectId);
  await verifyDeletion(request, {
    id: created.objectId,
    replyId: imported.objectId,
    token,
    fetchDemo,
  });
  await verifyModeration(request, token);
  await verifyImportedAccountAndCounters(request, token);
  await verifyTwoFactor(request, token, credentials);
};
