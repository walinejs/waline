import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { getPage, updateThread } from '../../services/site.js';

export default function PageData({ site_id, path }) {
  const { t } = useTranslation();
  const [, setParams] = useSearchParams();
  const [page, setPage] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const loadPage = async () => {
      try {
        const data = await getPage(site_id, path, controller.signal);
        if (!controller.signal.aborted) setPage(data);
      } catch (err) {
        if (!controller.signal.aborted) setMessage(err.message);
      }
    };

    void loadPage();

    return () => controller.abort();
  }, [site_id, path]);

  const search = (event) => {
    event.preventDefault();
    setParams({ site_id, path: new FormData(event.currentTarget).get('path') });
  };

  const save = async (event) => {
    event.preventDefault();
    const { title, url } = Object.fromEntries(new FormData(event.currentTarget));
    setMessage('');
    setSaving(true);
    try {
      const thread = await updateThread(site_id, {
        path,
        title: title || undefined,
        url: url || undefined,
      });
      setPage({ ...page, thread });
      setMessage(t('saved'));
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="waline-site-form">
      <h3>{t('page data')}</h3>
      <form onSubmit={search} className="waline-site-bar">
        <input
          type="text"
          name="path"
          defaultValue={path ?? ''}
          aria-label={t('discussion id')}
          placeholder={t('discussion id')}
          required
        />
        <button type="submit" className="btn" disabled={saving}>
          {t('lookup')}
        </button>
      </form>
      {page && (
        <form className="waline-site-form" onSubmit={save}>
          <strong>{path}</strong>
          <div>
            {t('pageviews')} {page.counts.time} · {t('reactions')}{' '}
            {Object.entries(page.counts)
              .filter(([key]) => key.startsWith('reaction'))
              .reduce((total, [, count]) => total + count, 0)}
          </div>
          <label>
            {t('page title')}
            <input type="text" name="title" defaultValue={page.thread.title} maxLength={512} />
          </label>
          <label>
            {t('page url')}
            <input type="url" name="url" defaultValue={page.thread.url} maxLength={2048} />
          </label>
          <div>
            <button type="submit" className="btn primary" disabled={saving}>
              {t('submit')}
            </button>
          </div>
        </form>
      )}
      {message && <output>{message}</output>}
    </section>
  );
}
