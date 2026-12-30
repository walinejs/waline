import request from '../utils/request.js';

export const getSites = (signal) => request({ url: 'site', signal });

export const createSite = (data) => request({ url: 'site', method: 'POST', body: data });

export const updateSite = (siteId, { site_id, name, url }) =>
  request({ url: 'site', siteId, method: 'PUT', body: { newSiteId: site_id, name, url } });

export const deleteSite = (siteId) => request({ url: 'site', siteId, method: 'DELETE' });

export const getPage = async (siteId, path, signal) => {
  const query = new URLSearchParams({ path });
  const types = ['time', ...Array.from({ length: 9 }, (_, index) => `reaction${index}`)];
  const [thread, [counts]] = await Promise.all([
    request({ url: `thread?${query}`, siteId, signal }),
    request({ url: `thread?${query}&type=${types.join(',')}`, siteId, signal }),
  ]);

  return { thread, counts };
};

export const updateThread = (siteId, thread) =>
  request({ url: 'thread', siteId, method: 'PUT', body: thread });
