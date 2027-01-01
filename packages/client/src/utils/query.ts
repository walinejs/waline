export const getQuery = (
  element: HTMLElement,
  transformPath?: (path: string) => string,
): string | null => {
  const { identifier, path } = element.dataset;

  if (identifier) return identifier;
  if (!path) return null;

  return transformPath ? transformPath(path) : path;
};
