// Formulario de Servicios: cuándo salen los campos de clase y qué se manda a la base. Spec #23.
// Solo importa tipos y services/activityTypes.ts, que no depende de pantallas: así las pruebas lo pueden cargar sin constants.ts.
import type { Service } from '../types';
import { toActivityType } from './activityTypes';

const hasClassData = (service: Partial<Service> | undefined): boolean =>
  !!service && (service.capacity != null || !!service.professionalId || !!service.whatsapp);

// "Lugares por clase", "Maestro que da la clase" y "WhatsApp de la clase" salen en los estudios.
// Fuera de ellos solo si el servicio GUARDADO (como estaba al abrirlo) ya tiene alguno de esos datos,
// para que se puedan ver y borrar. Se mira el guardado y no el borrador, así vaciar un campo no lo esconde.
export const showClassFields = (classBusiness: boolean, saved: Partial<Service> | undefined): boolean =>
  classBusiness || hasClassData(saved);

// Lo que se manda a la base al guardar un servicio. Sin campos de clase no van las llaves
// capacity, professional_id ni whatsapp, así esos datos no se cambian.
// sectionField (#28): si el formulario mostró el campo "Sección". Sin él no va activity_type y el cuerpo es el de antes;
// con él va la sección elegida (vacía o desconocida = clase).
export const serviceBody = (service: Service, classFields: boolean, sectionField: boolean): Record<string, unknown> => {
  const body: Record<string, unknown> = {
    title: service.title,
    price: service.price,
    duration_minutes: service.durationMinutes,
    description: service.description || '',
    location_id: service.locationId || null
  };
  if (classFields) {
    body.capacity = service.capacity ?? null;
    body.professional_id = service.professionalId || null;
    body.whatsapp = service.whatsapp || null;
  }
  if (sectionField) {
    body.activity_type = toActivityType(service.activityType);
  }
  // Tours: precio de niño, inglés, lugares que se visitan y foto (solo si el servicio los trae)
  if (service.stops !== undefined) {
    body.child_price = service.childPrice ?? null;
    body.child_label = service.childLabel || '';
    body.title_en = service.titleEn || '';
    body.description_en = service.descriptionEn || '';
    body.stops = service.stops;
    body.photo_url = service.photoUrl || '';
  }
  return body;
};
