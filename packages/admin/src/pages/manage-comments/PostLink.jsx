import React from 'react';

import { getPostUrl } from './utils.js';

export default function PostLink({ comment }) {
  const href = getPostUrl(comment);
  const label = comment.thread?.title || comment.url;

  return href ? (
    <a href={href} title={comment.url} target="_blank" rel="noreferrer">
      {label}
    </a>
  ) : (
    <span title={comment.url}>{label}</span>
  );
}
