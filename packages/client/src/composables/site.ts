// Preserve drafts and votes saved before the first additional site was registered.
export const siteStorageKey = (key: string, siteId = 'default'): string =>
  siteId === 'default' ? key : `${key}:${siteId}`;
