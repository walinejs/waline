import type { WalineUser } from '@waline/api';
import { getUserList } from '@waline/api';

import { getLocale } from '../config/index.js';
import type { WalineLocale } from '../typings/index.js';
import { getRoot } from '../utils/index.js';

export interface WalineUserListOptions {
  /**
   * Waline 服务端地址
   *
   * Waline serverURL
   */
  serverURL: string;

  /** Public site identifier. Omit to use the default site. */
  site_id?: string;

  /**
   * 获取用户列表的数量
   *
   * Fetch number of user list
   */
  count: number;

  /**
   * 需要挂载的元素
   *
   * Element to be mounted
   */
  el?: string | HTMLElement;

  /**
   * 错误提示消息所使用的语言
   *
   * Language of error message
   *
   * @default navigator.language
   */
  lang?: string;

  /**
   * 自定义 waline 语言显示
   *
   * @see [自定义语言](https://waline.js.org/guide/features/i18n.html)
   *
   * Custom display language in waline
   * @see [I18n](https://waline.js.org/en/guide/features/i18n.html)
   */
  locale?: WalineLocale;

  /**
   * 列表模式还是头像墙模式
   *
   * List mode or avatar wall mode
   *
   * @default 'list'
   */
  mode?: 'list' | 'wall';
}

export interface WalineUserListResult {
  /**
   * 用户数据
   *
   * User Data
   */
  users: WalineUser[];

  /**
   * 取消挂载挂件
   *
   * Umount widget
   */
  destroy: () => void;
}

const getHttpUrl = (value: string, base: string): string | null => {
  if (!value?.trim()) return null;

  try {
    const url = new URL(value, base);

    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

export const UserList = ({
  el,
  serverURL,
  site_id,
  count,
  locale,
  lang = navigator.language,
  mode = 'list',
}: WalineUserListOptions): Promise<WalineUserListResult> => {
  const root = getRoot(el);
  const controller = new AbortController();

  return getUserList({
    serverURL,
    site_id,
    pageSize: count,
    lang,
    signal: controller.signal,
  }).then((users) => {
    if (!root || users.length === 0) {
      return {
        users,
        destroy: (): void => {
          controller.abort();
        },
      };
    }

    const localeData = {
      ...getLocale(lang),
      ...(typeof locale === 'object' ? locale : {}),
    };

    const document = root.ownerDocument;
    const list = document.createElement('ul');
    list.className = `wl-user-${mode}`;

    const createBadge = (text: string, className = 'wl-badge'): HTMLSpanElement => {
      const badge = document.createElement('span');
      badge.className = className;
      badge.textContent = text;

      return badge;
    };

    const createAvatar = (user: WalineUser, rank: number): HTMLDivElement => {
      const avatar = document.createElement('div');
      const image = document.createElement('img');
      const src = getHttpUrl(user.avatar, document.baseURI);

      avatar.className = 'wl-user-avatar';
      if (src) image.src = src;
      image.alt = user.nick;
      avatar.append(image, createBadge(String(rank), 'wl-user-badge'));

      return avatar;
    };

    const createMeta = (user: WalineUser): HTMLDivElement => {
      const name = document.createElement('div');
      name.className = 'wl-user-name';
      name.textContent = user.nick;

      if (typeof user.level === 'number') {
        name.append(createBadge(localeData[`level${user.level}`] ?? `Level ${user.level}`));
      }
      if (user.label) name.append(createBadge(user.label));

      const meta = document.createElement('div');
      meta.className = 'wl-user-meta';
      meta.append(name);
      if (user.link) meta.append(user.link);

      return meta;
    };

    for (const [index, user] of users.entries()) {
      const item = document.createElement('li');
      item.className = 'wl-user-item';
      item.setAttribute('aria-label', user.nick);

      const avatar = createAvatar(user, index + 1);
      const meta = createMeta(user);
      const href = getHttpUrl(user.link, document.baseURI);

      if (href) {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.append(avatar, meta);
        item.append(link);
      } else {
        item.append(avatar, meta);
      }
      list.append(item);
    }

    root.replaceChildren(list);

    return {
      users,
      destroy: (): void => {
        controller.abort();
        root.replaceChildren();
      },
    };
  });
};
