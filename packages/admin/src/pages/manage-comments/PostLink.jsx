import React from 'react';

import { getPostUrl } from './utils.js';

export default function PostLink({ comment }) {
  const href = getPostUrl(comment);
  const identifier = comment.identifier ?? comment.url;
  const label = comment.thread?.title || identifier;

  return href ? (
    <a href={href} title={identifier} target="_blank" rel="noreferrer">
      {label}
    </a>
  ) : (
    <span title={identifier}>{label}</span>
  );
}
