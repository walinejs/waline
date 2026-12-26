import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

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
      setMessage(t('saved'));
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="waline-site-form">
      <h3>{site ? t('edit site') : t('create site')}</h3>
      <label>
        {t('site id')}
        <input
          type="text"
          name="site_id"
          defaultValue={site?.site_id}
          readOnly={Boolean(site)}
          pattern="[a-z0-9][a-z0-9_\-]{0,63}"
          required
          placeholder="my-blog"
        />
      </label>
      {!site && <small>{t('site id hint')}</small>}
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
      <div>
        <button type="submit" className="btn primary" disabled={saving}>
          {t('submit')}
        </button>{' '}
        {!site && (
          <button type="button" className="btn" disabled={saving} onClick={onCancel}>
            {t('cancel')}
          </button>
        )}
      </div>
      {message && <output>{message}</output>}
    </form>
  );
}
