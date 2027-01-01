import request from '../utils/request.js';

export const getCommentList = ({ page = 1, filter, signal, site_id }) => {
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
    site_id,
    signal,
  });
};

export const updateComment = (id, data, site_id) =>
  request({
    url: `comment?id=${encodeURIComponent(id)}`,
    site_id,
    method: 'PUT',
    body: data,
  });

export const replyComment = (data, site_id) =>
  request({
    url: 'comment',
    site_id,
    method: 'POST',
    body: data,
  });

export const deleteComment = (id, site_id) =>
  request({
    url: `comment?id=${encodeURIComponent(id)}`,
    site_id,
    method: 'DELETE',
  });
