/* oxlint-disable import/no-nodejs-modules -- Assertions run in the local test host. */
import assert from 'node:assert/strict';

const verifyDemoPage = async (fetchDemo) => {
  const response = await fetchDemo('/?path=/demo&lng=en');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/html/u);
  const html = await response.text();
  assert.match(html, /id="waline"/u);
  assert.match(html, /params\.get\('path'\)/u);
  assert.match(html, /params\.get\('lng'\)/u);
};

const verifyReactions = async (request) => {
  const increment = () =>
    request('/api/article', { method: 'POST', data: { path: '/demo', type: 'reaction0' } });
  const results = await Promise.all(Array.from({ length: 4 }, increment));
  assert.deepEqual(
    results
      .flat()
      .map(({ reaction0 }) => reaction0)
      .toSorted(),
    [1, 2, 3, 4],
  );
  assert.deepEqual(await request('/api/article?path=/demo&type=reaction0'), [{ reaction0: 4 }]);
};

const verifyDeletion = async (request, { id, replyId, token }) => {
  await request(`/api/comment/${id}`, { method: 'DELETE', token });
  const afterDelete = await request('/api/comment?path=/demo');
  assert.equal(afterDelete.count, 0);
  const afterDeleteBackup = await request('/api/db', { token });
  assert.ok(!afterDeleteBackup.data.Comment.some(({ objectId }) => objectId === replyId));
};

export const verifyDemo = async (fetchDemo) => {
  const request = async (path, { method = 'GET', data, token } = {}) => {
    const response = await fetchDemo(path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
    const payload = await response.json();
    assert.equal(payload.errno, 0, `${method} ${path}: ${JSON.stringify(payload)}`);

    return payload.data;
  };
  await verifyDemoPage(fetchDemo);
  const credentials = { email: 'demo@example.test', password: 'LocalDemoPassword' };
  await request('/api/user', {
    method: 'POST',
    data: { ...credentials, display_name: 'Demo' },
  });
  const { token } = await request('/api/token', { method: 'POST', data: credentials });
  const created = await request('/api/comment', {
    method: 'POST',
    token,
    data: { url: '/demo', comment: '**Edge runtime demo**' },
  });
  const listed = await request('/api/comment?path=/demo&sortBy=like_desc');
  assert.equal(listed.count, 1);
  assert.equal(listed.data[0].objectId, created.objectId);
  assert.match(listed.data[0].comment, /<strong>Edge runtime demo<\/strong>/u);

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

  await request(`/api/comment?id=${created.objectId}`, {
    method: 'PUT',
    token,
    data: { comment: '*Edited demo comment*' },
  });
  await Promise.all(
    Array.from({ length: 4 }, () =>
      request(`/api/comment/${created.objectId}`, {
        method: 'PUT',
        token,
        data: { like: true },
      }),
    ),
  );
  const edited = await request('/api/comment?path=/demo&sortBy=like_desc');
  assert.match(edited.data[0].comment, /<em>Edited demo comment<\/em>/u);
  assert.equal(edited.data[0].like, 4);

  await verifyReactions(request);

  await verifyDeletion(request, { id: created.objectId, replyId: imported.objectId, token });
};
