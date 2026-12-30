import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import SiteDialog from '../../components/SiteDialog.jsx';
import { createSite, updateSite } from '../../services/site.js';

export default function SiteForm({ site, onSaved, onCancel }) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const save = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setMessage('');
    try {
      const saved = await (site ? updateSite(site.site_id, data) : createSite(data));
      onSaved(saved);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSaving(false);
    }
  };

  const title = site ? t('edit site') : t('create site');
  return (
    <SiteDialog title={title} onCancel={onCancel} busy={saving}>
      <form onSubmit={save} className="waline-site-form">
        <h3>{title}</h3>
        <label>
          {t('site id')}
          <input
            type="text"
            name="site_id"
            defaultValue={site?.site_id}
            pattern="[a-z0-9][a-z0-9_\-]{0,63}"
            required
            placeholder="my-blog"
          />
        </label>
        <small>{t('site id hint')}</small>
        <label>
          {t('site name')}
          <input type="text" name="name" defaultValue={site?.name} maxLength={128} required />
        </label>
        <label>
          {t('site url')}
          <input
            type="url"
            name="url"
            defaultValue={site?.url}
            maxLength={2048}
            placeholder="https://example.com"
          />
        </label>
        {message && <output role="alert">{message}</output>}
        <div className="waline-site-actions">
          <button type="button" className="btn" disabled={saving} onClick={onCancel}>
            {t('cancel')}
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            {t('submit')}
          </button>
        </div>
      </form>
    </SiteDialog>
  );
}
