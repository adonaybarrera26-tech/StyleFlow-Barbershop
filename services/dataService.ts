import { Booking, BookingStatus, Business, ClassCancellation, ClassTime, Departure, BusinessLocation, BusinessSettings, LoyaltyBalance, LoyaltyDate, LoyaltyProgram, LoyaltyRedemption, MyBooking, MyLoyalty, Professional, Promotion, Service } from '../types';
import { isRedemptionUndoable } from './loyalty';
import type { NewClassTime } from './classes';
import { INITIAL_SERVICES, DEFAULT_SETTINGS, ADMIN_CREDENTIALS, DEMO_BUSINESS } from '../constants';
import { lastTenDigits } from './format';
import { serviceBody } from './serviceForm';
import { toActivityType } from './activityTypes';
import { isSupabaseEnabled, supabaseRequest, signIn, signOut, getAccessToken, checkIsAdmin } from './supabase';

// La app tiene dos modos:
//  - Con Supabase (en línea): todos los datos se comparten entre todos los celulares
//    y cada negocio (tabla "businesses") tiene los suyos.
//  - Sin Supabase (modo demo): solo existe el negocio de ejemplo y sus datos se guardan
//    en el navegador de cada persona.
//
// Casi todas las funciones reciben el id del negocio (businessId). En modo demo ese id
// es igual al nombre de la dirección (slug) y sirve para separar lo guardado en el navegador.

// ---------------------------------------------------------------
// Modo demo (LocalStorage)
// ---------------------------------------------------------------

// Claves de almacenamiento en el navegador (una por negocio)
const storageKey = (kind: 'services' | 'bookings' | 'settings' | 'locations' | 'professionals', businessId: string): string =>
  `styleflow_${kind}_${businessId}`;

// Función auxiliar para leer de LocalStorage
const getFromStorage = <T>(key: string, defaultValue: T): T => {
  const stored = localStorage.getItem(key);
  if (!stored) return defaultValue;
  try {
    return JSON.parse(stored);
  } catch (e) {
    return defaultValue;
  }
};

// Función auxiliar para escribir en LocalStorage
const saveToStorage = (key: string, data: any): void => {
  localStorage.setItem(key, JSON.stringify(data));
};

// ---------------------------------------------------------------
// Ayudas para el modo en línea
// ---------------------------------------------------------------

const pad = (n: number): string => String(n).padStart(2, '0');

// Fecha local como "2026-11-26" (no se usa toISOString para no correr el día por la zona horaria)
const toDateString = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "2026-11-26" -> fecha local a las 12:00, así siempre cae en el mismo día
const dateStringToIso = (s: string): string => `${s}T12:00:00`;

const isUuid = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const mapService = (row: any): Service => ({
  id: row.id,
  title: row.title,
  price: row.price,
  durationMinutes: row.duration_minutes,
  description: row.description || '',
  locationId: row.location_id ?? null,
  capacity: row.capacity ?? null,
  professionalId: row.professional_id ?? null,
  whatsapp: row.whatsapp ?? null,
  // Sección (#28): vacía sigue vacía hasta que el dueño la guarde; un valor desconocido se lee como Clase
  activityType: row.activity_type == null ? null : toActivityType(row.activity_type),
  // Datos de los tours: solo si la base ya tiene esas columnas (así la app sigue funcionando sin ellas)
  ...(row.stops !== undefined
    ? {
        childPrice: row.child_price ?? null,
        childLabel: row.child_label || '',
        titleEn: row.title_en || '',
        descriptionEn: row.description_en || '',
        stops: Array.isArray(row.stops) ? row.stops.map(String).filter(Boolean) : [],
        photoUrl: row.photo_url || ''
      }
    : {})
});

const mapDeparture = (row: any): Departure => ({
  id: row.id,
  serviceId: row.service_id,
  locationId: row.location_id ?? null,
  date: row.departure_date,
  timeSlot: row.time_slot,
  capacity: row.capacity,
  note: row.note || '',
  active: row.active !== false,
  seatsTaken: Number(row.seats_taken) || 0
});

const mapLocation = (row: any): BusinessLocation => ({
  id: row.id,
  name: row.name,
  address: row.address || '',
  mapsUrl: row.maps_url || '',
  capacity: row.capacity ?? null,
  workStartTime: row.work_start ?? null,
  workEndTime: row.work_end ?? null,
  breakStartTime: row.break_start ?? null,
  breakEndTime: row.break_end ?? null,
  offDays: Array.isArray(row.off_days) ? row.off_days : null,
  slotInterval: row.slot_interval ?? null,
  sortOrder: row.sort_order ?? 0,
  active: row.active !== false
});

const mapProfessional = (row: any): Professional => ({
  id: row.id,
  name: row.name,
  title: row.title || '',
  photoUrl: row.photo_url || '',
  locationId: row.location_id ?? null,
  workStartTime: row.work_start ?? null,
  workEndTime: row.work_end ?? null,
  breakStartTime: row.break_start ?? null,
  breakEndTime: row.break_end ?? null,
  offDays: Array.isArray(row.off_days) ? row.off_days : null,
  sortOrder: row.sort_order ?? 0,
  active: row.active !== false
});

const mapBooking = (row: any): Booking => ({
  id: row.id,
  customerName: row.customer_name,
  customerPhone: row.customer_phone,
  selectedServices: Array.isArray(row.services) ? row.services : [],
  totalPrice: row.total_price,
  totalDuration: row.total_duration,
  date: dateStringToIso(row.booking_date),
  timeSlot: row.time_slot,
  createdAt: row.created_at,
  locationId: row.location_id ?? null,
  waiverAcceptedAt: row.waiver_accepted_at ?? null,
  folio: row.folio || undefined,
  professionalId: row.professional_id ?? null,
  status: row.status === 'confirmed' ? 'confirmed' : 'pending',
  remindedAt: row.reminded_at ?? null,
  reviewRequestedAt: row.review_requested_at ?? null,
  departureId: row.departure_id ?? null,
  adults: row.adults ?? undefined,
  children: row.children ?? undefined,
  partySize: row.party_size ?? undefined
});

const mapSettings = (row: any): BusinessSettings => ({
  workStartTime: row.work_start,
  workEndTime: row.work_end,
  breakStartTime: row.break_start,
  breakEndTime: row.break_end,
  offDays: row.off_days || [],
  slotInterval: row.slot_interval,
  maxBookingsPerPhone: row.max_bookings_per_phone ?? DEFAULT_SETTINGS.maxBookingsPerPhone,
  capacity: row.capacity ?? DEFAULT_SETTINGS.capacity,
  waiverEnabled: row.waiver_enabled === true,
  waiverText: row.waiver_text || '',
  googleReviewUrl: row.google_review_url || ''
});

const mapPromotion = (raw: any, index: number): Promotion => ({
  id: String(raw?.id ?? `promo-${index}`),
  title: String(raw?.title ?? ''),
  description: String(raw?.description ?? ''),
  days: raw?.days ? String(raw.days) : undefined,
  normalPrice: Number(raw?.normalPrice) || 0,
  promoPrice: Number(raw?.promoPrice) || 0
});

const mapBusiness = (row: any): Business => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  category: row.category || 'otro',
  plan: row.plan === 'basica' ? 'basica' : 'completa',
  tagline: row.tagline || '',
  whatsappNumber: row.whatsapp_number || '',
  displayPhone: row.display_phone || '',
  address: row.address || '',
  mapsUrl: row.maps_url || '',
  instagramUrl: row.instagram_url || '',
  facebookUrl: row.facebook_url || '',
  tiktokUrl: row.tiktok_url || '',
  perks: Array.isArray(row.perks) ? row.perks.map(String) : [],
  promotions: Array.isArray(row.promotions) ? row.promotions.map(mapPromotion) : [],
  theme: row.theme || '',
  brandColor: row.brand_color || '',
  logoUrl: row.logo_url || '',
  gallery: Array.isArray(row.gallery) ? row.gallery.map(String).filter(Boolean) : [],
  english: row.english === true,
  taglineEn: row.tagline_en || '',
  allowReschedule: row.allow_reschedule !== false,
  commitsPayment: row.commits_payment === true,
  activitySections: row.activity_sections === true
});

// Cambios (PATCH / DELETE): si no se modificó ninguna fila, algo falló (por ejemplo, falta de permisos)
const mutate = async (path: string, method: 'PATCH' | 'DELETE', body?: unknown): Promise<void> => {
  const rows = await supabaseRequest<any[]>(path, {
    method,
    body,
    asAdmin: true,
    prefer: 'return=representation'
  });
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('not_saved');
  }
};

// ---------------------------------------------------------------
// Negocio
// ---------------------------------------------------------------

// Busca un negocio por el nombre de su dirección (slug). Regresa null si no existe o está desactivado.
export const getBusiness = async (slug: string): Promise<Business | null> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>(
      `/rest/v1/businesses?slug=eq.${encodeURIComponent(slug)}&select=*&limit=1`
    );
    return rows.length > 0 ? mapBusiness(rows[0]) : null;
  }
  return slug === DEMO_BUSINESS.slug ? DEMO_BUSINESS : null;
};

// ---------------------------------------------------------------
// Sesión del administrador
// ---------------------------------------------------------------

const adminFlagKey = (business: Business): string => `isAdmin_${business.slug}`;

// En modo en línea, "usuario" es el correo del administrador y debe ser administrador de ESTE negocio
export const loginAdmin = async (business: Business, username: string, password: string): Promise<boolean> => {
  if (isSupabaseEnabled()) {
    const ok = await signIn(username.trim(), password);
    if (!ok) return false;
    if (!(await checkIsAdmin(business.id))) {
      await signOut();
      return false;
    }
    return true;
  }

  if (username === ADMIN_CREDENTIALS.username && password === ADMIN_CREDENTIALS.password) {
    sessionStorage.setItem(adminFlagKey(business), 'true');
    return true;
  }
  return false;
};

export const isAdminLoggedIn = async (business: Business): Promise<boolean> => {
  if (isSupabaseEnabled()) {
    if ((await getAccessToken()) === null) return false;
    return checkIsAdmin(business.id);
  }
  return Boolean(sessionStorage.getItem(adminFlagKey(business)));
};

export const logoutAdmin = async (business: Business): Promise<void> => {
  sessionStorage.removeItem(adminFlagKey(business));
  if (isSupabaseEnabled()) {
    await signOut();
  }
};

// ---------------------------------------------------------------
// Servicios
// ---------------------------------------------------------------

export const getServices = async (businessId: string): Promise<Service[]> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>(
      `/rest/v1/services?business_id=eq.${businessId}&select=*&order=sort_order.asc,created_at.asc`
    );
    return rows.map(mapService);
  }
  // Se copia la lista inicial para que agregar o borrar servicios no modifique la original
  return getFromStorage<Service[]>(storageKey('services', businessId), [...INITIAL_SERVICES]);
};

// classFields: si el formulario mostró los campos de clase (services/serviceForm.ts). Sin ellos no se mandan
// cupo, maestro ni WhatsApp, así no se borran. Es obligatorio a propósito: quien guarda tiene que decidirlo.
// sectionField: si el formulario mostró el campo "Sección" (#28); sin él no se manda activity_type. También obligatorio.
export const saveService = async (businessId: string, service: Service, classFields: boolean, sectionField: boolean): Promise<void> => {
  if (isSupabaseEnabled()) {
    const body = serviceBody(service, classFields, sectionField);

    if (isUuid(service.id)) {
      await mutate(`/rest/v1/services?id=eq.${service.id}&business_id=eq.${businessId}`, 'PATCH', body);
    } else {
      // Servicio nuevo: la base de datos le asigna su id y lo manda al final de la lista
      const existing = await getServices(businessId);
      body.business_id = businessId;
      body.sort_order = existing.length + 1;
      await supabaseRequest('/rest/v1/services', {
        method: 'POST',
        body,
        asAdmin: true,
        prefer: 'return=minimal'
      });
    }
    return;
  }

  const services = await getServices(businessId);
  const index = services.findIndex(s => s.id === service.id);

  if (index >= 0) {
    services[index] = service;
  } else {
    services.push(service);
  }

  saveToStorage(storageKey('services', businessId), services);
};

export const deleteService = async (businessId: string, id: string): Promise<void> => {
  if (isSupabaseEnabled()) {
    if (isUuid(id)) {
      await mutate(`/rest/v1/services?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE');
    }
    return;
  }

  const services = await getServices(businessId);
  const filtered = services.filter(s => s.id !== id);
  saveToStorage(storageKey('services', businessId), filtered);
};

// ---------------------------------------------------------------
// Citas
// ---------------------------------------------------------------

// Todas las citas con datos de clientes (solo para el administrador)
// Solo el maestro de una cita (sin nombre ni celular del cliente), o undefined si no está
export const getBookingProfessional = async (businessId: string, id: string): Promise<string | null | undefined> => {
  if (isSupabaseEnabled()) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const rows = await supabaseRequest<any[]>(
      `/rest/v1/bookings?business_id=eq.${businessId}&id=eq.${id}&select=professional_id`,
      { asAdmin: true }
    );
    return rows.length > 0 ? rows[0].professional_id ?? null : undefined;
  }
  const saved = getFromStorage<Booking[]>(storageKey('bookings', businessId), []).find(b => b.id === id);
  return saved ? saved.professionalId ?? null : undefined;
};

export const getBookings = async (businessId: string): Promise<Booking[]> => {
  let bookings: Booking[];

  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>(
      `/rest/v1/bookings?business_id=eq.${businessId}&select=*&order=booking_date.asc,time_slot.asc`,
      { asAdmin: true }
    );
    bookings = rows.map(mapBooking);
  } else {
    bookings = getFromStorage<Booking[]>(storageKey('bookings', businessId), []);
  }

  // Ordenar de la más reciente a la más antigua
  return bookings.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
};

// Horarios ocupados, SIN nombres ni celulares (para la pantalla de reservas de los clientes)
export const getTakenSlots = async (businessId: string): Promise<Booking[]> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>('/rest/v1/rpc/get_booked_slots', {
      method: 'POST',
      body: { p_business: businessId, p_from: toDateString(new Date()) }
    });
    return rows.map(row => ({
      id: '',
      customerName: '',
      customerPhone: '',
      selectedServices: [],
      totalPrice: 0,
      totalDuration: row.total_duration,
      date: dateStringToIso(row.booking_date),
      timeSlot: row.time_slot,
      createdAt: '',
      locationId: row.location_id ?? null,
      professionalId: row.professional_id ?? null,
      serviceIds: Array.isArray(row.service_ids) ? row.service_ids : []
    }));
  }
  return getBookings(businessId);
};

// Folio de 4 letras para el modo demo (sin I, L, O ni Q, que se confunden)
const FOLIO_LETTERS = 'ABCDEFGHJKMNPRSTUVWXYZ';
const randomFolio = (taken: Set<string>): string => {
  for (let tries = 0; tries < 50; tries++) {
    let folio = '';
    for (let i = 0; i < 4; i++) folio += FOLIO_LETTERS[Math.floor(Math.random() * FOLIO_LETTERS.length)];
    if (!taken.has(folio)) return folio;
  }
  return Math.random().toString(36).slice(2, 7).toUpperCase();
};

// Con CAPTCHA (captchaToken), la reserva pasa por la función reservar de Supabase, que confirma el token
// con Cloudflare Turnstile y llama a la base de datos; sin token, llama directo a la base de datos.
const callBookingRpc = (
  kind: 'booking' | 'tour',
  rpc: 'create_booking' | 'create_tour_booking',
  params: Record<string, unknown>,
  captchaToken?: string
): Promise<string> =>
  captchaToken
    ? supabaseRequest<string>('/functions/v1/reservar', { method: 'POST', body: { kind, token: captchaToken, args: params } })
    : supabaseRequest<string>(`/rest/v1/rpc/${rpc}`, { method: 'POST', body: params });

// waiverAccepted: el cliente marcó que acepta el deslinde (el servidor lo exige si el negocio lo pide)
// captchaToken: la comprobación de Turnstile (solo cuando el CAPTCHA está activo)
// Regresa el id de la cita y su folio (el folio queda vacío si no se pudo leer; la cita sí se guardó).
export const createBooking = async (
  businessId: string,
  booking: Omit<Booking, 'id' | 'createdAt'>,
  waiverAccepted = false,
  captchaToken?: string
): Promise<{ id: string; folio?: string; professionalId?: string | null; professionalName?: string }> => {
  if (isSupabaseEnabled()) {
    // El precio y la duración los calcula el servidor a partir de los servicios elegidos
    const id = await callBookingRpc('booking', 'create_booking', {
      p_business: businessId,
      p_name: booking.customerName,
      p_phone: booking.customerPhone,
      p_service_ids: booking.selectedServices.map(s => s.id),
      p_date: toDateString(new Date(booking.date)),
      p_time_slot: booking.timeSlot,
      p_location: booking.locationId || null,
      p_waiver: waiverAccepted,
      p_professional: booking.professionalId || null
    }, captchaToken);
    // El folio lo genera la base de datos: se lee de la cita recién creada, junto con el maestro que guardó
    // el servidor (en una clase fija puede ser otro del que vio la alumna, R5.11)
    let folio: string | undefined;
    let professionalId: string | null | undefined;
    let professionalName: string | undefined;
    try {
      const mine = await getMyBookings(businessId, booking.customerPhone);
      const saved = mine.find(b => b.id === id);
      folio = saved?.folio;
      professionalId = saved?.professionalId;
      professionalName = saved?.professionalName;
    } catch (e) {
      console.error('No se pudo leer el folio de la cita', e);
    }
    return { id, folio, professionalId, professionalName };
  }

  const bookings = await getBookings(businessId);

  // Límite de citas próximas por celular (igual que en la base de datos)
  const { maxBookingsPerPhone } = await getBusinessSettings(businessId);
  const today = toDateString(new Date());
  const upcoming = bookings.filter(
    b => lastTenDigits(b.customerPhone) === lastTenDigits(booking.customerPhone) && toDateString(new Date(b.date)) >= today
  ).length;
  if (upcoming >= maxBookingsPerPhone) throw new Error('too_many_bookings');

  const id = Math.random().toString(36).substr(2, 9);
  const createdAt = new Date().toISOString();

  const folio = randomFolio(new Set(bookings.map(b => b.folio || '')));

  const newBooking: Booking = {
    ...booking,
    id,
    createdAt,
    waiverAcceptedAt: waiverAccepted ? createdAt : null,
    folio,
    status: 'pending'
  };

  bookings.push(newBooking);
  saveToStorage(storageKey('bookings', businessId), bookings);
  return { id, folio };
};

// El negocio confirma una cita (o la regresa a pendiente)
export const setBookingStatus = async (businessId: string, id: string, status: BookingStatus): Promise<void> => {
  if (isSupabaseEnabled()) {
    await mutate(`/rest/v1/bookings?id=eq.${id}&business_id=eq.${businessId}`, 'PATCH', { status });
    return;
  }

  const bookings = await getBookings(businessId);
  saveToStorage(storageKey('bookings', businessId), bookings.map(b => (b.id === id ? { ...b, status } : b)));
};

// El negocio marca que ya le mandó el recordatorio al cliente (o lo quita con null)
export const setBookingReminded = async (businessId: string, id: string, remindedAt: string | null): Promise<void> => {
  if (isSupabaseEnabled()) {
    await mutate(`/rest/v1/bookings?id=eq.${id}&business_id=eq.${businessId}`, 'PATCH', { reminded_at: remindedAt });
    return;
  }

  const bookings = await getBookings(businessId);
  saveToStorage(storageKey('bookings', businessId), bookings.map(b => (b.id === id ? { ...b, remindedAt } : b)));
};

// El negocio marca que ya le pidió la reseña en Google al cliente de esa cita (o lo quita con null)
export const setBookingReviewRequested = async (businessId: string, id: string, requestedAt: string | null): Promise<void> => {
  if (isSupabaseEnabled()) {
    await mutate(`/rest/v1/bookings?id=eq.${id}&business_id=eq.${businessId}`, 'PATCH', { review_requested_at: requestedAt });
    return;
  }

  const bookings = await getBookings(businessId);
  saveToStorage(storageKey('bookings', businessId), bookings.map(b => (b.id === id ? { ...b, reviewRequestedAt: requestedAt } : b)));
};

// El negocio cambia el día, la hora y, si quiere, el profesional de una cita (professionalId null = el mismo).
// Sigue las mismas reglas que una reserva nueva; conserva folio, servicios y sucursal, y la cita vuelve a
// "Por confirmar". Si el horario nuevo no se puede, la cita queda como estaba. Regresa el id nuevo de la cita.
// Errores: slot_taken, day_off, invalid_time, past_time, past_date, same_slot, booking_not_found,
// invalid_professional, professional_required, too_many_bookings, invalid_services, not_allowed.
export const adminRescheduleBooking = async (
  businessId: string,
  id: string,
  date: Date,
  timeSlot: string,
  professionalId: string | null
): Promise<string> => {
  if (isSupabaseEnabled()) {
    return supabaseRequest<string>('/rest/v1/rpc/admin_reschedule_booking', {
      method: 'POST',
      asAdmin: true,
      body: {
        p_business: businessId,
        p_booking_id: id,
        p_date: toDateString(date),
        p_time_slot: timeSlot,
        p_professional: professionalId
      }
    });
  }

  const key = storageKey('bookings', businessId);
  const bookings = getFromStorage<Booking[]>(key, []);
  const index = bookings.findIndex(b => b.id === id);
  if (index < 0) throw new Error('booking_not_found');
  const old = bookings[index];
  const pro = professionalId ?? old.professionalId ?? null;
  if (toDateString(new Date(old.date)) === toDateString(date) && old.timeSlot === timeSlot && pro === (old.professionalId ?? null)) {
    throw new Error('same_slot');
  }
  bookings[index] = {
    ...old,
    date: dateStringToIso(toDateString(date)),
    timeSlot,
    professionalId: pro,
    professionalName: pro === (old.professionalId ?? null) ? old.professionalName : undefined,
    status: 'pending',
    remindedAt: null,
    reviewRequestedAt: null
  };
  saveToStorage(key, bookings);
  return id;
};

export const deleteBooking = async (businessId: string, id: string): Promise<void> => {
  if (isSupabaseEnabled()) {
    await mutate(`/rest/v1/bookings?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE');
    return;
  }

  const bookings = await getBookings(businessId);
  saveToStorage(storageKey('bookings', businessId), bookings.filter(b => b.id !== id));
};

// ---------------------------------------------------------------
// Mis reservas (el cliente ve y cancela sus propias citas con su celular)
// ---------------------------------------------------------------

// Citas de hoy en adelante de un celular en este negocio. No incluye nombre ni teléfono.
export const getMyBookings = async (businessId: string, phone: string): Promise<MyBooking[]> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>('/rest/v1/rpc/get_my_tickets', {
      method: 'POST',
      body: { p_business: businessId, p_phone: phone }
    });
    return rows.map(row => ({
      id: row.id,
      date: dateStringToIso(row.booking_date),
      timeSlot: row.time_slot,
      services: Array.isArray(row.services) ? row.services : [],
      totalPrice: row.total_price,
      totalDuration: row.total_duration,
      locationId: row.location_id ?? null,
      locationName: row.location_name || undefined,
      locationAddress: row.location_address || undefined,
      locationMapsUrl: row.location_maps_url || undefined,
      folio: row.folio || undefined,
      waiverAccepted: row.waiver_accepted === true,
      professionalId: row.professional_id ?? null,
      professionalName: row.professional_name || undefined,
      status: row.status === 'confirmed' ? 'confirmed' : 'pending',
      departureId: row.departure_id ?? null,
      adults: row.adults ?? undefined,
      children: row.children ?? undefined,
      partySize: row.party_size ?? undefined
    }));
  }

  // Modo demo: se busca en las citas guardadas en este navegador
  if (lastTenDigits(phone).length < 10) throw new Error('invalid_phone');
  const today = toDateString(new Date());
  return getFromStorage<Booking[]>(storageKey('bookings', businessId), [])
    .filter(b => lastTenDigits(b.customerPhone) === lastTenDigits(phone) && toDateString(new Date(b.date)) >= today)
    .sort((a, b) => toDateString(new Date(a.date)).localeCompare(toDateString(new Date(b.date))) || a.timeSlot.localeCompare(b.timeSlot))
    .map(b => ({
      id: b.id,
      date: dateStringToIso(toDateString(new Date(b.date))),
      timeSlot: b.timeSlot,
      services: b.selectedServices,
      totalPrice: b.totalPrice,
      totalDuration: b.totalDuration,
      folio: b.folio,
      waiverAccepted: !!b.waiverAcceptedAt,
      locationId: b.locationId ?? null,
      professionalId: b.professionalId ?? null,
      professionalName: b.professionalName,
      status: b.status === 'confirmed' ? 'confirmed' : 'pending',
      departureId: b.departureId ?? null,
      adults: b.adults,
      children: b.children,
      partySize: b.partySize
    }));
};

// Cancela una cita propia. Regresa true si se canceló y false si no se pudo
// (celular distinto, cita ya pasada o ya cancelada).
export const cancelMyBooking = async (businessId: string, id: string, phone: string): Promise<boolean> => {
  if (isSupabaseEnabled()) {
    const result = await supabaseRequest<boolean>('/rest/v1/rpc/cancel_my_booking', {
      method: 'POST',
      body: { p_business: businessId, p_booking_id: id, p_phone: phone }
    });
    return result === true;
  }

  const key = storageKey('bookings', businessId);
  const bookings = getFromStorage<Booking[]>(key, []);
  const remaining = bookings.filter(b => !(b.id === id && lastTenDigits(b.customerPhone) === lastTenDigits(phone)));
  if (remaining.length === bookings.length) return false;
  saveToStorage(key, remaining);
  return true;
};

// Cambia el día y la hora de una cita propia (mismos servicios y sucursal). El folio se conserva.
// Si el nuevo horario no se puede, la cita anterior queda como estaba. Errores: slot_taken, same_slot,
// booking_not_found, waiver_required, past_date, day_off, invalid_time, too_many_bookings, etc.
export const rescheduleMyBooking = async (
  businessId: string,
  id: string,
  phone: string,
  date: Date,
  timeSlot: string,
  waiverAccepted = false
): Promise<string> => {
  if (isSupabaseEnabled()) {
    return supabaseRequest<string>('/rest/v1/rpc/reschedule_my_booking', {
      method: 'POST',
      body: {
        p_business: businessId,
        p_booking_id: id,
        p_phone: phone,
        p_date: toDateString(date),
        p_time_slot: timeSlot,
        p_waiver: waiverAccepted
      }
    });
  }

  const key = storageKey('bookings', businessId);
  const bookings = getFromStorage<Booking[]>(key, []);
  const index = bookings.findIndex(b => b.id === id && lastTenDigits(b.customerPhone) === lastTenDigits(phone));
  if (index < 0) throw new Error('booking_not_found');
  if (toDateString(new Date(bookings[index].date)) === toDateString(date) && bookings[index].timeSlot === timeSlot) {
    throw new Error('same_slot');
  }
  // Al cambiar el horario, el negocio tiene que confirmarla otra vez
  bookings[index] = { ...bookings[index], date: date.toISOString(), timeSlot, status: 'pending', remindedAt: null, reviewRequestedAt: null };
  saveToStorage(key, bookings);
  return id;
};

export const cleanupOldBookings = async (): Promise<void> => {
  // No borrar citas pasadas: son los sellos de la tarjeta de lealtad (R5.7).
};

// ---------------------------------------------------------------
// Configuración del negocio (horario)
// ---------------------------------------------------------------

export const getBusinessSettings = async (businessId: string): Promise<BusinessSettings> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>(`/rest/v1/settings?business_id=eq.${businessId}&select=*`);
    return rows.length > 0 ? mapSettings(rows[0]) : DEFAULT_SETTINGS;
  }
  // Se mezcla con los valores por defecto por si lo guardado es de una versión anterior
  return { ...DEFAULT_SETTINGS, ...getFromStorage<Partial<BusinessSettings>>(storageKey('settings', businessId), {}) };
};

export const saveBusinessSettings = async (businessId: string, settings: BusinessSettings): Promise<void> => {
  if (isSupabaseEnabled()) {
    await mutate(`/rest/v1/settings?business_id=eq.${businessId}`, 'PATCH', {
      work_start: settings.workStartTime,
      work_end: settings.workEndTime,
      break_start: settings.breakStartTime,
      break_end: settings.breakEndTime,
      off_days: settings.offDays,
      slot_interval: settings.slotInterval,
      max_bookings_per_phone: settings.maxBookingsPerPhone,
      capacity: settings.capacity,
      waiver_enabled: settings.waiverEnabled,
      waiver_text: settings.waiverText,
      google_review_url: settings.googleReviewUrl.trim()
    });
    return;
  }
  saveToStorage(storageKey('settings', businessId), settings);
};

// ---------------------------------------------------------------
// Sucursales (locales de un negocio)
// ---------------------------------------------------------------

// Todas las sucursales del negocio (también las ocultas), en el orden en que se muestran.
// Si todavía no tiene sucursales regresa una lista vacía y el negocio funciona como un solo lugar.
export const getLocations = async (businessId: string): Promise<BusinessLocation[]> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>(
      `/rest/v1/locations?business_id=eq.${businessId}&select=*&order=sort_order.asc,created_at.asc`
    );
    return rows.map(mapLocation);
  }
  return getFromStorage<BusinessLocation[]>(storageKey('locations', businessId), []);
};

// Crea una sucursal (sin id) o actualiza una que ya existe. Las sucursales no se borran: se ocultan (active = false).
export const saveLocation = async (
  businessId: string,
  location: Omit<BusinessLocation, 'id' | 'sortOrder'> & { id?: string; sortOrder?: number }
): Promise<void> => {
  if (isSupabaseEnabled()) {
    const body: Record<string, unknown> = {
      name: location.name,
      address: location.address,
      maps_url: location.mapsUrl,
      capacity: location.capacity,
      work_start: location.workStartTime,
      work_end: location.workEndTime,
      break_start: location.breakStartTime,
      break_end: location.breakEndTime,
      off_days: location.offDays,
      slot_interval: location.slotInterval,
      active: location.active
    };

    if (location.id && isUuid(location.id)) {
      await mutate(`/rest/v1/locations?id=eq.${location.id}&business_id=eq.${businessId}`, 'PATCH', body);
    } else {
      const existing = await getLocations(businessId);
      body.business_id = businessId;
      body.sort_order = existing.length + 1;
      await supabaseRequest('/rest/v1/locations', {
        method: 'POST',
        body,
        asAdmin: true,
        prefer: 'return=minimal'
      });
    }
    return;
  }

  const list = await getLocations(businessId);
  const index = list.findIndex(l => l.id === location.id);
  if (index >= 0) {
    list[index] = { ...list[index], ...location, id: list[index].id };
  } else {
    list.push({ ...location, id: Math.random().toString(36).substr(2, 9), sortOrder: list.length + 1 });
  }
  saveToStorage(storageKey('locations', businessId), list);
};

// ---------------------------------------------------------------
// Profesionales (barberos, instructoras, doctores...)
// ---------------------------------------------------------------

// Todos los profesionales del negocio (también los ocultos), en el orden en que se muestran.
// Si todavía no tiene, regresa una lista vacía y el negocio funciona como siempre (sin elegir con quién).
export const getProfessionals = async (businessId: string): Promise<Professional[]> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>(
      `/rest/v1/professionals?business_id=eq.${businessId}&select=*&order=sort_order.asc,created_at.asc`
    );
    return rows.map(mapProfessional);
  }
  return getFromStorage<Professional[]>(storageKey('professionals', businessId), []);
};

// Crea un profesional (sin id) o actualiza uno que ya existe. No se borran: se ocultan (active = false)
// para no perder el historial de sus citas.
export const saveProfessional = async (
  businessId: string,
  pro: Omit<Professional, 'id' | 'sortOrder'> & { id?: string; sortOrder?: number }
): Promise<void> => {
  if (isSupabaseEnabled()) {
    const body: Record<string, unknown> = {
      name: pro.name,
      title: pro.title,
      photo_url: pro.photoUrl,
      location_id: pro.locationId || null,
      work_start: pro.workStartTime,
      work_end: pro.workEndTime,
      break_start: pro.breakStartTime,
      break_end: pro.breakEndTime,
      off_days: pro.offDays,
      active: pro.active
    };

    if (pro.id && isUuid(pro.id)) {
      await mutate(`/rest/v1/professionals?id=eq.${pro.id}&business_id=eq.${businessId}`, 'PATCH', body);
    } else {
      const existing = await getProfessionals(businessId);
      body.business_id = businessId;
      body.sort_order = existing.length + 1;
      await supabaseRequest('/rest/v1/professionals', {
        method: 'POST',
        body,
        asAdmin: true,
        prefer: 'return=minimal'
      });
    }
    return;
  }

  const list = await getProfessionals(businessId);
  const index = list.findIndex(p => p.id === pro.id);
  if (index >= 0) {
    list[index] = { ...list[index], ...pro, id: list[index].id };
  } else {
    list.push({ ...pro, id: Math.random().toString(36).substr(2, 9), sortOrder: list.length + 1 });
  }
  saveToStorage(storageKey('professionals', businessId), list);
};

// ---------------------------------------------------------------
// Clases con horario fijo (#22): días y horas fijos por semana, y fechas en que no se dan
// ---------------------------------------------------------------

const mapClassTime = (row: any): ClassTime => ({
  id: row.id,
  serviceId: row.service_id,
  weekday: Number(row.weekday),
  timeSlot: row.time_slot,
  professionalId: row.professional_id
});

const mapClassCancellation = (row: any): ClassCancellation => ({
  id: row.id,
  classTimeId: row.class_time_id,
  classDate: row.class_date
});

// Todas las clases fijas del negocio. En modo demo no hay clases fijas.
export const getClassTimes = async (businessId: string): Promise<ClassTime[]> => {
  if (!isSupabaseEnabled()) return [];
  const rows = await supabaseRequest<any[]>(
    `/rest/v1/class_times?business_id=eq.${businessId}&select=id,service_id,weekday,time_slot,professional_id&order=weekday.asc,time_slot.asc`
  );
  return rows.map(mapClassTime);
};

// Fechas canceladas desde fromKey ("AAAA-MM-DD"). La página pide desde hoy; el panel, desde hace 60 días (R4.4).
export const getClassCancellations = async (businessId: string, fromKey: string): Promise<ClassCancellation[]> => {
  if (!isSupabaseEnabled()) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromKey)) throw new Error('invalid_date');
  const rows = await supabaseRequest<any[]>(
    `/rest/v1/class_cancellations?business_id=eq.${businessId}&class_date=gte.${fromKey}&select=id,class_time_id,class_date&order=class_date.asc`
  );
  return rows.map(mapClassCancellation);
};

// Todas las filas en un solo insert: si una falla (un día repetido, un cruce), no se guarda ninguna (R1.2)
export const saveClassTimes = async (rows: NewClassTime[]): Promise<void> => {
  if (!isSupabaseEnabled() || rows.length === 0) return;
  await supabaseRequest('/rest/v1/class_times', {
    method: 'POST',
    body: rows.map(r => ({
      business_id: r.businessId,
      service_id: r.serviceId,
      weekday: r.weekday,
      time_slot: r.timeSlot,
      professional_id: r.professionalId
    })),
    asAdmin: true,
    prefer: 'return=minimal'
  });
};

// Cambia el día, la hora o el maestro de una clase fija. El servicio y el negocio no cambian.
export const updateClassTime = async (
  businessId: string,
  id: string,
  change: { weekday: number; timeSlot: string; professionalId: string }
): Promise<void> => {
  if (!isSupabaseEnabled()) return;
  await mutate(`/rest/v1/class_times?id=eq.${id}&business_id=eq.${businessId}`, 'PATCH', {
    weekday: change.weekday,
    time_slot: change.timeSlot,
    professional_id: change.professionalId
  });
};

export const deleteClassTime = async (businessId: string, id: string): Promise<void> => {
  if (!isSupabaseEnabled()) return;
  await mutate(`/rest/v1/class_times?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE');
};

// Cancela una fecha de una clase fija (un festivo). La base manda el aviso (R4.3).
export const cancelClassDate = async (businessId: string, classTimeId: string, dateKey: string): Promise<void> => {
  if (!isSupabaseEnabled()) return;
  await supabaseRequest('/rest/v1/class_cancellations', {
    method: 'POST',
    body: { business_id: businessId, class_time_id: classTimeId, class_date: dateKey },
    asAdmin: true,
    prefer: 'return=minimal'
  });
};

// Vuelve a dar una fecha cancelada. La base manda el aviso (R4.5).
export const restoreClassDate = async (businessId: string, id: string): Promise<void> => {
  if (!isSupabaseEnabled()) return;
  await mutate(`/rest/v1/class_cancellations?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE');
};

// ---------------------------------------------------------------
// Tarjeta de lealtad (sellos). Spec: .kiro/specs/24-tarjeta-lealtad/
// La base cuenta los sellos; aquí solo se piden. Sin Supabase (modo demo) no hay tarjeta (R1.1).
// ---------------------------------------------------------------

const mapProgram = (row: any): LoyaltyProgram | null =>
  row && typeof row === 'object' ? { goal: Number(row.goal), reward: String(row.reward ?? '') } : null;

// Portada: meta y premio, o null si el negocio no tiene la tarjeta (R2.4)
export const getLoyaltyProgram = async (businessId: string): Promise<LoyaltyProgram | null> => {
  if (!isSupabaseEnabled()) return null;
  const row = await supabaseRequest<any>('/rest/v1/rpc/get_loyalty_program', {
    method: 'POST',
    body: { p_business: businessId }
  });
  return mapProgram(row);
};

// "Mis reservas": la tarjeta de un celular (R2.1 a R2.3). Lanza invalid_phone con un celular que no sirve (R5.9).
export const getMyLoyalty = async (businessId: string, phone: string): Promise<MyLoyalty | null> => {
  if (!isSupabaseEnabled()) return null;
  const row = await supabaseRequest<any>('/rest/v1/rpc/get_my_loyalty', {
    method: 'POST',
    body: { p_business: businessId, p_phone: phone }
  });
  const program = mapProgram(row);
  return program ? { ...program, stamps: Number(row.stamps) || 0 } : null;
};

// Configuración: la tarjeta del negocio (solo la leen sus admins). null si no tiene o está apagada.
export const getLoyaltySettings = async (businessId: string): Promise<LoyaltyProgram | null> => {
  if (!isSupabaseEnabled()) return null;
  const rows = await supabaseRequest<any[]>(
    `/rest/v1/loyalty_programs?business_id=eq.${businessId}&enabled=is.true&select=goal,reward`,
    { asAdmin: true }
  );
  return Array.isArray(rows) && rows.length > 0 ? mapProgram(rows[0]) : null;
};

// Configuración: solo meta y premio. Si no cambia ninguna fila (plan Básica, tarjeta apagada) lanza not_saved (R1.6, R4.3).
export const saveLoyaltySettings = async (businessId: string, settings: LoyaltyProgram): Promise<void> => {
  if (!isSupabaseEnabled()) return;
  await mutate(`/rest/v1/loyalty_programs?business_id=eq.${businessId}`, 'PATCH', { goal: settings.goal, reward: settings.reward.trim() });
};

// Clientes: los sellos de cada celular, sin tope (R3.1, R3.11)
export const getLoyaltyBalances = async (businessId: string): Promise<LoyaltyBalance[]> => {
  if (!isSupabaseEnabled()) return [];
  const rows = await supabaseRequest<any[] | null>('/rest/v1/rpc/get_loyalty_balances', {
    method: 'POST',
    asAdmin: true,
    body: { p_business: businessId }
  });
  return (Array.isArray(rows) ? rows : []).map(r => ({ phoneKey: String(r.phoneKey), stamps: Number(r.stamps) || 0 }));
};

// Confirmación de "Entregar premio": las fechas que cuentan (R3.3)
export const getLoyaltyDates = async (businessId: string, phone: string): Promise<LoyaltyDate[]> => {
  if (!isSupabaseEnabled()) return [];
  const rows = await supabaseRequest<any[] | null>('/rest/v1/rpc/get_loyalty_dates', {
    method: 'POST',
    asAdmin: true,
    body: { p_business: businessId, p_phone: phone }
  });
  return (Array.isArray(rows) ? rows : []).map(r => ({
    date: String(r.date),
    time: String(r.time),
    services: typeof r.services === 'string' && r.services ? r.services : null
  }));
};

// Los canjes de hoy en Ciudad de México: se piden las últimas 48 horas y se filtran aquí, igual que la política
// de la base, para no depender de la diferencia de horario (R3.5, R5.6)
export const getTodayRedemptions = async (businessId: string): Promise<LoyaltyRedemption[]> => {
  if (!isSupabaseEnabled()) return [];
  const now = new Date();
  const since = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();
  const rows = await supabaseRequest<any[]>(
    `/rest/v1/loyalty_redemptions?business_id=eq.${businessId}&created_at=gte.${encodeURIComponent(since)}&select=id,phone_key,stamps_used,created_at&order=created_at.desc`,
    { asAdmin: true }
  );
  return (Array.isArray(rows) ? rows : [])
    .map(r => ({ id: r.id, phoneKey: r.phone_key, stampsUsed: Number(r.stamps_used), createdAt: r.created_at }))
    .filter(r => isRedemptionUndoable(r.createdAt, now));
};

// Entregar el premio: la base cuenta los sellos y guarda el canje (R3.4, R3.13)
export const redeemLoyalty = async (businessId: string, phone: string): Promise<string | null> => {
  if (!isSupabaseEnabled()) return null;
  return supabaseRequest<string>('/rest/v1/rpc/redeem_loyalty', {
    method: 'POST',
    asAdmin: true,
    body: { p_business: businessId, p_phone: phone }
  });
};

// Deshacer un canje de hoy. Con uno de otro día la política no borra nada (R5.6).
export const undoRedemption = async (businessId: string, id: string): Promise<void> => {
  if (!isSupabaseEnabled()) return;
  if (!isUuid(id)) throw new Error('undo_not_today');
  try {
    await mutate(`/rest/v1/loyalty_redemptions?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE');
  } catch (e) {
    if (e instanceof Error && e.message === 'not_saved') throw new Error('undo_not_today');
    throw e;
  }
};

// ---------------------------------------------------------------
// Tours: salidas con fecha y hora fijas, y reservas por boletos
// ---------------------------------------------------------------

const departuresKey = (businessId: string): string => `styleflow_departures_${businessId}`;

// Salidas próximas con sus lugares ocupados (para los clientes: sin datos de quién reservó)
export const getUpcomingDepartures = async (businessId: string): Promise<Departure[]> => {
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>('/rest/v1/rpc/get_departures', {
      method: 'POST',
      body: { p_business: businessId }
    });
    return rows.map(mapDeparture);
  }
  const now = new Date();
  const today = toDateString(now);
  const clock = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const bookings = getFromStorage<Booking[]>(storageKey('bookings', businessId), []);
  return getFromStorage<Departure[]>(departuresKey(businessId), [])
    .filter(d => d.active && (d.date > today || (d.date === today && d.timeSlot > clock)))
    .map(d => ({ ...d, seatsTaken: bookings.filter(b => b.departureId === d.id).reduce((n, b) => n + (b.partySize || 1), 0) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot));
};

// Todas las salidas (también las ocultas y las pasadas) para el panel. Los lugares ocupados se cuentan con las reservas.
export const getAllDepartures = async (businessId: string): Promise<Departure[]> => {
  let list: Departure[];
  if (isSupabaseEnabled()) {
    const rows = await supabaseRequest<any[]>(
      `/rest/v1/departures?business_id=eq.${businessId}&select=*&order=departure_date.asc,time_slot.asc`,
      { asAdmin: true }
    );
    list = rows.map(mapDeparture);
  } else {
    list = getFromStorage<Departure[]>(departuresKey(businessId), []);
  }
  const bookings = await getBookings(businessId);
  return list
    .map(d => ({ ...d, seatsTaken: bookings.filter(b => b.departureId === d.id).reduce((n, b) => n + (b.partySize || 1), 0) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot));
};

// Crea o cambia una salida. Error "duplicate": ese tour ya sale ese día a esa hora.
export const saveDeparture = async (businessId: string, departure: Omit<Departure, 'seatsTaken'>): Promise<void> => {
  if (isSupabaseEnabled()) {
    const body: Record<string, unknown> = {
      location_id: departure.locationId || null,
      departure_date: departure.date,
      time_slot: departure.timeSlot,
      capacity: departure.capacity,
      note: departure.note || '',
      active: departure.active
    };
    try {
      if (isUuid(departure.id)) {
        await mutate(`/rest/v1/departures?id=eq.${departure.id}&business_id=eq.${businessId}`, 'PATCH', body);
      } else {
        await supabaseRequest('/rest/v1/departures', {
          method: 'POST',
          body: { ...body, business_id: businessId, service_id: departure.serviceId },
          asAdmin: true,
          prefer: 'return=minimal'
        });
      }
    } catch (e: any) {
      if (/duplicate|23505|unique/i.test(String(e?.message || e))) throw new Error('duplicate');
      throw e;
    }
    return;
  }
  const list = getFromStorage<Departure[]>(departuresKey(businessId), []);
  const clash = list.some(d => d.id !== departure.id && d.serviceId === departure.serviceId && d.date === departure.date && d.timeSlot === departure.timeSlot);
  if (clash) throw new Error('duplicate');
  const index = list.findIndex(d => d.id === departure.id);
  const row: Departure = { ...departure, id: index >= 0 ? departure.id : Math.random().toString(36).slice(2, 11), seatsTaken: 0 };
  if (index >= 0) list[index] = row;
  else list.push(row);
  saveToStorage(departuresKey(businessId), list);
};

// Borra una salida sin reservas (con reservas, la base de datos no deja: se oculta con active = false)
export const deleteDeparture = async (businessId: string, id: string): Promise<void> => {
  if (isSupabaseEnabled()) {
    await mutate(`/rest/v1/departures?id=eq.${id}&business_id=eq.${businessId}`, 'DELETE');
    return;
  }
  saveToStorage(departuresKey(businessId), getFromStorage<Departure[]>(departuresKey(businessId), []).filter(d => d.id !== id));
};

// Aparta lugares en una salida. El precio lo calcula el servidor.
// Errores: invalid_departure, departure_closed, invalid_tickets, waiver_required, too_many_bookings, not_enough_seats...
export const createTourBooking = async (
  businessId: string,
  data: { customerName: string; customerPhone: string; departure: Departure; tour: Service; adults: number; children: number },
  waiverAccepted = false,
  captchaToken?: string
): Promise<{ id: string; folio?: string }> => {
  if (isSupabaseEnabled()) {
    const id = await callBookingRpc('tour', 'create_tour_booking', {
      p_business: businessId,
      p_name: data.customerName,
      p_phone: data.customerPhone,
      p_departure: data.departure.id,
      p_adults: data.adults,
      p_children: data.children,
      p_waiver: waiverAccepted
    }, captchaToken);
    let folio: string | undefined;
    try {
      const mine = await getMyBookings(businessId, data.customerPhone);
      folio = mine.find(b => b.id === id)?.folio;
    } catch (e) {
      console.error('No se pudo leer el folio de la reserva', e);
    }
    return { id, folio };
  }

  const party = data.adults + data.children;
  const upcoming = await getUpcomingDepartures(businessId);
  const current = upcoming.find(d => d.id === data.departure.id);
  if (!current) throw new Error('departure_closed');
  if (current.seatsTaken + party > current.capacity) throw new Error('not_enough_seats');
  return createBooking(
    businessId,
    {
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      selectedServices: [data.tour],
      totalPrice: data.adults * data.tour.price + data.children * (data.tour.childPrice || 0),
      totalDuration: data.tour.durationMinutes,
      date: dateStringToIso(data.departure.date),
      timeSlot: data.departure.timeSlot,
      locationId: data.departure.locationId || data.tour.locationId || null,
      departureId: data.departure.id,
      adults: data.adults,
      children: data.children,
      partySize: party
    },
    waiverAccepted
  );
};
