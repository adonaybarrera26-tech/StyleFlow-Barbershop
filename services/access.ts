import { supabaseRequest, SupabaseError } from './supabase';

// Niveles de acceso al panel de un negocio.
//  - Dueño (owner): todo, y además agrega, cambia y quita accesos.
//  - Gerencia (manager): la agenda y también servicios, precios, horarios, sucursales, equipo y avisos.
//  - Recepción (reception): solo atiende la agenda y los clientes. No cambia la configuración ni ve los ingresos del Resumen.
// La base de datos es la que manda (ver "niveles de acceso" en supabase/schema.sql): lo que el panel esconde
// es solo para que cada quien vea lo suyo; aunque alguien lo intentara, la base de datos no le dejaría guardar.

export type AdminRole = 'owner' | 'manager' | 'reception';

export const ROLE_ORDER: AdminRole[] = ['owner', 'manager', 'reception'];

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'Dueño',
  manager: 'Gerencia',
  reception: 'Recepción'
};

export const ROLE_HINTS: Record<AdminRole, string> = {
  owner: 'Todo, y agrega o quita accesos.',
  manager: 'La agenda y también servicios, precios, horarios, equipo y avisos.',
  reception: 'Solo atiende la agenda y los clientes.'
};

export const isAdminRole = (value: unknown): value is AdminRole => value === 'owner' || value === 'manager' || value === 'reception';

// ¿Puede cambiar servicios, precios, horarios, sucursales, equipo y avisos?
export const canManageBusiness = (role: AdminRole): boolean => role === 'owner' || role === 'manager';

export interface AdminAccessEntry {
  email: string;
  role: AdminRole;
  createdAt: string;
  isMe: boolean;
}

export interface InviteResult {
  email: string;
  role: AdminRole;
  accountCreated: boolean; // ¿la cuenta era nueva?
  emailSent: boolean; // ¿salió el correo para crear contraseña? (solo si la cuenta era nueva)
}

const rpc = <T>(name: string, body: Record<string, unknown>): Promise<T> =>
  supabaseRequest<T>(`/rest/v1/rpc/${name}`, { method: 'POST', asAdmin: true, body });

// Nivel de quien tiene la sesión iniciada. Si no se puede saber, regresa null y el panel se queda con el nivel más bajo.
export const getMyAdminRole = async (businessId: string): Promise<AdminRole | null> => {
  try {
    const role = await rpc<string | null>('my_admin_role', { p_business: businessId });
    return isAdminRole(role) ? role : null;
  } catch (e) {
    return null;
  }
};

export const listAdmins = async (businessId: string): Promise<AdminAccessEntry[]> => {
  const rows = await rpc<AdminAccessEntry[]>('list_business_admins', { p_business: businessId });
  return Array.isArray(rows) ? rows.filter(r => isAdminRole(r.role)) : [];
};

// Agrega el acceso y le manda a la persona un correo para crear su contraseña (lo hace la función invite-admin)
export const inviteAdmin = (businessId: string, email: string, role: AdminRole): Promise<InviteResult> => {
  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
  return supabaseRequest<InviteResult>('/functions/v1/invite-admin', {
    method: 'POST',
    asAdmin: true,
    body: { businessId, email, role, redirectTo }
  });
};

export const changeAdminRole = async (businessId: string, email: string, role: AdminRole): Promise<void> => {
  await rpc('set_business_admin_role', { p_business: businessId, p_email: email, p_role: role });
};

export const removeAdmin = async (businessId: string, email: string): Promise<void> => {
  await rpc('remove_business_admin', { p_business: businessId, p_email: email });
};

// Texto en español para cada error que regresan la base de datos y la función de invitación
export const accessErrorMessage = (error: unknown): string => {
  const code = error instanceof SupabaseError ? error.message : error instanceof Error ? error.message : '';
  switch (code) {
    case 'forbidden':
      return 'Solo el Dueño puede cambiar los accesos.';
    case 'already_admin':
      return 'Ese correo ya tiene acceso a este panel.';
    case 'invalid_email':
      return 'Revisa el correo: parece que está incompleto.';
    case 'invalid_role':
      return 'Elige un nivel de acceso.';
    case 'limit_reached':
      return 'Se llegó al máximo de 10 accesos. Quita alguno para agregar otro.';
    case 'cannot_change_self':
      return 'No puedes cambiar ni quitar tu propio acceso. Pídeselo a otro Dueño.';
    case 'not_found':
      return 'Ese acceso ya no existe. Actualiza la lista.';
    case 'last_owner':
      return 'Tiene que quedar al menos un Dueño.';
    case 'user_create_failed':
      return 'No se pudo crear la cuenta de esa persona, así que no se agregó el acceso. Intenta de nuevo en un momento.';
    case 'session_required':
    case 'session_expired':
      return 'Tu sesión terminó. Entra de nuevo e inténtalo otra vez.';
    default:
      return 'No se pudo completar. Intenta de nuevo en un momento.';
  }
};
