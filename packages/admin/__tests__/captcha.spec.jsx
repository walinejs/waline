// @vitest-environment jsdom
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import Login from '../src/pages/login/index.jsx';
import Register from '../src/pages/register/index.jsx';
import { store } from '../src/store/index.js';

vi.mock(import('../src/components/Header.jsx'), () => ({ default: () => null }));
vi.mock(import('../src/i18n.js'), () => ({ default: { language: 'en' } }));
const translate = (key) => key;
// oxlint-disable-next-line id-length -- i18next's translation function.
vi.mock(import('react-i18next'), () => ({ useTranslation: () => ({ t: translate }) }));

const mountForm = async (Page) => {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  onTestFinished(() => {
    root.unmount();
    el.remove();
    store.dispatch.user.setUser(null);
    vi.unstubAllGlobals();
  });
  root.render(
    <Provider store={store}>
      <MemoryRouter>
        <Page />
      </MemoryRouter>
    </Provider>,
  );
  await vi.waitFor(() => expect(el.querySelector('form')).toBeTruthy());
  const form = el.querySelector('form');
  // jsdom does not expose named controls directly on the form.
  for (const input of form.querySelectorAll('input[name]')) {
    form[input.name] = input;
  }
  form.email.value = 'user@example.org';
  form.password.value = 'password';
  if (Page === Register) {
    form.nick.value = 'Guest';
    form['password-again'].value = form.password.value;
  }
  return form;
};

describe('dashboard CAPTCHA', () => {
  it.each([
    { Page: Login, action: 'login', endpoint: 'token' },
    { Page: Register, action: 'register', endpoint: 'user' },
  ])('submits a reCAPTCHA v3 token for $action', async ({ Page, action, endpoint }) => {
    const execute = vi.fn().mockResolvedValue('captcha-token');
    const transport = vi.fn().mockResolvedValue(Response.json({ errno: 0, data: {} }));
    vi.stubGlobal('fetch', transport);
    vi.stubGlobal('serverURL', '/api/');
    vi.stubGlobal('oauthServices', []);
    vi.stubGlobal('captcha', { provider: 'recaptcha-v3', sitekey: 'public' });
    vi.stubGlobal('grecaptcha', { ready: queueMicrotask, execute });

    const form = await mountForm(Page);
    form.requestSubmit();

    await vi.waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
    expect(execute).toHaveBeenCalledExactlyOnceWith('public', { action });
    const [[url, request]] = transport.mock.calls;
    expect(url).toBe(`/api/${endpoint}?lang=en`);
    expect(request.method).toBe('POST');
    expect(JSON.parse(request.body)).toMatchObject({
      email: 'user@example.org',
      password: 'password',
      captcha: 'captcha-token',
    });
  });
});
