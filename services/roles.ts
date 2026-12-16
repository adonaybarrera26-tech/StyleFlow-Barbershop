// Niveles de acceso al panel de un negocio. Cada nivel agrega a los de abajo (una cadena):
//  - Dueño (owner): todo, y agrega a cualquiera (otro Dueño, Gerencia, Recepción o Maestro).
//  - Gerencia (manager): la agenda, servicios, precios, horarios, sucursales, equipo y avisos. Agrega Recepción y Maestros.
//  - Recepción (reception): atiende la agenda y los clientes. No cambia la configuración ni ve los ingresos. Agrega Maestros.
//  - Maestro (teacher): ve solo su propia agenda y cambia su propio horario. Está ligado a su ficha de Equipo. No agrega a nadie.
// El nivel Maestro es solo de los negocios de clases (services/classes.ts): en los demás giros la pantalla no lo ofrece
// ni lo explica (spec #23). La base de datos es la que manda (ver "niveles de acceso" en supabase/schema.sql): lo que el
// panel esconde es solo para que cada quien vea lo suyo; aunque alguien lo intentara, la base de datos no le dejaría guardar.
// Sin imports a propósito: así las pruebas lo pueden cargar sin constants.ts.

export type AdminRole = 'owner' | 'manager' | 'reception' | 'teacher';

export const ROLE_ORDER: AdminRole[] = ['owner', 'manager', 'reception', 'teacher'];

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: 'Dueño',
  manager: 'Gerencia',
  reception: 'Recepción',
  teacher: 'Maestro'
};

const HINTS_CLASSES: Record<AdminRole, string> = {
  owner: 'Todo, y agrega a cualquier nivel.',
  manager: 'La agenda y también servicios, precios, horarios, equipo y avisos. Agrega Recepción y Maestros.',
  reception: 'Atiende la agenda y los clientes. Agrega Maestros.',
  teacher: 'Ve solo su agenda y cambia su propio horario.'
};

// Fuera de los estudios no se habla del Maestro
const HINTS_APPOINTMENTS: Record<AdminRole, string> = {
  ...HINTS_CLASSES,
  manager: 'La agenda y también servicios, precios, horarios, equipo y avisos. Agrega Recepción.',
  reception: 'Atiende la agenda y los clientes.'
};

export const isAdminRole = (value: unknown): value is AdminRole =>
  value === 'owner' || value === 'manager' || value === 'reception' || value === 'teacher';

// ¿Puede cambiar servicios, precios, horarios, sucursales, equipo y avisos?
export const canManageBusiness = (role: AdminRole): boolean => role === 'owner' || role === 'manager';

// Niveles que cada uno puede dar en un estudio (igual que can_grant_role en la base de datos).
// Fuera de los estudios, los mismos sin el Maestro.
export const rolesYouCanGrant = (role: AdminRole | null, classBusiness: boolean): AdminRole[] => {
  let roles: AdminRole[];
  switch (role) {
    case 'owner':
      roles = ['owner', 'manager', 'reception', 'teacher'];
      break;
    case 'manager':
      roles = ['reception', 'teacher'];
      break;
    case 'reception':
      roles = ['teacher'];
      break;
    default:
      roles = [];
  }
  return classBusiness ? roles : roles.filter(r => r !== 'teacher');
};

// ¿Ve la sección de Accesos? Quien tenga algún nivel que dar. Fuera de los estudios, Recepción ya no
// (ve "Mi cuenta") y el Maestro nunca.
export const canManageAccess = (role: AdminRole | null, classBusiness: boolean): boolean =>
  rolesYouCanGrant(role, classBusiness).length > 0;

// Niveles de la lista que explica qué hace cada uno
export const rolesToExplain = (classBusiness: boolean): AdminRole[] =>
  classBusiness ? ROLE_ORDER : ROLE_ORDER.filter(r => r !== 'teacher');

// Ayuda de cada nivel (en la lista y debajo del selector)
export const roleHints = (classBusiness: boolean): Record<AdminRole, string> =>
  classBusiness ? HINTS_CLASSES : HINTS_APPOINTMENTS;

// Pestaña "Clases" (spec #22, R1.1): negocios de clases con plan Completa, para Dueño, Gerencia y Recepción.
// El Maestro ve sus clases fijas en "Mi horario".
export const canSeeClassesTab = (role: AdminRole | null, plan: string, classBusiness: boolean): boolean =>
  classBusiness && plan === 'completa' && (role === 'owner' || role === 'manager' || role === 'reception');
