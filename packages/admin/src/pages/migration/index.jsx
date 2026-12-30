import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Header from '../../components/Header.jsx';
import download from '../../utils/download.js';
import readFileAsync from '../../utils/readFileAsync.js';
import request from '../../utils/request.js';
import { transformImport } from '../../utils/transformImport.js';
import { restoreCommentRelationships } from './relationships.js';
import { normalizeBackup, planImport } from './sites.js';

const IMPORT_SOURCES = [
  ['disqus', 'Disqus'],
  ['twikoo', 'Twikoo'],
  ['valine', 'Valine'],
  ['typecho', 'Typecho'],
  ['artalk', 'Artalk'],
  ['commento', 'Commento'],
  ['wordpress', 'WordPress'],
];

const downloadBackup = async (requiresSites) => {
  const data = await request('db');
  if (requiresSites && !data.tables?.includes('Site')) {
    throw new Error('Multi-site imports require a Waline server with site support.');
  }
  const backupFilename = `waline-backup-${new Date().toISOString().replaceAll(/[:.]/gu, '-')}.json`;

  download(JSON.stringify(data, null, '\t'), backupFilename, 'application/json');

  return backupFilename;
};

export default function Migration() {
  const [importLoading, setImportLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [importSource, setImportSource] = useState();
  const [importDropOpen, setImportDropOpen] = useState(false);

  const { t } = useTranslation();
  const uploadRef = useRef(null);

  const importDB = (source) => {
    if (!confirm(t('import clear data confirm'))) {
      return;
    }

    setImportSource(source);
    uploadRef.current.click();
  };

  // oxlint-disable-next-line max-statements
  const importData = async (event) => {
    let backupFilename = '';

    try {
      const text = await readFileAsync(event.target.files[0]);
      const data = normalizeBackup(
        importSource ? transformImport(importSource, text) : JSON.parse(text),
      );

      if (!data || data.type !== 'waline') {
        alert('import data format not support!');

        return;
      }

      const { tables, siteIds, comments } = planImport(data);
      const maxLength = tables.reduce(
        (count, tableName) => count + (data.data[tableName]?.length ?? 0),
        0,
      );
      let importedLength = 0;

      setImportLoading(['import backup']);
      backupFilename = await downloadBackup(tables.includes('Site'));

      setImportLoading([
        'importing {{importedLength}}/{{maxLength}}',
        { importedLength, maxLength },
      ]);

      const idMaps = {};

      for (const tableName of tables) {
        const tableData = data.data[tableName];

        if (tableName === 'Comment' || tableName === 'Thread') {
          for (const site_id of siteIds) {
            // oxlint-disable-next-line no-await-in-loop
            await request({
              url: `db?table=${tableName}`,
              method: 'DELETE',
              site_id,
            });
          }
        }

        idMaps[tableName] = Object.create(null);
        for (const data of tableData) {
          let existUserObjectId = false;

          if (tableName === 'Users') {
            // oxlint-disable-next-line no-await-in-loop
            const user = await request(`user?email=${encodeURIComponent(data.email)}`);

            if (user.objectId) {
              existUserObjectId = user.objectId;
            }
          }

          const shouldEditorUser = tableName === 'Users' && existUserObjectId;
          const method = shouldEditorUser ? 'PUT' : 'POST';
          const body =
            tableName === 'Comment'
              ? {
                  ...data,
                  // add default approved status to avoid unsetted status comments import issue
                  status: data.status ?? 'approved',
                  // reset relationship fields
                  rid: undefined,
                  pid: undefined,
                  user_id: undefined,
                }
              : data;

          for (const key in body) {
            if (body[key] === null || body[key] === undefined) {
              // oxlint-disable-next-line typescript/no-dynamic-delete
              delete body[key];
            }
          }

          // oxlint-disable-next-line no-await-in-loop
          const resp = await request({
            url: `db?table=${tableName}${method === 'PUT' ? `&objectId=${existUserObjectId}` : ''}`,
            method,
            site_id: tableName === 'Users' ? undefined : data.site_id,
            body,
          });

          idMaps[tableName][data.objectId] = resp.objectId ?? existUserObjectId;
          importedLength += 1;
          setImportLoading([
            'importing {{importedLength}}/{{maxLength}}',
            { importedLength, maxLength },
          ]);
        }
      }

      setImportLoading(['comment data index relationship reconstruction']);
      await restoreCommentRelationships(comments, idMaps, (updatedLength, maxLength) => {
        setImportLoading([
          'index updating {{importedLength}}/{{maxLength}}',
          { importedLength: updatedLength, maxLength },
        ]);
      });

      alert(t('import success'));
      location.reload();
    } catch (err) {
      // oxlint-disable-next-line no-console
      console.log(err);
      alert(
        backupFilename
          ? `${t('import backup hint', { backupFilename })}\n${err.message}`
          : err.message,
      );
      throw err;
    } finally {
      setImportLoading(false);
      event.target.value = '';
    }
  };

  const exportDB = async () => {
    setExportLoading(true);
    try {
      const data = await request('db');

      download(JSON.stringify(data, null, '\t'), 'waline.json', 'application/javascript');
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <>
      <Header />
      <div className="main">
        <div className="body container">
          <div className="typecho-page-title">
            <h2>{t('migration')}</h2>
          </div>
          <div className="row typecho-page-main">
            <div className="col-mb-12 col-tb-6" style={{ textAlign: 'center' }}>
              <button
                className="btn"
                type="button"
                style={{ height: 80, fontSize: 30, padding: '0 40px' }}
                onClick={exportDB}
                disabled={exportLoading}
              >
                {exportLoading ? t('exporting') : t('export')}
              </button>
            </div>
            <div className="col-mb-12 col-tb-6" style={{ textAlign: 'center' }}>
              <div className="btn-group btn-drop">
                <button
                  className="btn error"
                  type="button"
                  style={{ height: 80, fontSize: 30, padding: '0 40px' }}
                  onClick={() => importDB()}
                  disabled={importLoading}
                >
                  {Array.isArray(importLoading) ? t(...importLoading) : t('import')}
                </button>
                <button
                  aria-expanded={importDropOpen}
                  aria-label={t('import from')}
                  className="btn error dropdown-toggle"
                  type="button"
                  style={{ height: 80, fontSize: 30, padding: '0 20px' }}
                  onClick={() => setImportDropOpen(!importDropOpen)}
                  disabled={importLoading}
                >
                  <i className="i-caret-down" />
                </button>
                <ul
                  className="dropdown-menu"
                  role="menu"
                  style={{ display: importDropOpen ? 'block' : 'none' }}
                  onClick={() => setImportDropOpen(false)}
                  onKeyDown={() => setImportDropOpen(false)}
                >
                  {IMPORT_SOURCES.map(([source, name]) => (
                    <li key={source}>
                      <button type="button" onClick={() => importDB(source)}>
                        {t('import from', { source: name })}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <input
                ref={uploadRef}
                onChange={importData}
                type="file"
                style={{ display: 'none' }}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
