import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import Header from '../../components/Header.jsx';
import SiteDialog from '../../components/SiteDialog.jsx';
import { deleteSite } from '../../services/site.js';
import PageData from './PageData.jsx';
import SiteForm from './SiteForm.jsx';

export default function Sites({ sites, setSites }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const identifier = params.get('identifier') ?? params.get('path');
  const selected = sites.find((item) => item.site_id === params.get('site_id'));
  const [editing, setEditing] = useState();
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = (saved) => {
    setSites(
      editing
        ? sites.map((item) => (item === editing ? { ...item, ...saved } : item))
        : [...sites, { ...saved, commentCount: 0 }],
    );
    setEditing(undefined);
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteSite(removing.site_id);
      setSites(sites.filter((item) => item !== removing));
      setRemoving(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header />
      <div className="main">
        <main className="body container">
          <div className="typecho-page-title">
            <div className="waline-site-bar">
              <h2>{t('site')}</h2>
              <button type="button" className="btn primary" onClick={() => setEditing(null)}>
                + {t('create site')}
              </button>
            </div>
          </div>
          <div className="typecho-table-wrap waline-sites">
            <table className="typecho-list-table">
              <thead>
                <tr>
                  {['site id', 'site name', 'site url', 'comment count', 'action'].map((key) => (
                    <th scope="col" key={key}>
                      {t(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sites.map((site) => (
                  <tr key={site.site_id}>
                    <td data-label={t('site id')}>{site.site_id}</td>
                    <td data-label={t('site name')}>
                      <Link to={`/ui/?site_id=${encodeURIComponent(site.site_id)}`}>
                        {site.name}
                      </Link>
                    </td>
                    <td data-label={t('site url')}>{site.url || '—'}</td>
                    <td data-label={t('comment count')}>{site.commentCount ?? '—'}</td>
                    <td data-label={t('action')}>
                      <button type="button" onClick={() => setEditing(site)}>
                        {t('edit')}
                      </button>
                      <button
                        type="button"
                        className="waline-site-delete"
                        disabled={sites.length <= 1}
                        title={sites.length <= 1 ? t('last site') : undefined}
                        onClick={() => {
                          setRemoving(site);
                          setError('');
                        }}
                      >
                        {t('delete')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editing !== undefined && (
            <SiteForm site={editing} onSaved={save} onCancel={() => setEditing(undefined)} />
          )}
          {removing && (
            <SiteDialog title={t('delete')} busy={busy} onCancel={() => setRemoving(null)}>
              <h3>
                {t('delete')} · {removing.name}
              </h3>
              <p>
                {t('delete site confirm', { id: removing.site_id, total: removing.commentCount })}
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="waline-site-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => setRemoving(null)}
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  className="btn waline-site-delete"
                  disabled={busy}
                  onClick={remove}
                >
                  {t('delete')}
                </button>
              </div>
            </SiteDialog>
          )}
          {identifier && selected && (
            <SiteDialog title={t('page data')} onCancel={() => setParams({})}>
              <PageData key={identifier} site_id={selected.site_id} identifier={identifier} />
              <button type="button" className="btn" onClick={() => setParams({})}>
                {t('cancel')}
              </button>
            </SiteDialog>
          )}
        </main>
      </div>
    </>
  );
}
