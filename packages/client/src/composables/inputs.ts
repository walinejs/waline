import type { RemovableRef } from '@vueuse/core';
import { useStorage } from '@vueuse/core';
import type { WalineComment } from '@waline/api';
import type { Ref } from 'vue';
import { ref } from 'vue';

import { siteStorageKey } from './site.js';

export interface UserMeta {
  nick: string;
  mail: string;
  link: string;
}

export const useUserMeta = (): RemovableRef<UserMeta> =>
  useStorage<UserMeta>('WALINE_USER_META', {
    nick: '',
    mail: '',
    link: '',
  });

export const useEditor = (
  edit?: Pick<WalineComment, 'orig'> | null,
  annotation = false,
  siteId?: string,
): Ref<string> => {
  if (edit) return ref(edit.orig ?? '');
  if (annotation) return ref('');

  // Only new comments and replies use the persistent draft.
  // oxlint-disable-next-line react/hooks
  return useStorage(siteStorageKey('WALINE_COMMENT_BOX_EDITOR', siteId), '');
};
