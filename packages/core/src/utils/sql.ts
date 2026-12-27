export const sqlColumn = (field: string): string => (field === 'objectId' ? 'id' : field);

export const fromSqlRow = (row: Record<string, unknown>): Record<string, unknown> => {
  if (!Object.hasOwn(row, 'id')) return row;

  const { id, ...fields } = row;
  return { ...fields, objectId: id };
};
