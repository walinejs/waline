import type { WalinePlugin } from '@waline/client/plugin';

import { panelLocales } from './locales.mjs';

import './panel.css';

export function panel(): WalinePlugin {
  return {
    name: 'panel',
    apiVersion: 1,
    locales: panelLocales,
    setup(ctx) {
      const { h, ref } = ctx.runtime;
      const dialog = ref<HTMLDialogElement>();
      const target = ref<HTMLElement>();
      const visible = ref(false);
      const copied = ref<string>();
      let session: ReturnType<typeof ctx.editor.open> | undefined;

      const button = (key: string, onClick: () => void) =>
        h('button', { type: 'button', class: 'wl-discussion-action', onClick }, ctx.t(key));

      function open() {
        if (!dialog.value || !target.value) return;

        if (!dialog.value.open) dialog.value.showModal();
        visible.value = true;
        session = ctx.editor.open({ target: target.value, draftKey: 'discussion' });
        session.focus();
      }

      function close() {
        session?.close();
        session = undefined;
        dialog.value?.close();
        visible.value = false;
        copied.value = undefined;
      }

      async function copy(id: string) {
        const { signal } = ctx.page;
        const url = new URL(location.href);
        url.searchParams.delete('token');
        url.searchParams.set('waline-comment', id);
        if (!/^#!?\//u.test(url.hash)) url.hash = '';
        try {
          await navigator.clipboard.writeText(url.href);
          if (!signal.aborted) copied.value = id;
        } catch {
          if (!signal.aborted) window.prompt(ctx.t('copy'), url.href);
        }
      }

      ctx.onDispose(close);
      return {
        hooks: { onPageChange: close, onSessionChange: close },
        slots: {
          'root.before': () => button('open', open),
          'root.overlay': () =>
            h(
              'dialog',
              { ref: dialog, class: 'wl-discussion', onClose: close, 'aria-label': ctx.t('open') },
              [
                button('close', close),
                h('div', { ref: target, class: 'wl-discussion-editor' }),
                button('post', open),
                visible.value && h(ctx.components.CommentList, { comments: ctx.comments.list }),
              ],
            ),
          'comment.actions': ({ comment }) => {
            const id = String(comment.id);
            return button(copied.value === id ? 'copied' : 'copy', () => copy(id));
          },
        },
      };
    },
  };
}
