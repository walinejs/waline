// oxlint-disable no-underscore-dangle
import React, { useEffect, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { LANGUAGE_OPTIONS } from '../locales/index.js';
import { buildAvatar } from '../pages/manage-comments/utils.js';

export default function Header() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const user = useSelector((state) => state.user);
  const { t, i18n } = useTranslation();
  const [latestVersion, setLatestVersion] = useState(null);

  const defaultLanguage = useMemo(() => {
    const option = LANGUAGE_OPTIONS.find((option) => option.alias.includes(i18n.language));

    return option?.value ?? '';
  }, [i18n.language]);

  useEffect(() => {
    if (!user?.objectId || !user?.__version || window.WALINE_SERVER_PACKAGE === '@waline/worker') {
      return;
    }

    fetch('https://registry.npmjs.org/@waline/server/latest')
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((pkg) => {
        if (pkg?.name !== '@waline/server' || !/^\d+\.\d+\.\d+$/u.test(pkg.version)) {
          return;
        }

        const newer = pkg.version.localeCompare(user.__version, 'en', { numeric: true }) > 0;

        setLatestVersion(newer ? pkg.version : null);
      })
      .catch(() => setLatestVersion(null));
  }, [user?.objectId, user?.__version]);

  const updateLanguage = (event) => {
    i18n.changeLanguage(event.target.value);
  };

  const onLogout = (event) => {
    event.preventDefault();
    dispatch.user.logout();
    navigate('/ui/login');
  };

  const siteName = window.SITE_NAME || 'Waline';

  const siteId = params.get('siteId');
  const siteQuery = siteId === null ? '' : `?siteId=${encodeURIComponent(siteId)}`;
  const navItems = [
    { to: `/ui/${siteQuery}`, label: t('comment') },
    { to: `/ui/sites${siteQuery}`, label: t('site') },
    { to: '/ui/user', label: t('user') },
    { to: '/ui/migration', label: t('migration') },
  ];

  return [
    <header className="typecho-head-nav clear-fix" key="header">
      <div className="waline-header">
        <div className="waline-brand">
          <Link to="/ui" className="waline-brand-link">
            <span className="waline-brand-mark" />
            <span className="waline-brand-copy">
              <strong>{siteName}</strong>
            </span>
          </Link>
        </div>

        {user?.type === 'administrator' ? (
          <nav id="typecho-nav-list" className="waline-nav">
            <ul className="root">
              {navItems.map((item) => (
                <li className="parent" key={item.to}>
                  <Link to={item.to}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className="operate">
          <div className="language-select">
            <select defaultValue={defaultLanguage} onChange={updateLanguage}>
              {LANGUAGE_OPTIONS.map((options) => (
                <option key={options.value} value={options.value}>
                  {options.label}
                </option>
              ))}
            </select>
          </div>
          {user?.type ? (
            <Link to="/ui/profile" className="author">
              <img
                className="author-avatar"
                src={buildAvatar(user.email, user.avatar)}
                alt={user.display_name || 'Waline'}
              />
              <span className="author-name">{user.display_name}</span>
            </Link>
          ) : null}

          {user?.type ? (
            <button type="button" className="exit" onClick={onLogout}>
              {t('logout')}
            </button>
          ) : null}
        </div>
      </div>
    </header>,
    latestVersion ? (
      <div className="upgrade-tips clear-fix" key="upgrade">
        <Trans
          i18nKey="new version tips"
          defaults="@waline/server@{{version}} is available. See the <a href='https://waline.js.org/en/advanced/faq.html#npm' target='_blank'>FAQ</a> for upgrade instructions."
          components={{
            // oxlint-disable-next-line id-length, jsx-a11y/anchor-is-valid, jsx-a11y/anchor-has-content
            a: <a />,
          }}
          values={{
            version: latestVersion,
          }}
          transKeepBasicHtmlNodesFor={['a']}
        />
      </div>
    ) : null,
    user?.type && (!user.storage || user.storage === 'leancloud') ? (
      <div className="upgrade-tips clear-fix" key="leancloud-warning">
        <Trans
          i18nKey="leancloud warning"
          defaults="<a href='https://github.com/orgs/walinejs/discussions/3370' target='_blank'>Leancloud will cease external services soon</a>. If you are using it, please migration your comment data as soon as possible."
          components={{
            // oxlint-disable-next-line id-length, jsx-a11y/anchor-is-valid, jsx-a11y/anchor-has-content
            a: <a />,
          }}
          transKeepBasicHtmlNodesFor={['a']}
        />
      </div>
    ) : null,
  ];
}
