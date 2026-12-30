// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import SiteScope from '../src/components/SiteScope.jsx';
import Sites from '../src/pages/sites/index.jsx';
import { createSite, deleteSite, getPage, getSites, updateSite } from '../src/services/site.js';

vi.mock(import('../src/components/Header.jsx'), () => ({ default: () => null }));
const translate = (key) => key;
// oxlint-disable-next-line id-length -- i18next's translation function.
vi.mock(import('react-i18next'), () => ({ useTranslation: () => ({ t: translate }) }));
vi.mock(import('../src/services/site.js'), () => ({
  getSites: vi.fn(),
  createSite: vi.fn(),
  deleteSite: vi.fn(),
  updateSite: vi.fn(),
  getPage: vi.fn(),
}));

// jsdom does not implement the native dialog methods.
HTMLDialogElement.prototype.showModal = function showModal() {
  this.open = true;
};
HTMLDialogElement.prototype.close = function close() {
  this.open = false;
};

const reviews = () => 'reviews';

const mountSites = (initialEntries = ['/ui/sites?site_id=dev&path=%2Fpost'], page = Sites) => {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  onTestFinished(() => {
    root.unmount();
    el.remove();
  });
  root.render(
    <MemoryRouter initialEntries={initialEntries}>
      <SiteScope page={page} management={page === Sites} />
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
    const explicit = mountSites(['/ui/?site_id=unknown'], reviews);
    await vi.waitFor(() => expect(legacy.textContent).toBe('reviews'));
    await vi.waitFor(() =>
      expect(explicit.querySelector('[role=alert]')?.textContent).toBe('Not found'),
    );
  });

  it('opens page data only when a discussion is selected', async () => {
    getSites.mockResolvedValue([{ site_id: 'dev', name: 'Developer' }]);
    getPage.mockResolvedValue({
      thread: { path: '/post', title: 'Post' },
      counts: { time: 42, reaction1: 3 },
    });
    const el = mountSites();
    await vi.waitFor(() => expect(el.querySelector('dialog [name=title]')?.value).toBe('Post'));

    expect(getPage).toHaveBeenCalledWith('dev', '/post', expect.any(AbortSignal));
  });

  it('lists counts and edits the identifier in the same dialog used for creation', async () => {
    const created = { site_id: 'my-blog', name: 'Blog', url: 'https://blog.example.org' };
    getSites.mockResolvedValue([{ site_id: 'default', name: 'Default', commentCount: 17 }]);
    createSite.mockResolvedValue(created);
    updateSite.mockResolvedValue({ ...created, site_id: 'renamed' });
    const el = mountSites(['/ui/sites']);
    await vi.waitFor(() => expect(el.querySelector('tbody')?.textContent).toContain('17'));

    expect(el.querySelector('dialog')).toBeNull();
    expect(el.querySelector('.waline-site-delete').disabled).toBe(true);

    el.querySelector('.typecho-page-title button').click();
    await vi.waitFor(() => expect(el.querySelector('[name=site_id]').readOnly).toBe(false));
    for (const [key, value] of Object.entries(created)) {
      el.querySelector(`[name=${key}]`).value = value;
    }
    el.querySelector('form').requestSubmit();
    await vi.waitFor(() => expect(el.querySelectorAll('tbody tr')).toHaveLength(2));

    expect(createSite).toHaveBeenCalledWith(created);

    el.querySelector('tbody tr:last-child button').click();
    await vi.waitFor(() => expect(el.querySelector('[name=site_id]')?.value).toBe('my-blog'));
    el.querySelector('[name=site_id]').value = 'renamed';
    el.querySelector('form').requestSubmit();
    await vi.waitFor(() => expect(el.querySelector('tbody').textContent).toContain('renamed'));

    expect(updateSite).toHaveBeenCalledWith('my-blog', { ...created, site_id: 'renamed' });
  });

  it('requires confirmation before deleting a site and disables the remaining delete button', async () => {
    getSites.mockResolvedValue([
      { site_id: 'default', name: 'A' },
      { site_id: 'dev', name: 'B' },
    ]);
    const el = mountSites(['/ui/sites']);
    await vi.waitFor(() => expect(el.querySelectorAll('tbody tr')).toHaveLength(2));
    el.querySelector('.waline-site-delete').click();
    await vi.waitFor(() => expect(el.querySelector('dialog')).toBeTruthy());

    expect(deleteSite).not.toHaveBeenCalled();

    el.querySelector('dialog .waline-site-delete').click();
    await vi.waitFor(() => expect(el.querySelectorAll('tbody tr')).toHaveLength(1));

    expect(deleteSite).toHaveBeenCalledWith('default');
    expect(el.querySelector('.waline-site-delete').disabled).toBe(true);
  });

  it('filters the picker by URL and switches the comment scope', async () => {
    getSites.mockResolvedValue([
      { site_id: 'default', name: 'A' },
      { site_id: 'dev', name: 'B', url: 'https://blog.example.org' },
    ]);
    const el = mountSites(['/ui/'], ({ selector, site }) => {
      const { search } = useLocation();
      return (
        <>
          <code>{search}</code>
          {selector}
          <output>{site.site_id}</output>
        </>
      );
    });
    await vi.waitFor(() => expect(el.querySelector('.waline-site-trigger')).toBeTruthy());
    const trigger = el.querySelector('.waline-site-trigger');

    expect(trigger.labels[0].textContent).toBe('site');
    expect(trigger.textContent).toBe('A▾');

    trigger.click();
    await vi.waitFor(() =>
      expect(el.querySelectorAll('.waline-site-options button')).toHaveLength(2),
    );
    const input = el.querySelector('[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'BLOG');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() =>
      expect(el.querySelectorAll('.waline-site-options button')).toHaveLength(1),
    );

    expect(el.querySelector('.waline-site-options').textContent).toContain(
      'https://blog.example.org',
    );

    el.querySelector('.waline-site-options button').click();
    await vi.waitFor(() => expect(el.querySelector('output').textContent).toBe('dev'));

    expect(el.querySelector('code').textContent).toBe('?site_id=dev');
  });
});
