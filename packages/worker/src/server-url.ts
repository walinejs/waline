// Keep the public mount path when a reverse proxy strips it before forwarding.
export const serverEndpoint = (base: string, path: `/${string}`): URL => {
  const url = new URL(base);
  const prefix = url.pathname.replaceAll(/^\/+|\/+$/gu, '');

  url.pathname = prefix ? `/${prefix}${path}` : path;
  url.search = '';
  url.hash = '';

  return url;
};
