import type { WalinePlugin } from '@waline/client/plugin';

import { formattingLocales } from './locales.mjs';

import './formatting.css';

export function formatting(): WalinePlugin {
  return {
    name: 'formatting',
    apiVersion: 1,
    locales: formattingLocales,
    setup(ctx) {
      const { h } = ctx.runtime;

      return {
        slots: {
          'editor.toolbar': ({ editor, enabled }) =>
            h(
              'button',
              {
                type: 'button',
                class: 'wl-formatting-bold',
                disabled: !enabled,
                onClick: () => editor.wrapSelection('**', '**'),
              },
              ctx.t('bold'),
            ),
        },
      };
    },
  };
}
