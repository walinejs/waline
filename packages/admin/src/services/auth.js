import request from '../utils/request.js';

export const login = ({ email, password, code, captcha, recaptchaV3, turnstile }) =>
  request({
    url: 'token',
    method: 'POST',
    body: { email, password, code, captcha, recaptchaV3, turnstile },
  });

export const logout = () => {
  window.TOKEN = null;
  sessionStorage.removeItem('TOKEN');
  localStorage.removeItem('TOKEN');
};

export const register = (user) => request({ url: 'user', method: 'POST', body: user });

export const forgot = ({ email }) =>
  request({
    url: 'user/password',
    method: 'PUT',
    body: { email },
  });

export const getUserInfo = async () => {
  try {
    return await request('token');
  } catch (err) {
    logout();
    throw err;
  }
};
