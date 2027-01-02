import type { WalineComment } from '@waline/api';
import type { InjectionKey, Ref } from 'vue';
import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';

import type { WalinePluginEditorHost, WalinePluginPage } from '../plugin/types.js';

interface Panel {
  key: number;
  target: HTMLElement;
  draft: Ref<string>;
}

interface InlineEditor {
  owner: symbol;
  mode: 'edit' | 'reply';
  comment: WalineComment;
  draft?: Ref<string>;
}

interface EditorSessions {
  panel: Ref<Panel | undefined>;
  inline: Ref<InlineEditor | undefined>;
  select: (owner: symbol, mode: InlineEditor['mode'], comment: WalineComment | null) => void;
  editor: (name: string) => WalinePluginEditorHost;
  reset: () => void;
  clear: () => void;
}

export const editorSessionsKey: InjectionKey<EditorSessions> = Symbol('waline-editors');
export const embeddedListKey: InjectionKey<boolean> = Symbol('waline-embedded-list');

export const useEditorSessions = (
  page: WalinePluginPage,
  enabled: boolean,
  focus: () => void,
  closeAnnotation: () => void,
): EditorSessions => {
  const drafts = new Map<string, Ref<string>>();
  const panel = shallowRef<Panel>();
  const inline = shallowRef<InlineEditor>();
  let nextKey = 0;

  const reset = (): void => {
    panel.value = undefined;
    inline.value = undefined;
  };

  const clear = (): void => {
    reset();
    drafts.clear();
  };
  onBeforeUnmount(clear);

  const inlineKey = (mode: InlineEditor['mode'], id: WalineComment['id']): string =>
    JSON.stringify([page.serverURL, page.site_id, page.identifier, mode, id]);

  const draft = (key: string, initial = ''): Ref<string> => {
    let saved = drafts.get(key);
    if (!saved) {
      saved = ref(initial);
      drafts.set(key, saved);
    }

    return saved;
  };

  const select = (owner: symbol, mode: 'edit' | 'reply', comment: WalineComment | null): void => {
    if (!comment) {
      if (inline.value?.owner === owner) {
        drafts.delete(inlineKey(mode, inline.value.comment.id));
        inline.value = undefined;
      }
      return;
    }
    if (enabled) closeAnnotation();
    inline.value = {
      owner,
      mode,
      comment,
      draft: enabled
        ? draft(inlineKey(mode, comment.id), mode === 'edit' ? comment.orig : '')
        : undefined,
    };
  };

  const editor = (name: string): WalinePluginEditorHost => ({
    open({ target, draftKey }): ReturnType<WalinePluginEditorHost['open']> {
      page.signal.throwIfAborted();
      closeAnnotation();
      inline.value = undefined;
      nextKey += 1;
      const key = nextKey;
      panel.value = {
        key,
        target,
        draft: draft(
          JSON.stringify([page.serverURL, page.site_id, page.identifier, 'plugin', name, draftKey]),
        ),
      };

      return {
        focus(): void {
          void nextTick(() => {
            if (panel.value?.key === key) focus();
          });
        },
        close(): void {
          if (panel.value?.key === key) panel.value = undefined;
        },
      };
    },
  });

  return { panel, inline, select, editor, reset, clear };
};
