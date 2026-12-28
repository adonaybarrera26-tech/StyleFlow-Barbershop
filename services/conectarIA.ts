// Pantalla /conectar-ia: la persona autoriza a su IA (Claude) a consultar su negocio. Spec: .kiro/specs/39-conectar-ia/
//
// Usa su propia sesión, que vive solo en la memoria de esta pantalla (R2.7): no lee, guarda ni cierra la del panel
// (services/supabase.ts). Así nadie conecta su IA con el panel que la dueña dejó abierto (R2.2).
// Recibe la configuración como dato (sin importar constants.ts) para poder probarse.

const CLAUDE = 'https://claude.ai';

// El número de autorización que manda Supabase en la dirección, o null si no tiene forma de uno
export const readAuthorizationId = (search: string): string | null => {
  const id = new URLSearchParams(search).get('authorization_id') ?? '';
  return /^[A-Za-z0-9_-]{8,128}$/.test(id) ? id : null;
};

// ¿Es una dirección de Claude? Solo ahí se regresa (R2.4)
export const isClaudeUrl = (url: unknown): url is string => {
  try {
    return typeof url === 'string' && new URL(url).origin === CLAUDE;
  } catch {
    return false;
  }
};

export type SignInResult = { ok: true; token: string; email: string } | { ok: false; reason: 'credentials' | 'network' };
export type AuthorizationResult =
  | { kind: 'ask'; email: string; returnsTo: string }
  | { kind: 'redirect'; url: string }
  | { kind: 'expired' }
  | { kind: 'network' };

export interface AIAuthConfig {
  url: string; // proyecto de Supabase
  anonKey: string; // llave pública
  clientId: string; // app "Claude" registrada (constants.ts › IA_CLIENT_ID)
}

export const createAIAuth = (config: AIAuthConfig, request: typeof fetch = (...args) => fetch(...args)) => {
  const call = (path: string, init: { method: string; token?: string; body?: unknown }, maxMs = 15000): Promise<Response> =>
    request(`${config.url.replace(/\/+$/, '')}/auth/v1/${path}`, {
      method: init.method,
      headers: {
        apikey: config.anonKey,
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {})
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(maxMs)
    });
  const retryable = (res: Response): boolean => res.status >= 500 || res.status === 429;

  return {
    signIn: async (email: string, password: string): Promise<SignInResult> => {
      try {
        const res = await call('token?grant_type=password', { method: 'POST', body: { email, password } });
        if (retryable(res)) return { ok: false, reason: 'network' };
        if (!res.ok) return { ok: false, reason: 'credentials' };
        const data = await res.json();
        if (typeof data?.access_token !== 'string') return { ok: false, reason: 'network' };
        return { ok: true, token: data.access_token, email: data.user?.email || email };
      } catch {
        return { ok: false, reason: 'network' };
      }
    },

    // Cierra la sesión de esta pantalla. Si falla no pasa nada: el token nunca se guardó y vence solo. Con poco tiempo,
    // porque la persona está esperando para regresar a Claude.
    endSession: async (token: string): Promise<void> => {
      await call('logout?scope=local', { method: 'POST', token }, 3000).catch(() => undefined);
    },

    // Qué se está pidiendo autorizar. Cualquier cosa que no sea la app "Claude" registrada se trata como enlace vencido (R2.5).
    load: async (id: string, token: string): Promise<AuthorizationResult> => {
      try {
        const res = await call(`oauth/authorizations/${encodeURIComponent(id)}`, { method: 'GET', token });
        if (retryable(res)) return { kind: 'network' };
        if (!res.ok) return { kind: 'expired' };
        const data = await res.json();
        // Ya había autorizado antes: Supabase da directo la dirección de regreso (R2.6)
        if (data?.redirect_url !== undefined) return isClaudeUrl(data.redirect_url) ? { kind: 'redirect', url: data.redirect_url } : { kind: 'expired' };
        if (!config.clientId || data?.client?.id !== config.clientId || !isClaudeUrl(data?.redirect_uri)) return { kind: 'expired' };
        return { kind: 'ask', email: String(data.user?.email ?? ''), returnsTo: new URL(data.redirect_uri).hostname };
      } catch {
        return { kind: 'network' };
      }
    },

    decide: async (id: string, token: string, action: 'approve' | 'deny'): Promise<Exclude<AuthorizationResult, { kind: 'ask' }>> => {
      try {
        const res = await call(`oauth/authorizations/${encodeURIComponent(id)}/consent`, { method: 'POST', token, body: { action } });
        if (retryable(res)) return { kind: 'network' };
        if (!res.ok) return { kind: 'expired' };
        const url = (await res.json())?.redirect_url;
        return isClaudeUrl(url) ? { kind: 'redirect', url } : { kind: 'expired' };
      } catch {
        return { kind: 'network' };
      }
    }
  };
};
