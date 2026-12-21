import type { ActivityType } from './services/activityTypes';

export interface Service {
  id: string;
  title: string;
  price: number;
  durationMinutes: number;
  description?: string;
  locationId?: string | null; // vacío = se ofrece en todas las sucursales; con valor, solo en esa
  capacity?: number | null; // lugares por clase o sesión (vacío = sin cupo propio: manda el cupo general del horario)
  professionalId?: string | null; // maestro que da la clase (ficha de Equipo); vacío = sin maestro fijo, el cliente elige
  whatsapp?: string | null; // WhatsApp de la clase (52 + 10 dígitos); vacío = el del negocio
  // Solo los tours (giro "tours"); en los demás giros quedan vacíos
  childPrice?: number | null; // precio del boleto de niño (vacío = el tour no tiene boleto de niño)
  childLabel?: string; // quiénes pagan boleto de niño ("7 a 15 años")
  titleEn?: string; // nombre en inglés (en blanco = el de español)
  descriptionEn?: string; // descripción en inglés
  stops?: string[]; // lugares que se visitan, en orden
  photoUrl?: string; // foto de portada del tour
  activityType?: ActivityType | null; // sección (#28): clase, servicio o taller; vacía = cuenta como Clase
}

// Salida de un tour: el recorrido en una fecha y hora fijas, con su cupo
export interface Departure {
  id: string;
  serviceId: string; // el tour
  locationId: string | null; // punto de encuentro (vacío = el del tour)
  date: string; // "2026-12-05"
  timeSlot: string; // "20:00"
  capacity: number; // lugares de la salida
  note: string; // nota corta ("Con cronista caracterizado")
  active: boolean;
  seatsTaken: number; // lugares ya apartados
}

// Sucursal de un negocio. Lo que queda en blanco (null) usa lo de la configuración general.
export interface BusinessLocation {
  id: string;
  name: string;
  address: string;
  mapsUrl: string;
  capacity: number | null; // lugares por horario
  workStartTime: string | null;
  workEndTime: string | null;
  breakStartTime: string | null;
  breakEndTime: string | null;
  offDays: number[] | null;
  slotInterval: number | null;
  sortOrder: number;
  active: boolean;
}

// Profesional del negocio (barbero, instructora, doctor...): tiene su foto y su propia agenda.
// Lo que queda en blanco (null) usa lo de su sucursal o, si no, lo de la configuración general.
export interface Professional {
  id: string;
  name: string;
  title: string; // puesto o especialidad ("Barbero", "Fade y barba")
  photoUrl: string; // link completo (https://...), foto subida (data:image/...) o archivo de la app (demos/barbero.svg)
  locationId: string | null; // vacío = trabaja en todas las sucursales
  workStartTime: string | null;
  workEndTime: string | null;
  breakStartTime: string | null;
  breakEndTime: string | null;
  offDays: number[] | null;
  sortOrder: number;
  active: boolean;
}

// Clase fija (#22): una clase, un día de la semana (0 = domingo … 6 = sábado), una hora y el maestro de ese día
export interface ClassTime {
  id: string;
  serviceId: string;
  weekday: number;
  timeSlot: string; // "07:00"
  professionalId: string;
}

// Fecha en que una clase fija no se da (un festivo)
export interface ClassCancellation {
  id: string;
  classTimeId: string;
  classDate: string; // "2026-12-22"
}

// Promoción que se muestra en la portada (informativa: el cliente la pide por WhatsApp)
export interface Promotion {
  id: string;
  title: string;
  description: string;
  days?: string; // "Solo los lunes"
  normalPrice: number;
  promoPrice: number;
}

// Plan del negocio: la Básica es una página con sus datos, servicios con precios, promos y QR (sin agenda);
// la Completa agrega la agenda para que los clientes aparten solos.
export type Plan = 'basica' | 'completa';

// Negocio que usa la app (barbería, spa, consultorio...). Sus datos vienen de la base de datos.
export interface Business {
  id: string; // sin base de datos (modo demo) es igual al slug
  slug: string; // el nombre que va en la dirección: .../<slug>
  name: string;
  category: string; // barberia, spa, dentista, nutriologo, medico, estetica, salon, otro
  plan: Plan; // basica = sin agenda; completa = con agenda
  tagline: string;
  whatsappNumber: string; // lada del país + número, solo dígitos (México: 52 + 10 dígitos)
  displayPhone: string;
  address: string;
  mapsUrl: string;
  instagramUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
  perks: string[];
  promotions: Promotion[];
  theme: string; // en blanco = el tema de su giro (barberia, spa, clinica, natural, esencia, tinta, lente u oro)
  brandColor: string; // color principal de su marca, como #1A8F6B (en blanco = el del tema)
  logoUrl: string; // logo: link completo (https://...) o archivo de la app (demos/logo.svg)
  gallery: string[]; // fotos de sus trabajos (hasta 12): link completo o archivo de la app; vacío = se oculta la sección
  english: boolean; // muestra el botón ES / EN (los textos de la app y lo que el negocio capture en inglés)
  taglineEn: string; // frase de la portada en inglés (en blanco = la de español)
  allowReschedule?: boolean; // si el cliente puede reagendar su cita (false = solo el negocio la mueve desde su panel); sin dato = sí
  commitsPayment?: boolean; // si apartar compromete el pago aunque el cliente cancele o no asista (muestra el aviso); sin dato = no
  activitySections?: boolean; // si el inicio, Reservar y el panel muestran las secciones Clases, Servicios y Talleres (#28; la fija Balam Logic); sin dato = no
}

// Estado de una cita: la confirma el negocio desde el panel
export type BookingStatus = 'pending' | 'confirmed';

export interface Booking {
  id: string;
  customerName: string;
  customerPhone: string;
  selectedServices: Service[];
  totalPrice: number;
  totalDuration: number;
  date: string; // ISO String for date
  timeSlot: string; // "14:00"
  createdAt: string;
  locationId?: string | null; // sucursal de la cita (vacío = el negocio no tiene sucursales)
  waiverAcceptedAt?: string | null; // cuándo aceptó el deslinde (si el negocio lo pide)
  folio?: string; // código de 4 letras de la cita (ej. RDRY)
  professionalId?: string | null; // con quién es la cita (vacío = el negocio no tiene profesionales)
  serviceIds?: string[]; // ids de los servicios de la cita (la lista pública de horarios ocupados no trae los servicios completos)
  professionalName?: string; // nombre del profesional, para mostrarlo sin buscarlo
  status?: BookingStatus; // pendiente (por defecto) o confirmada por el negocio
  remindedAt?: string | null; // cuándo se le mandó el recordatorio por WhatsApp (vacío = todavía no)
  reviewRequestedAt?: string | null; // cuándo se le pidió la reseña en Google (vacío = todavía no)
  departureId?: string | null; // salida del tour (vacío = es una cita normal)
  adults?: number; // tours: boletos de adulto
  children?: number; // tours: boletos de niño
  partySize?: number; // tours: personas en total (cada una ocupa un lugar)
}

// Cita vista por el propio cliente en "Mis reservas": sin nombre ni teléfono
export interface MyBooking {
  id: string;
  date: string; // fecha local a las 12:00 (ISO sin zona)
  timeSlot: string; // "14:00"
  services: Service[];
  totalPrice: number;
  totalDuration: number;
  locationName?: string; // sucursal de la cita, si el negocio tiene sucursales
  locationId?: string | null;
  locationAddress?: string; // dirección de la sucursal
  locationMapsUrl?: string; // enlace de mapa de la sucursal
  folio?: string; // código de 4 letras de la cita (ej. RDRY)
  waiverAccepted?: boolean; // ya aceptó el deslinde al reservar
  professionalId?: string | null; // con quién es la cita
  professionalName?: string;
  status?: BookingStatus; // pendiente (por defecto) o confirmada por el negocio
  departureId?: string | null; // salida del tour (vacío = es una cita normal)
  adults?: number; // tours: boletos de adulto
  children?: number; // tours: boletos de niño
  partySize?: number; // tours: personas en total (cada una ocupa un lugar)
}

// Aviso de que la cita termina después del cierre (o de la salida del profesional) o se cruza con el descanso.
// No se bloquea: depende del negocio y se acuerda por WhatsApp. Spec: .kiro/specs/35-aviso-duracion/
export interface EndNotice {
  end: string; // hora de fin del reloj, "20:30" (después de medianoche, "01:00")
  nextDay: boolean; // true si la hora de fin pasa de medianoche
  closeTime: string | null; // cierre o salida que rige, solo si termina después
  proName: string | null; // primer nombre del profesional, si la cita es con alguien
  breakRange: { start: string; end: string } | null; // descanso, solo si lo cruza
}

// Lo que viaja a la pantalla del ticket (y de ahí a reagendar o cancelar)
export interface TicketState {
  ticket: MyBooking;
  phone: string; // celular con el que se reservó: con ese mismo se reagenda o cancela
  customerName?: string;
  rescheduled?: boolean; // true cuando la persona acaba de reagendar
  previous?: { date: string; timeSlot: string }; // día y hora que tenía la cita antes de reagendar
  endNotice?: EndNotice; // la cita termina después del cierre o cruza el descanso (solo justo al reservar o reagendar)
}

// Lo que viaja a la pantalla de reservar cuando se reagenda una cita
export interface RescheduleState {
  ticket: MyBooking;
  phone: string;
  customerName?: string;
}

export enum UserRole {
  GUEST = 'GUEST',
  ADMIN = 'ADMIN'
}

export interface GeneratedImage {
  url: string;
  prompt: string;
}

export interface BusinessSettings {
  workStartTime: string; // "10:00"
  workEndTime: string;   // "20:00"
  breakStartTime: string | null; // "13:00" or null
  breakEndTime: string | null;   // "14:00" or null
  offDays: number[]; // Array of day indexes (0=Sunday, 6=Saturday in JS? No, JS: 0=Sun, 6=Sat)
  slotInterval: number; // 30 minutes
  maxBookingsPerPhone: number; // citas próximas permitidas por celular (3 por defecto)
  capacity: number; // lugares por horario: cuántas citas pueden coincidir (1 = una a la vez)
  waiverEnabled: boolean; // si pide aceptar un deslinde antes de reservar
  waiverText: string; // texto del deslinde (en blanco = uno general)
  googleReviewUrl: string; // enlace para que los clientes califiquen al negocio en Google (en blanco = no lo ha puesto)
}
// Tarjeta de lealtad (sellos). Spec: .kiro/specs/24-tarjeta-lealtad/
export interface LoyaltyProgram {
  goal: number;
  reward: string;
}

export interface MyLoyalty extends LoyaltyProgram {
  stamps: number; // como máximo la meta
}

export interface LoyaltyBalance {
  phoneKey: string; // últimos 10 dígitos del celular
  stamps: number; // sin tope
}

export interface LoyaltyDate {
  date: string; // "2026-12-08"
  time: string; // "10:00"
  services: string | null; // nombres de las clases o servicios, separados por coma
}

export interface LoyaltyRedemption {
  id: string;
  phoneKey: string;
  stampsUsed: number;
  createdAt: string;
}
