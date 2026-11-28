/* oxlint-disable import/no-nodejs-modules -- Assertions run in the local test host. */
import assert from 'node:assert/strict';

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
};
