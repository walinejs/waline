import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { getSites } from '../services/site.js';
import Header from './Header.jsx';

const legacySite = {};

export default function SiteScope({ page: Page, allowLegacy }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const siteId = params.get('siteId') ?? 'default';
  const [sites, setSites] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const loadSites = async () => {
      try {
        const data = await getSites(controller.signal);
        if (!controller.signal.aborted) setSites(data);
      } catch (err) {
        if (!controller.signal.aborted) setError(err);
      }
    };

    void loadSites();

    return () => controller.abort();
  }, []);

  const site = sites?.find((item) => item.site_id === siteId);
  const onSaved = (saved) => {
    setSites((current) => [...current.filter((item) => item.site_id !== saved.site_id), saved]);
    if (siteId !== saved.site_id) setParams({ siteId: saved.site_id });
  };

  const selector = sites && (
    <label className="waline-site-select">
      {t('site')}
      <select value={siteId} onChange={(event) => setParams({ siteId: event.target.value })}>
        {!site && (
          <option disabled value={siteId}>
            {siteId}
          </option>
        )}
        {sites.map(({ site_id, name }) => (
          <option key={site_id} value={site_id}>
            {name} ({site_id})
          </option>
        ))}
      </select>
    </label>
  );

  // The hosted dashboard is also loaded by older single-site servers.
  if (allowLegacy && !params.has('siteId') && error?.status === 404) {
    return <Page site={legacySite} />;
  }

  if (!site) {
    return (
      <>
        <Header />
        <div className="main">
          {selector}
          {error || sites ? <p role="alert">{error?.message || t('unknown site')}</p> : null}
        </div>
      </>
    );
  }

  // A different site must start with fresh pagination, selection and edit state.
  return <Page key={siteId} site={site} selector={selector} onSaved={onSaved} />;
}
