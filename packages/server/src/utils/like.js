// Waline uses percent signs at the edges of LIKE patterns. Their contents are
// plain text, including the opening brace of a serialized comment anchor.
module.exports = (pattern) => {
  const leading = pattern.startsWith('%');
  const trailing = pattern.endsWith('%');
  const value = pattern.slice(leading ? 1 : 0, trailing ? -1 : undefined);
  const escaped = value.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

  return new RegExp(`${leading ? '' : '^'}${escaped}${trailing ? '' : '$'}`, 'u');
};
