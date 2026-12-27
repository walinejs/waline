import md5 from 'md5';

export const buildAvatar = (email = '', avatar = '') => {
  if (avatar && !String(avatar).startsWith('data:image/svg+xml')) {
    return avatar;
  }

  // Libravatar/Gravatar spec requires normalising the email (trim + lowercase) before hashing
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  return `https://seccdn.libravatar.org/avatar/${md5(normalizedEmail)}`;
};

export const getPostUrl = ({ commentUrl, thread, url }) => {
  let target = commentUrl ?? thread?.url;

  // Older servers only returned the identifier. Only a site-relative path is usable here.
  if (!target && !thread && window.SITE_URL && /^\/(?![\\/])/u.test(url)) {
    target = window.SITE_URL.replace(/\/$/u, '') + url;
  }
  if (!target) return;

  try {
    const page = new URL(target);

    if (
      (page.protocol === 'https:' || page.protocol === 'http:') &&
      !page.username &&
      !page.password
    ) {
      return page.href;
    }
  } catch {
    // Show the identifier without a link when the address cannot be parsed.
  }
};

const padZero = (num) => (num < 10 ? `0${num}` : num);

export const formatDate = (time) => {
  const date =
    typeof time === 'number'
      ? new Date(time)
      : new Date(/\d+-\d+-\d+\s\d+:\d+:\d+/u.test(time) ? time.replaceAll('-', '/') : time);

  const localDate = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((item) => padZero(item))
    .join('-');
  const localTime = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map((item) => padZero(item))
    .join(':');

  return `${localDate} ${localTime}`;
};

export const getCommentEditDraft = (comment) => ({
  nick: comment.nick ?? '',
  mail: comment.mail ?? '',
  link: comment.link ?? '',
  comment: comment.orig ?? comment.comment ?? '',
});
