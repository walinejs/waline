import I18n from '../i18n.js';
import { getAdminBase, getAdminLoginUrl } from './login-redirect.js';

export const getApiBase = () => window.serverURL || `${getAdminBase(location.pathname)}/api/`;

const isLoginPage = () => location.pathname.includes('/ui/login');

const clearAuth = () => {
  window.TOKEN = undefined;
  sessionStorage.removeItem('TOKEN');
  localStorage.removeItem('TOKEN');
};

const redirectToLogin = () => {
  if (isLoginPage()) {
    return;
  }

  location.href = getAdminLoginUrl(location);
};

const unauthorizedError = () => {
  const error = new Error('Unauthorized');

  error.status = 401;

  return error;
};

const handleUnauthorized = () => {
  if (!isLoginPage()) {
    clearAuth();
    redirectToLogin();
  }

  return unauthorizedError();
};

export default async function request(url, opts = {}) {
  const options = typeof url === 'object' ? { ...url } : { ...opts, url };

  options.headers ??= {};
  if (options.body && !(options.body instanceof FormData)) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }

  let token = window.TOKEN ?? sessionStorage.getItem('TOKEN');

  token ??= localStorage.getItem('TOKEN');
  if (token) {
    options.headers.Authorization = `Bearer ${token}`;
  }

  const baseUrl = getApiBase();

  const joiner = options.url.includes('?') ? '&' : '?';
  const query = new URLSearchParams({ lang: I18n.language });
  if (options.site_id !== undefined) query.set('site_id', options.site_id);
  const resp = await fetch(`${baseUrl}${options.url}${joiner}${query}`, options);

  if (!resp.ok) {
    if (resp.status === 401) {
      throw handleUnauthorized();
    }

    let result;

    try {
      result = await resp.json();
    } catch {
      // ignore
    }

    const error = new Error(`${resp.status}: ${result?.errmsg ?? resp.statusText}`);
    error.status = resp.status;
    throw error;
  }

  const result = await resp.json();

  if (result.errno === 401) {
    throw handleUnauthorized();
  }

  if (result.errno !== 0) {
    throw new Error(result.errmsg);
  }

  // oxlint-disable-next-line no-underscore-dangle
  const __version = resp.headers.get('x-waline-version');

  return Array.isArray(result.data) ? result.data : { __version, ...result.data };
}
