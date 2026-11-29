export const matchesSecureDomain = (rule: string, hostname: string): boolean => {
  if (!hostname) return false;
  if (!(rule.startsWith('/') && rule.endsWith('/'))) return rule === hostname;

  try {
    return new RegExp(rule.slice(1, -1), 'u').test(hostname);
  } catch {
    return false;
  }
};
