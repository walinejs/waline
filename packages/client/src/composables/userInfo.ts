import { useStorage } from '@vueuse/core';
import type { UserInfo } from '@waline/api';
import type { Ref } from 'vue';

import { isRecordId, sameId } from '../utils/type.js';

export const USER_KEY = 'WALINE_USER';

export type UserInfoRef = Ref<UserInfo | Record<string, never>>;

const userInfoStorage = useStorage<UserInfo | Record<string, never>>(USER_KEY, {});

// Preserve the token and profile from pre-v4 clients unless the identity is ambiguous.
const cached = userInfoStorage.value as Omit<UserInfo, 'id'> & {
  id?: UserInfo['id'];
  objectId?: unknown;
};
if (cached != null && Object.hasOwn(cached, 'objectId')) {
  const { objectId, ...profile } = cached;
  userInfoStorage.value =
    isRecordId(objectId) && (profile.id === undefined || sameId(profile.id, objectId))
      ? { ...profile, id: profile.id ?? objectId }
      : {};
}

export const useUserInfo = (): UserInfoRef => userInfoStorage;
