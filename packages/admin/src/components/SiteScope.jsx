import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { getSites } from '../services/site.js';
import Header from './Header.jsx';
import SitePicker from './SitePicker.jsx';

const legacySite = {};

export default function SiteScope({ page: Page, management }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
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

  if (sites && management) return <Page sites={sites} setSites={setSites} />;

  const site_id =
    params.get('site_id') ??
    sites?.find((item) => item.site_id === 'default')?.site_id ??
    sites?.[0]?.site_id;
  const site = sites?.find((item) => item.site_id === site_id);
  const selector = sites && (
    <SitePicker
      sites={sites}
      site={site}
      onSelect={(id) => setParams({ site_id: id })}
      onCreate={(saved) => {
        setSites([...sites, saved]);
        setParams({ site_id: saved.site_id });
      }}
    />
  );

  // The hosted dashboard is also loaded by older single-site servers.
  if (!management && !params.has('site_id') && error?.status === 404) {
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
  return <Page key={site_id} site={site} selector={selector} />;
}
