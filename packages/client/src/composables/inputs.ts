import type { RemovableRef } from '@vueuse/core';
import { useStorage } from '@vueuse/core';
import type { WalineComment } from '@waline/api';
import type { Ref } from 'vue';
import { ref, watch } from 'vue';

import type { WalinePluginEditor } from '../plugin/types.js';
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

export const useEditorActions = (
  editor: Ref<string>,
  textAreaRef: Readonly<Ref<HTMLTextAreaElement | null>>,
  enabled: Readonly<Ref<boolean>>,
): { insert: (text: string) => void; editorActions: WalinePluginEditor; revision: Ref<number> } => {
  const revision = ref(0);
  watch(
    editor,
    () => {
      revision.value += 1;
    },
    { flush: 'sync' },
  );

  const insert = (text: string, after?: string): void => {
    const textArea = textAreaRef.value;
    if (!textArea) return;
    const { selectionStart: start, selectionEnd: end, scrollTop } = textArea;
    const replacement =
      after === undefined ? text : text + textArea.value.slice(start, end) + after;

    textArea.setRangeText(replacement, start, end, 'end');
    editor.value = textArea.value;
    textArea.focus();
    if (after !== undefined) textArea.setSelectionRange(start + text.length, end + text.length);
    textArea.scrollTop = scrollTop;
  };

  const editorActions: WalinePluginEditor = {
    focus() {
      if (enabled.value) textAreaRef.value?.focus();
    },
    insertText(text) {
      if (enabled.value) insert(text);
    },
    wrapSelection(before, after) {
      if (enabled.value) insert(before, after);
    },
  };

  return { insert, editorActions, revision };
};
