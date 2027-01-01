export const isString = (val: unknown): val is string => typeof val === 'string';

export const isRecordId = (value: unknown): value is string | number =>
  (typeof value === 'string' && value.length > 0) || Number.isSafeInteger(value);

// A reference or a cached ID may be the string form of a numeric key.
export const sameId = (left: unknown, right: unknown): boolean =>
  isRecordId(left) && isRecordId(right) && String(left) === String(right);
