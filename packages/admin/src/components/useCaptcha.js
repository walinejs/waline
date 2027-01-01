import { getCaptchaFields } from '@waline/api/captcha';
import { useEffect, useRef } from 'react';

export const useCaptcha = () => {
  const captchaRef = useRef(null);
  const pending = useRef(null);

  useEffect(() => () => pending.current?.abort(), []);

  const execute = (action) => {
    pending.current?.abort();
    pending.current = new AbortController();
    return getCaptchaFields(window, captchaRef.current, action, pending.current.signal);
  };

  return { captchaRef, execute };
};
