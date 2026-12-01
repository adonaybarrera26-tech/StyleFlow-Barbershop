import { TURNSTILE_SITE_KEY } from '../constants';
import { isSupabaseEnabled } from './supabase';

// CAPTCHA de Cloudflare Turnstile. Solo se usa con Supabase y cuando hay llave del sitio en constants.ts;
// en modo demo (todo en el navegador) o con la llave vacía, la reserva funciona como antes, sin CAPTCHA.
export const isCaptchaEnabled = (): boolean => Boolean(TURNSTILE_SITE_KEY) && isSupabaseEnabled();

export interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loading: Promise<TurnstileApi> | null = null;

// Carga el script de Cloudflare una sola vez (hasta que alguien aparta, no se descarga nada)
export const loadTurnstile = (): Promise<TurnstileApi> => {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;

  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile);
      else {
        loading = null;
        reject(new Error('captcha_unavailable'));
      }
    };
    script.onerror = () => {
      loading = null; // se puede volver a intentar
      reject(new Error('captcha_unavailable'));
    };
    document.head.appendChild(script);
  });
  return loading;
};
