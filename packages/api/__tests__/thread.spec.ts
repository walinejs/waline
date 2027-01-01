import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { getThread, updateThread } from '../src/thread.js';
import { getThreadCounter, updateThreadCounter } from '../src/threadCounter.js';

const options = { serverURL: 'https://comments.example.com/', lang: 'en' };
const thread = {
  path: 'post:123?x=1&y=2',
  url: 'https://blog.example.com/?page=2#/article',
  title: 'Hello world',
};

describe('thread API', () => {
  it('queries counters in batches and posts the counter name in the URL', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ errno: 0, data: [{ time: 1 }, { time: 2 }] }))
      .mockResolvedValueOnce(Response.json({ errno: 0, data: [{ reaction1: 3 }] }));
    vi.stubGlobal('fetch', request);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    await expect(
      getThreadCounter({ ...options, identifiers: ['a', 'b'], paths: ['ignored'], type: ['time'] }),
    ).resolves.toStrictEqual([{ time: 1 }, { time: 2 }]);
    expect(request.mock.calls[0][0]).toBe(
      'https://comments.example.com/api/thread?identifier=a%2Cb&type=time&lang=en',
    );

    await updateThreadCounter({ ...options, path: 'a', type: 'reaction1', action: 'desc' });

    expect(request.mock.calls[1]).toStrictEqual([
      'https://comments.example.com/api/thread?type=reaction1&lang=en',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'a', action: 'desc' }),
      },
    ]);
  });

  it('reports unavailable thread routes without retrying reads or writes', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 405 }));
    vi.stubGlobal('fetch', request);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });

    await expect(getThreadCounter({ ...options, paths: ['a'], type: ['time'] })).rejects.toThrow(
      'HTTP 404',
    );
    await expect(updateThreadCounter({ ...options, path: 'a', type: 'time' })).rejects.toThrow(
      'HTTP 405',
    );
    expect(request).toHaveBeenCalledTimes(2);
  });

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
      'https://comments.example.com/api/thread?identifier=post%3A123%3Fx%3D1%26y%3D2&lang=en',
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

    const data = { identifier: thread.path, url: thread.url };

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
