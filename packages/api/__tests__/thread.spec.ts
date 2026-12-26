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
      getThreadCounter({ ...options, paths: ['a', 'b'], type: ['time'] }),
    ).resolves.toStrictEqual([{ time: 1 }, { time: 2 }]);
    expect(request.mock.calls[0][0]).toBe(
      'https://comments.example.com/api/thread?path=a%2Cb&type=time&lang=en',
    );

    await updateThreadCounter({ ...options, path: 'a', type: 'reaction1', action: 'desc' });

    expect(request.mock.calls[1]).toStrictEqual([
      'https://comments.example.com/api/thread?type=reaction1&lang=en',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: 'a', action: 'desc' }),
      },
    ]);
  });

  it('retries a missing route on older servers but never replays an ambiguous increment', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ errno: 0, data: [{ time: 2 }] }))
      .mockRejectedValueOnce(new Error('Timeout'));
    vi.stubGlobal('fetch', request);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const input = { ...options, path: 'a', type: 'time' };

    await expect(updateThreadCounter(input)).resolves.toStrictEqual([{ time: 2 }]);
    expect(request.mock.calls[1][0]).toBe('https://comments.example.com/api/article?lang=en');
    expect(request.mock.calls[1][1]?.body).toBe(JSON.stringify({ path: 'a', type: 'time' }));
    await expect(updateThreadCounter(input)).rejects.toThrow('Timeout');
    expect(request).toHaveBeenCalledTimes(3);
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
