import { badRequest, capability } from '../error.js';

export const requiredString = (value: unknown, field: string): string => {
  if (typeof value !== 'string' || value.length === 0) badRequest({ field, rule: 'required' });

  return value as string;
};

export type CommentIdentifierInput =
  | { identifier: string; url?: string }
  | { identifier?: undefined; url: string };

export type DiscussionInput =
  | { identifier: string; path?: string }
  | { identifier?: undefined; path: string };

export const discussionIdentifier = (
  input: { identifier?: string; path?: string; url?: string },
  legacy: 'path' | 'url' = 'path',
): string => {
  const field = input.identifier === undefined ? legacy : 'identifier';

  return requiredString(input[field], field);
};

export const checkCommentIdentifier = (
  input: { identifier?: string; url?: string },
  stored: string,
): void => {
  const field = input.identifier === undefined ? 'url' : 'identifier';
  if (input[field] !== undefined && input[field] !== stored) {
    badRequest({ field, rule: 'immutable' });
  }
};

export const isRecordId = (value: unknown): value is string | number =>
  (typeof value === 'string' && value.length > 0) || Number.isSafeInteger(value);

export const requiredId = (value: unknown): string | number =>
  isRecordId(value) ? value : badRequest({ field: 'id' });

// A URL parameter can refer to a numeric database key. Never coerce opaque IDs to numbers.
export const sameId = (left: unknown, right: unknown): boolean =>
  isRecordId(left) && isRecordId(right) && String(left) === String(right);

export const positiveInt = (
  value: unknown,
  fallback: number,
  max = Number.MAX_SAFE_INTEGER,
): number => {
  if (value === undefined) return fallback;

  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && !/^\d+$/u.test(value))
  ) {
    badRequest({ rule: 'int', max });
  }
  const result = Number(value);

  if (!Number.isSafeInteger(result) || result < 1 || result > max) {
    badRequest({ rule: 'int', max });
  }

  return result;
};

export const requiredCapability = <T>(value: T | undefined, name: string): T =>
  value ?? capability(name);

export const levelFor = (levels: number[], count?: number): number => {
  let result = 0;

  if (!count) {
    return result;
  }

  for (let index = 0; index < levels.length; index += 1) {
    if (levels[index] <= count) result = index;
  }

  return result;
};

export const optionalString = (value: unknown, field: string): string | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') badRequest({ field, rule: 'string' });
  return value as string;
};

export const stringList = (value: unknown, field: string): string[] => {
  if (value === undefined || value === '') return [];
  const items = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(items) || !items.every((item) => typeof item === 'string')) {
    badRequest({ field, rule: 'stringArray' });
  }
  return items as string[];
};

export const discussionList = (
  input: { identifier?: string | string[]; path?: string | string[]; url?: string | string[] },
  legacy: 'path' | 'url',
): string[] => {
  const field = input.identifier === undefined ? legacy : 'identifier';

  return stringList(input[field], field);
};

export const requiredRecord = (value: unknown, field: string): void => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    badRequest({ field, rule: 'object' });
  }
};

export const emailString = (value: unknown): string => {
  const email = requiredString(value, 'email');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) badRequest({ field: 'email', rule: 'email' });
  return email;
};

export const optionalReplyId = (
  value: unknown,
  field: 'pid' | 'rid',
): string | number | undefined => {
  if (value === undefined || typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;

  return badRequest({ field, rule: 'stringOrPositiveInteger' });
};
