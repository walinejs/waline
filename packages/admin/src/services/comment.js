import request from '../utils/request.js';

export const getCommentList = ({ page = 1, filter, signal, siteId }) => {
  const query = new URLSearchParams({
    type: 'list',
    owner: filter.owner,
    status: filter.status,
    keyword: filter.keyword,
    page: String(page),
  });

  return request({
    url: `comment?${query.toString()}`,
    method: 'GET',
    siteId,
    signal,
  });
};

export const updateComment = (id, data, siteId) =>
  request({
    url: `comment/${encodeURIComponent(id)}`,
    siteId,
    method: 'PUT',
    body: data,
  });

export const replyComment = (data, siteId) =>
  request({
    url: 'comment',
    siteId,
    method: 'POST',
    body: data,
  });

export const deleteComment = (id, siteId) =>
  request({
    url: `comment/${encodeURIComponent(id)}`,
    siteId,
    method: 'DELETE',
  });
