import type { App } from 'vue';
import { createApp, h, onWatcherCleanup, reactive, watchEffect } from 'vue';

import { commentCount } from './comment.js';
import Waline from './components/WalineComment.vue';
import { pageviewCount } from './pageview.js';
import type { WalineInitOptions } from './typings/index.js';
import { getRoot, isString, resolveIdentifiers } from './utils/index.js';

export interface WalineInstance {
  /**
   * Waline 被挂载到的元素
   *
   * 当通过 `el: null` 初始化，值为 `null` Element where Waline is mounted
   *
   * When initialized with `el: null`, it will be `null`
   */
  el: HTMLElement | null;

  /**
   * 更新 Waline 实例
   *
   * 未指定 `identifier` 或旧选项 `path` 时，使用当前的 `window.location.pathname`。 启用插件时，仅更改语言、翻译或主题会保留当前讨论。
   *
   * Omitting both `identifier` and the legacy `path` resets the discussion to
   * `window.location.pathname`. With plugins, display-only changes preserve the current
   * discussion.
   */
  update: (newOptions?: Partial<Omit<WalineInitOptions, 'el' | 'plugins'>>) => void;

  /**
   * 取消挂载并摧毁 Waline 实例
   *
   * Unmount and destroy Waline instance
   */
  destroy: () => void;
}

export const init = ({
  el = '#waline',
  comment = false,
  pageview = false,
  ...options
}: WalineInitOptions): WalineInstance | null => {
  const { props: initProps, ...identifiers } = resolveIdentifiers(options);

  // check el element
  // oxlint-disable-next-line typescript/strict-boolean-expressions
  const root = el ? getRoot(el) : null;

  // check root
  // oxlint-disable-next-line typescript/strict-boolean-expressions
  if (el && !root) {
    throw new Error(`Option 'el' do not match any domElement!`);
  }

  // check serverURL
  if (!initProps.serverURL) {
    throw new Error("Option 'serverURL' is missing!");
  }

  const props = reactive({ ...initProps });
  const state = reactive({ comment, pageview, ...identifiers });

  const updateCommentCount = (): void => {
    // oxlint-disable-next-line typescript/strict-boolean-expressions
    if (state.comment) {
      onWatcherCleanup(
        commentCount({
          serverURL: props.serverURL,
          site_id: props.site_id,
          identifier: state.identifier,
          ...(isString(state.comment) ? { selector: state.comment } : {}),
        }),
      );
    }
  };

  const updatePageviewCount = (): void => {
    // oxlint-disable-next-line typescript/strict-boolean-expressions
    if (state.pageview) {
      onWatcherCleanup(
        pageviewCount({
          serverURL: props.serverURL,
          site_id: props.site_id,
          identifier: state.rawIdentifier,
          ...(isString(state.pageview) ? { selector: state.pageview } : {}),
        }),
      );
    }
  };

  let app: App<Element> | null = null;

  if (root) {
    app = createApp(() => h(Waline, { identifier: state.identifier, ...props }));

    app.mount(root);
  }

  const stopComment = watchEffect(updateCommentCount);
  const stopPageview = watchEffect(updatePageviewCount);

  return {
    el: root,
    update: ({
      comment,
      pageview,
      ...options
    }: Partial<Omit<WalineInitOptions, 'el' | 'plugins'>> = {}): void => {
      const keys = Object.keys(options);
      const displayOnly =
        Boolean(props.plugins?.length) &&
        keys.length > 0 &&
        keys.every((key) => ['lang', 'locale', 'dark', 'plugins'].includes(key));
      const { props: newProps, ...next } = resolveIdentifiers(options);
      if (displayOnly) {
        next.identifier = state.identifier;
        next.rawIdentifier = state.rawIdentifier;
      }

      if (
        next.identifier !== state.identifier ||
        ('site_id' in newProps && newProps.site_id !== props.site_id) ||
        ('serverURL' in newProps && newProps.serverURL !== props.serverURL)
      ) {
        // Page metadata belongs to one discussion, even when a SPA reuses the instance.
        props.page = undefined;
      }

      Object.entries(newProps).forEach(([key, value]) => {
        if (key === 'plugins') return;
        // @ts-expect-error: index signature
        props[key] = value;
      });

      Object.assign(state, next);
      if (comment != null) {
        state.comment = comment;
      }
      if (pageview != null) {
        state.pageview = pageview;
      }
    },
    destroy: (): void => {
      app?.unmount();
      app = null;
      stopComment();
      stopPageview();
    },
  };
};
