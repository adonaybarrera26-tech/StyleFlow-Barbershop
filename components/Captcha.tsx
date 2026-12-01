import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { TURNSTILE_SITE_KEY } from '../constants';
import { loadTurnstile } from '../services/turnstile';

// Casilla de Cloudflare Turnstile. Casi nadie la ve: solo aparece si Cloudflare necesita una comprobación extra.
// La pantalla de reservar pide el token con getToken() al confirmar y llama reset() al terminar
// (cada token sirve una sola vez).

export interface CaptchaHandle {
  // Espera el token (hasta 25 segundos). Si Cloudflare no responde, falla con 'captcha_unavailable'.
  getToken: () => Promise<string>;
  reset: () => void;
}

interface Waiter {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  timer: number;
}

const Captcha = forwardRef<CaptchaHandle, { language?: 'es' | 'en' }>(({ language = 'es' }, ref) => {
  const box = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef('');
  const broken = useRef(false);
  const waiters = useRef<Waiter[]>([]);

  const settle = (fn: (waiter: Waiter) => void) => {
    const pending = waiters.current;
    waiters.current = [];
    pending.forEach(waiter => {
      window.clearTimeout(waiter.timer);
      fn(waiter);
    });
  };

  useEffect(() => {
    let cancelled = false;

    loadTurnstile()
      .then(api => {
        if (cancelled || !box.current) return;
        widgetId.current = api.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          appearance: 'interaction-only',
          theme: 'dark',
          language,
          callback: (value: string) => {
            token.current = value;
            broken.current = false;
            settle(waiter => waiter.resolve(value));
          },
          'expired-callback': () => {
            token.current = '';
          },
          'error-callback': () => {
            token.current = '';
            broken.current = true;
            settle(waiter => waiter.reject(new Error('captcha_unavailable')));
            return true;
          }
        });
      })
      .catch(() => {
        broken.current = true;
        settle(waiter => waiter.reject(new Error('captcha_unavailable')));
      });

    return () => {
      cancelled = true;
      settle(waiter => waiter.reject(new Error('captcha_unavailable')));
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
    // El widget se crea una sola vez al abrir la pantalla
  }, []);

  useImperativeHandle(ref, () => ({
    getToken: () => {
      if (token.current) return Promise.resolve(token.current);
      if (broken.current) return Promise.reject(new Error('captcha_unavailable'));
      return new Promise<string>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          waiters.current = waiters.current.filter(w => w.timer !== timer);
          reject(new Error('captcha_unavailable'));
        }, 25000);
        waiters.current.push({ resolve, reject, timer });
      });
    },
    reset: () => {
      token.current = '';
      if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
    }
  }));

  return <div ref={box} className="flex justify-center" />;
});

Captcha.displayName = 'Captcha';

export default Captcha;
