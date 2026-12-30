import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import SiteForm from '../pages/sites/SiteForm.jsx';

export default function SitePicker({ site, sites, onSelect, onCreate }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const triggerId = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    if (!open) return;
    input.current.focus();
    const dismiss = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current.focus();
      }
    };
    document.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  const query = search.trim().toLowerCase();
  const matches = sites.filter(({ name, url, site_id }) =>
    [name, url, site_id].some((value) => value?.toLowerCase().includes(query)),
  );
  const close = () => {
    setOpen(false);
    trigger.current.focus();
  };

  return (
    <div className="waline-site-picker" ref={root}>
      <label htmlFor={triggerId}>{t('site')}</label>
      <button
        id={triggerId}
        type="button"
        ref={trigger}
        className="btn waline-site-trigger"
        aria-expanded={open}
        onClick={() => {
          setSearch('');
          setOpen(!open);
        }}
      >
        <span>{site?.name || t('site')}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="waline-site-menu">
          <div className="waline-site-bar">
            <strong>
              {t('site')} ({sites.length})
            </strong>
            <button
              type="button"
              className="btn"
              onClick={() => {
                close();
                setCreating(true);
              }}
            >
              + {t('create site')}
            </button>
            <input
              ref={input}
              type="search"
              placeholder={t('search sites')}
              aria-label={t('search sites')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="waline-site-options">
            {matches.map((item) => (
              <button
                key={item.site_id}
                type="button"
                aria-current={site?.site_id === item.site_id}
                onClick={() => {
                  close();
                  onSelect(item.site_id);
                }}
              >
                <strong>{item.name}</strong>
                <span>{item.url || item.site_id}</span>
              </button>
            ))}
            {!matches.length && <output>{t('unknown site')}</output>}
          </div>
        </div>
      )}
      {creating && <SiteForm onCancel={() => setCreating(false)} onSaved={onCreate} />}
    </div>
  );
}
