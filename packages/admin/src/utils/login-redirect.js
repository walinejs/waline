const isAdminPath = (pathname) => pathname === '/ui' || pathname.startsWith('/ui/');

export const getAdminBase = (pathname) => pathname.match(/(.*)\/ui(?:\/|$)/u)?.[1] ?? '';

export const getAdminRedirect = (redirect, origin) => {
  // Check the raw path before URL parsing can normalize slashes or dot segments.
  const [pathname] = redirect.split(/[?#]/u, 1);

  if (!isAdminPath(pathname) || pathname.includes('\\')) {
    return null;
  }

  const target = new URL(redirect, origin);

  if (target.origin !== origin || !isAdminPath(target.pathname)) {
    return null;
  }

  return `${target.pathname}${target.search}${target.hash}`;
};

export const getOAuthRedirect = (redirect, { pathname, origin }) => {
  const target = redirect || '/ui/profile';
  const adminPath = getAdminRedirect(target, origin);

  return adminPath ? `${getAdminBase(pathname)}${adminPath}` : target;
};

export const getAdminLoginUrl = ({ pathname, search }) => {
  const basename = getAdminBase(pathname);
  const path = pathname.slice(basename.length);
  const params = new URLSearchParams(search);
  const selection = new URLSearchParams();
  for (const key of ['site_id', 'path']) {
    if (params.has(key)) selection.set(key, params.get(key));
  }

  const redirect = selection.size ? `${path}?${selection}` : path;
  return `${basename}/ui/login?redirect=${encodeURIComponent(redirect)}`;
};
