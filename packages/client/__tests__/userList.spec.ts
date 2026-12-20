// @vitest-environment jsdom
import type { WalineUser } from '@waline/api';
import { getUserList } from '@waline/api';
import { describe, expect, it, vi } from 'vitest';

import type { WalineUserListResult } from '../src/widgets/userList.js';
import { UserList as renderUserList } from '../src/widgets/userList.js';

vi.mock(import('@waline/api'), () => ({ getUserList: vi.fn<typeof getUserList>() }));

const render = async (
  fields: Partial<WalineUser>,
  mode?: 'list' | 'wall',
): Promise<{ root: HTMLElement; result: WalineUserListResult }> => {
  const root = document.createElement('div');
  vi.mocked(getUserList).mockResolvedValueOnce([
    { nick: 'Reader', count: 10, avatar: '', link: '', ...fields },
  ]);
  const result = await renderUserList({
    el: root,
    serverURL: 'https://comments.example',
    count: 10,
    mode,
  });

  return { root, result };
};

describe('user list', () => {
  it('keeps nicknames and labels literal in text and attributes', async () => {
    const nick = 'Reader"><b>Nickname</b>';
    const label = '<em>Label</em>';
    const { root } = await render({ nick, label });

    expect(root.querySelector('li')?.getAttribute('aria-label')).toBe(nick);
    expect(root.querySelector('img')?.alt).toBe(nick);
    expect(root.querySelector('.wl-user-name')?.textContent).toBe(nick + label);
    expect(root.querySelector('.wl-badge')?.textContent).toBe(label);
    expect(root.querySelector('b, em')).toBeNull();
  });

  it('never parses links or avatars as extra attributes or elements', async () => {
    const link = 'https://blog.example/" data-extra="link"><b>Link</b>';
    const avatar = 'https://blog.example/avatar" data-extra="avatar';
    const { root } = await render({ link, avatar }, 'wall');

    expect(root.querySelector('[data-extra], b')).toBeNull();
    expect(root.querySelector('.wl-user-meta')?.textContent).toContain(link);
  });

  // oxlint-disable-next-line no-script-url -- Inert protocol fixture for URL validation.
  it.each(['', '  ', 'JaVaScRiPt:', 'data:text/plain,example', 'file:///example', 'https://['])(
    'disables unsafe or invalid links and avatars: %s',
    async (url) => {
      const { root } = await render({ link: url, avatar: url });

      expect(root.querySelector('a[href]')).toBeNull();
      expect(root.querySelector('img')?.hasAttribute('src')).toBe(false);
    },
  );

  it.each([
    ['https://blog.example/post', '/avatar.png'],
    ['//blog.example/post', 'http://blog.example/avatar.png'],
  ])('preserves safe profile links and avatars: %s', async (link, avatar) => {
    const { root } = await render({ link, avatar });

    expect(root.querySelector('a')?.href).toBe(new URL(link, document.baseURI).href);
    expect(root.querySelector('img')?.src).toBe(new URL(avatar, document.baseURI).href);
  });

  it.each(['list', 'wall'] as const)('renders and clears the %s widget', async (mode) => {
    const { root, result } = await render({ level: 10, label: 'Editor' }, mode);

    expect(root.querySelector('ul')?.className).toBe(`wl-user-${mode}`);
    expect(root.querySelector('.wl-user-badge')?.textContent).toBe('1');
    expect(root.querySelector('.wl-user-name')?.textContent).toBe('ReaderLevel 10Editor');

    result.destroy();

    expect(root.childNodes).toHaveLength(0);
  });
});
