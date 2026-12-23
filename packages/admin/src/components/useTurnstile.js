import { useEffect, useRef, useState } from 'react';

import useScript from './useScript.js';

export const useTurnstile = ({ sitekey, checkForExisting = true }) => {
  const [turnstile, setTurnstile] = useState();
  const widgetId = useRef();

  useScript({
    src: window.turnstileKey ? `https://challenges.cloudflare.com/turnstile/v0/api.js` : undefined,
    onload: () =>
      window.turnstile.ready(() => {
        setTurnstile(window.turnstile);
      }),
    async: false,
    checkForExisting,
  });

  useEffect(() => {
    if (!window.turnstile) {
      return;
    }

    window.turnstile.ready(() => {
      setTurnstile(window.turnstile);
    });
  }, []);

  return (action) =>
    new Promise((resolve, reject) => {
      if (!turnstile) {
        reject(new Error('Turnstile script not available'));

        return;
      }

      // Turnstile rejects a second render in the same container, and a token is only valid once.
      if (widgetId.current !== undefined) {
        turnstile.remove(widgetId.current);
      }

      widgetId.current = turnstile.render('.captcha-container', {
        sitekey,
        action,
        callback: resolve,
      });
    });
};
