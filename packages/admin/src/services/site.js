import request from '../utils/request.js';

export const getSites = (signal) => request({ url: 'site', signal });

export const createSite = (data) => request({ url: 'site', method: 'POST', body: data });

export const updateSite = (site_id, { site_id: newSiteId, name, url }) =>
  request({ url: 'site', site_id, method: 'PUT', body: { newSiteId, name, url } });

export const deleteSite = (site_id) => request({ url: 'site', site_id, method: 'DELETE' });

export const getPage = async (site_id, identifier, signal) => {
  const query = new URLSearchParams({ identifier });
  const types = ['time', ...Array.from({ length: 9 }, (_, index) => `reaction${index}`)];
  const [thread, [counts]] = await Promise.all([
    request({ url: `thread?${query}`, site_id, signal }),
    request({ url: `thread?${query}&type=${types.join(',')}`, site_id, signal }),
  ]);

  return { thread, counts };
};

export const updateThread = (site_id, thread) =>
  request({ url: 'thread', site_id, method: 'PUT', body: thread });
