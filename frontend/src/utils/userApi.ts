import type { User } from '../types/user';

export type ApiUser = Omit<User, 'id'> & { id: string | number };

export function normalizeUser(user: ApiUser): User {
  const { id } = user;
  if (typeof id === 'string' && /^[\da-f]{24}$/i.test(id)) return { ...user, id };
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
    return { ...user, id: String(id) };
  }
  throw new TypeError('Invalid user ID in API response');
}

export function accountIdForApi(id: User['id']): ApiUser['id'] {
  // The PostgreSQL API still expects a numeric accountId in profile requests.
  if (/^[1-9]\d{0,15}$/.test(id)) {
    const numericId = Number(id);
    if (Number.isSafeInteger(numericId)) return numericId;
  }
  return id;
}
