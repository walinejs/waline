import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getThread, updateThread } from '../src/thread.js';

const options = { serverURL: 'https://comments.example.com/', lang: 'en' };
const thread = {
  path: 'post:123?x=1&y=2',
  url: 'https://blog.example.com/?page=2#/article',
  title: 'Hello world',
};

describe('thread API', () => {
  it('fetches an opaque identifier as one query parameter', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ errno: 0, data: thread }));
    vi.stubGlobal('fetch', request);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    await expect(getThread({ ...options, path: thread.path })).resolves.toStrictEqual(thread);
    expect(request).toHaveBeenCalledWith(
      'https://comments.example.com/api/thread?path=post%3A123%3Fx%3D1%26y%3D2&lang=en',
      { signal: undefined },
    );
  });

  it('updates only the supplied metadata using the administrator token', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ errno: 0, data: thread }));
    vi.stubGlobal('fetch', request);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    const data = { path: thread.path, url: thread.url };

    await expect(updateThread({ ...options, ...data, token: 'admin' })).resolves.toStrictEqual(
      thread,
    );
    expect(request).toHaveBeenCalledWith('https://comments.example.com/api/thread?lang=en', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin' },
      body: JSON.stringify(data),
    });
  });
});
