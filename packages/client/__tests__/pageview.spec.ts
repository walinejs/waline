// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { pageviewCount } from '../src/pageview.js';

const countResponse = (time: number): Response =>
  Response.json({ errno: 0, errmsg: '', data: [{ time }] });

describe('pageview count', () => {
  it('fills every element that shows the current page after updating', async () => {
    document.body.innerHTML = `
      <span class="waline-pageview-count"></span>
      <span class="waline-pageview-count" data-path="/other"></span>
      <span class="waline-pageview-count" data-identifier="/post" data-path="/ignored"></span>
    `;
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(countResponse(12))
        .mockResolvedValueOnce(countResponse(5)),
    );

    pageviewCount({ serverURL: 'https://comments.example', identifier: '/post', lang: 'en' });

    await vi.waitFor(() => {
      const counts = Array.from(
        document.querySelectorAll('.waline-pageview-count'),
        ({ textContent }) => textContent,
      );

      expect(counts).toStrictEqual(['12', '5', '12']);
    });
  });
});
