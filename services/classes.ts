// ¿El negocio es de clases? Los estudios de pole, yoga o baile apartan clases con cupo y maestro;
// los demás giros son negocios de citas y no ven nada de clases ni de maestros.
// Sin imports a propósito: así las pruebas lo pueden cargar sin constants.ts (spec #23).
// Hoy la base no distingue giros (issue #25). #22 la va a usar también en sus disparadores.

export const CLASS_CATEGORIES: readonly string[] = ['estudio'];

export const isClassBusiness = (category: string | null | undefined): boolean =>
  typeof category === 'string' && CLASS_CATEGORIES.includes(category);
