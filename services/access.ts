import { supabaseRequest, SupabaseError } from './supabase';

// Niveles de acceso al panel de un negocio. Cada nivel agrega a los de abajo (una cadena):
//  - Dueño (owner): todo, y agrega a cualquiera (otro Dueño, Gerencia, Recepción o Maestro).
//  - Gerencia (manager): la agenda, servicios, precios, horarios, sucursales, equipo y avisos. Agrega Recepción y Maestros.
//  - Recepción (reception): atiende la agenda y los clientes. No cambia la configuración ni ve los ingresos. Agrega Maestros.
//  - Maestro (teacher): ve solo su propia agenda y cambia su propio horario. Está ligado a su ficha de Equipo. No agrega a nadie.
// La base de datos es la que manda (ver "niveles de acceso" en supabase/schema.sql): lo que el panel esconde
// es solo para que cada quien vea lo suyo; aunque alguien lo intentara, la base de datos no le dejaría guardar.

export type AdminRole = 'owner' | 'manager' | 'reception' | 'teacher';

export const ROLE_ORDER: AdminRole[] = ['owner', 'manager', 'reception', 'teacher'];

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'Dueño',
  manager: 'Gerencia',
  reception: 'Recepción',
  teacher: 'Maestro'
};

export const ROLE_HINTS: Record<AdminRole, string> = {
  owner: 'Todo, y agrega a cualquier nivel.',
  manager: 'La agenda y también servicios, precios, horarios, equipo y avisos. Agrega Recepción y Maestros.',
  reception: 'Atiende la agenda y los clientes. Agrega Maestros.',
  teacher: 'Ve solo su agenda y cambia su propio horario.'
};

export const isAdminRole = (value: unknown): value is AdminRole =>
  value === 'owner' || value === 'manager' || value === 'reception' || value === 'teacher';

// ¿Puede cambiar servicios, precios, horarios, sucursales, equipo y avisos?
export const canManageBusiness = (role: AdminRole): boolean => role === 'owner' || role === 'manager';

// Niveles que cada uno puede dar (igual que can_grant_role en la base de datos)
export const rolesYouCanGrant = (role: AdminRole | null): AdminRole[] => {
  switch (role) {
    case 'owner':
      return ['owner', 'manager', 'reception', 'teacher'];
    case 'manager':
      return ['reception', 'teacher'];
    case 'reception':
      return ['teacher'];
    default:
      return [];
  }
};

// ¿Ve la sección de Accesos? Todos menos el Maestro
export const canManageAccess = (role: AdminRole | null): boolean => rolesYouCanGrant(role).length > 0;

export interface AdminAccessEntry {
  email: string;
  role: AdminRole;
  createdAt: string;
  isMe: boolean;
  professionalId: string | null; // ficha de Equipo (solo los Maestros)
  professionalName: string | null;
}

export interface MyAdminInfo {
  role: AdminRole;
  professionalId: string | null; // solo el Maestro tiene ficha propia
}

export interface InviteExtras {
  name?: string; // Maestro nuevo: nombre de su ficha de Equipo
  title?: string; // y su puesto o disciplina
  professionalId?: string; // o una ficha de Equipo que ya existe
}

export interface InviteResult {
  email: string;
  role: AdminRole;
  accountCreated: boolean; // ¿la cuenta era nueva?
  emailSent: boolean; // ¿salió el correo para crear contraseña? (solo si la cuenta era nueva)
  professionalId: string | null;
}

export const MAX_ADMINS = 30;

const rpc = <T>(name: string, body: Record<string, unknown>): Promise<T> =>
  supabaseRequest<T>(`/rest/v1/rpc/${name}`, { method: 'POST', asAdmin: true, body });

// Nivel de quien tiene la sesión iniciada (y su ficha, si es Maestro).
// Si no se puede saber, regresa null y el panel se queda con un nivel bajo.
export const getMyAdminInfo = async (businessId: string): Promise<MyAdminInfo | null> => {
  try {
    const info = await rpc<{ role?: unknown; professionalId?: unknown } | null>('my_admin_info', { p_business: businessId });
    if (!info || !isAdminRole(info.role)) return null;
    return { role: info.role, professionalId: typeof info.professionalId === 'string' ? info.professionalId : null };
  } catch (e) {
    return null;
  }
};

export const listAdmins = async (businessId: string): Promise<AdminAccessEntry[]> => {
  const rows = await rpc<AdminAccessEntry[]>('list_business_admins', { p_business: businessId });
  return Array.isArray(rows) ? rows.filter(r => isAdminRole(r.role)) : [];
};

// Agrega el acceso y le manda a la persona un correo para crear su contraseña (lo hace la función invite-admin)
export const inviteAdmin = (businessId: string, email: string, role: AdminRole, extras: InviteExtras = {}): Promise<InviteResult> => {
  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
  return supabaseRequest<InviteResult>('/functions/v1/invite-admin', {
    method: 'POST',
    asAdmin: true,
    body: { businessId, email, role, redirectTo, ...(role === 'teacher' ? extras : {}) }
  });
};

export const changeAdminRole = async (businessId: string, email: string, role: AdminRole): Promise<void> => {
  await rpc('set_business_admin_role', { p_business: businessId, p_email: email, p_role: role });
};

// Con deleteCard, si era Maestro y su ficha no tiene citas, también se borra la ficha de Equipo
export const removeAdmin = async (businessId: string, email: string, deleteCard = false): Promise<void> => {
  await rpc('remove_business_admin', { p_business: businessId, p_email: email, p_delete_card: deleteCard });
};

// Texto en español para cada error que regresan la base de datos y la función de invitación
export const accessErrorMessage = (error: unknown): string => {
  const code = error instanceof SupabaseError ? error.message : error instanceof Error ? error.message : '';
  switch (code) {
    case 'forbidden':
      return 'Tu nivel no permite ese cambio.';
    case 'already_admin':
      return 'Ese correo ya tiene acceso a este panel.';
    case 'invalid_email':
      return 'Revisa el correo: parece que está incompleto.';
    case 'invalid_role':
      return 'Elige un nivel de acceso.';
    case 'invalid_name':
      return 'Escribe el nombre del maestro (máximo 80 letras).';
    case 'invalid_title':
      return 'El puesto o disciplina es muy largo (máximo 60 letras).';
    case 'invalid_professional':
      return 'Esa ficha de Equipo ya no existe. Actualiza la lista.';
    case 'professional_taken':
      return 'Esa ficha de Equipo ya tiene un maestro con acceso.';
    case 'limit_reached':
      return `Se llegó al máximo de ${MAX_ADMINS} accesos. Quita alguno para agregar otro.`;
    case 'cannot_change_self':
      return 'No puedes cambiar ni quitar tu propio acceso. Pídeselo a otra persona de un nivel más alto.';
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
