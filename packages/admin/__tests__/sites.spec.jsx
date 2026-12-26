// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import SiteScope from '../src/components/SiteScope.jsx';
import Sites from '../src/pages/sites/index.jsx';
import { createSite, getPage, getSites, updateSite } from '../src/services/site.js';

vi.mock(import('../src/components/Header.jsx'), () => ({ default: () => null }));
const translate = (key) => key;
// oxlint-disable-next-line id-length -- i18next's translation function.
vi.mock(import('react-i18next'), () => ({ useTranslation: () => ({ t: translate }) }));
vi.mock(import('../src/services/site.js'), () => ({
  getSites: vi.fn(),
  createSite: vi.fn(),
  updateSite: vi.fn(),
  getPage: vi.fn(),
}));

const reviews = () => 'reviews';

const mountSites = (initialEntries = ['/ui/sites?siteId=dev&path=%2Fpost'], page = Sites) => {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  onTestFinished(() => {
    root.unmount();
    el.remove();
  });
  root.render(
    <MemoryRouter initialEntries={initialEntries}>
      <SiteScope page={page} allowLegacy />
    </MemoryRouter>,
  );

  return el;
};

describe('site management', () => {
  it('allows legacy reviews only when no site ID was requested', async () => {
    const missing = new Error('Not found');
    missing.status = 404;
    getSites.mockRejectedValue(missing);
    const legacy = mountSites(['/ui/'], reviews);
    const explicit = mountSites(['/ui/?siteId=unknown'], reviews);
    await vi.waitFor(() => expect(legacy.textContent).toBe('reviews'));
    await vi.waitFor(() =>
      expect(explicit.querySelector('[role=alert]')?.textContent).toBe('Not found'),
    );
  });

  it('loads page data for the chosen site and locks the ID after registration', async () => {
    const sites = [
      { site_id: 'default', name: 'Default' },
      { site_id: 'dev', name: 'Developer' },
    ];
    const created = { site_id: 'my-blog', name: 'Blog', url: 'https://blog.example.org' };

    getSites.mockResolvedValue(sites);
    getPage.mockResolvedValue({
      thread: { path: '/post', title: 'Post' },
      counts: { time: 42, reaction1: 3 },
    });
    createSite.mockResolvedValue(created);
    updateSite.mockResolvedValue({ ...created, name: 'New name' });
    const el = mountSites();
    await vi.waitFor(() => expect(el.querySelector('[name=title]')?.value).toBe('Post'));

    expect(getPage).toHaveBeenCalledWith('dev', '/post', expect.any(AbortSignal));
    expect(el.querySelector('select').value).toBe('dev');
    expect(el.querySelector('[name=site_id]').readOnly).toBe(true);

    const select = el.querySelector('select');
    select.value = 'default';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(el.querySelector('[name=site_id]')?.value).toBe('default'));

    expect(el.querySelector('[name=title]')).toBeNull();

    el.querySelector('.typecho-page-title button').click();
    await vi.waitFor(() => expect(el.querySelector('[name=site_id]').readOnly).toBe(false));
    for (const [key, value] of Object.entries(created)) {
      el.querySelector(`[name=${key}]`).value = value;
    }
    el.querySelector('form').requestSubmit();
    await vi.waitFor(() => expect(el.querySelector('select').value).toBe('my-blog'));

    expect(createSite).toHaveBeenCalledWith(created);
    expect(el.querySelector('[name=site_id]').readOnly).toBe(true);

    el.querySelector('[name=name]').value = 'New name';
    el.querySelector('form').requestSubmit();
    await vi.waitFor(() => expect(el.querySelector('select').textContent).toContain('New name'));

    expect(updateSite).toHaveBeenCalledWith('my-blog', { ...created, name: 'New name' });
  });
});
