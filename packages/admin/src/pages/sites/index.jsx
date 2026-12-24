import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import Header from '../../components/Header.jsx';
import PageData from './PageData.jsx';
import SiteForm from './SiteForm.jsx';

export default function Sites({ site, selector, onSaved }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const path = params.get('path');
  const [creating, setCreating] = useState(false);

  return (
    <>
      <Header />
      <div className="main">
        <div className="body container">
          <div className="typecho-page-title">
            <div className="waline-site-bar">
              <h2>{t('site')}</h2>
              {selector}
              <Link to={`/ui/?siteId=${encodeURIComponent(site.site_id)}`}>
                {t('manage comments')}
              </Link>
              <button
                type="button"
                className="btn"
                onClick={() => setCreating(true)}
                disabled={creating}
              >
                {t('create site')}
              </button>
            </div>
          </div>
          <main className="row typecho-page-main">
            <div className="col-mb-12 col-tb-6 typecho-content-panel">
              <SiteForm
                key={creating ? 'create' : 'edit'}
                site={creating ? null : site}
                onSaved={onSaved}
                onCancel={() => setCreating(false)}
              />
            </div>
            {!creating && (
              <div className="col-mb-12 col-tb-6 typecho-content-panel">
                <PageData key={path} siteId={site.site_id} path={path} />
              </div>
            )}
          </main>
        </div>
      </div>
    </>
  );
}
