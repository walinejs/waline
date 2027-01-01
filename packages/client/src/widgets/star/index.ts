import { createApp } from 'vue';
import type { ComponentPublicInstance } from 'vue';

import type { WalineIdentifierOptions } from '../../typings/index.js';
import { getRoot, resolveIdentifiers } from '../../utils/index.js';
import WalineStarWidget from './WalineStarWidget.vue';

/** Options for the star rating widget. */
export interface WalineStarOptions extends WalineIdentifierOptions {
  /** Element or CSS selector on which to mount the widget. */
  el?: string | HTMLElement;
  /** Language code used by the widget, such as `en` or `zh-CN`. */
  lang?: string;
  /** Waline server URL. */
  serverURL: string;

  /** Public site identifier. Omit to use the default site. */
  site_id?: string;
  /**
   * Callback invoked after the user submits a rating.
   *
   * @param score - The score selected by the user.
   */
  onRate?: (score: number) => void;
}
/** Star widget result. */
export interface WalineStarResult {
  /** Destroy star widget instance. */
  destroy: () => void;
}

export const Star = ({
  el,
  lang = navigator.language,
  serverURL,
  site_id,
  onRate,
  ...options
}: WalineStarOptions): WalineStarResult => {
  const root = getRoot(el);

  if (!root) {
    return {
      destroy: (): void => {
        // do nothing
      },
    };
  }

  const app = createApp(WalineStarWidget, {
    identifier: resolveIdentifiers(options).rawIdentifier,
    lang,
    serverURL,
    site_id,
    onRate,
  });

  app.mount(root) as ComponentPublicInstance;

  return {
    destroy: (): void => {
      app.unmount();
      root.innerHTML = '';
    },
  };
};
