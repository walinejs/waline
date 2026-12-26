// Only translate built-in fields. Leave custom counters and provider names intact.
const columns = new Map([
  ['objectId', 'id'],
  ['insertedAt', 'inserted_at'],
  ['createdAt', 'created_at'],
  ['updatedAt', 'updated_at'],
]);
const fields = new Map([...columns].map(([field, column]) => [column, field]));

export const sqlColumn = (field: string): string => columns.get(field) ?? field;

export const fromSqlRow = (row: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [fields.get(key) ?? key, value]));
