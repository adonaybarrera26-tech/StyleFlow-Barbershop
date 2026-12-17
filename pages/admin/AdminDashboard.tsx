import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Booking, BookingStatus, BusinessLocation, ClassCancellation, ClassTime, Professional, Service, BusinessSettings, LoyaltyRedemption } from '../../types';
import { getBookings, getServices, getLocations, getProfessionals, saveService, deleteService, deleteBooking, getBusinessSettings, saveBusinessSettings, cleanupOldBookings, getClassTimes, getClassCancellations, isAdminLoggedIn, logoutAdmin, setBookingStatus, setBookingReminded, setBookingReviewRequested, getLoyaltyProgram, getLoyaltyBalances, getTodayRedemptions } from '../../services/dataService';
import { Download, Plus, Trash2, Edit2, Clock, CalendarCheck, CalendarDays, Printer, Filter, Settings, Save, CheckCircle2, XCircle, X, RefreshCw, MessageCircle, MapPin, User, Users, Search, Star, ExternalLink, Share2 } from 'lucide-react';
import { DEFAULT_SETTINGS, DEFAULT_WAIVER_TEXT } from '../../constants';
import { useBusiness } from '../../services/BusinessContext';
import { isSupabaseEnabled } from '../../services/supabase';
import { formatMXN, formatTime, formatDateTimeShort, getDateParts, escapeHtml, buildCustomerWhatsAppLink, buildShareWhatsAppLink, isValidMexicanPhone, toWhatsAppNumber } from '../../services/format';
import AdminSummary from './AdminSummary';
import AdminLocations, { HourSelect, WEEK_DAYS } from './AdminLocations';
import AdminProfessionals from './AdminProfessionals';
import AdminAccount from './AdminAccount';
import AdminAccess from './AdminAccess';
import { AdminRole, canManageAccess, canManageBusiness, getMyAdminInfo } from '../../services/access';
import AdminCustomers from './AdminCustomers';
import AdminLoyaltySettings from './AdminLoyaltySettings';
import { PanelLoyalty } from '../../services/loyalty';
import AdminReminders from './AdminReminders';
import AdminReviews from './AdminReviews';
import AdminTelegram from './AdminTelegram';
import AdminQr from './AdminQr';
import AdminDepartures from './AdminDepartures';
import AdminTourFields from './AdminTourFields';
import AdminReschedule from './AdminReschedule';
import { isTours } from '../../services/categories';
import { addDaysKey, classErrorMessage, fixedClassesNotice, isCancelledClassBooking, isClassBusiness, mexicoNow } from '../../services/classes';
import { canSeeClassesTab } from '../../services/roles';
import AdminClasses from './AdminClasses';
import { showClassFields } from '../../services/serviceForm';
import { ACTIVITY_TYPES, sectionsOn, toActivityType, typeName } from '../../services/activityTypes';
import { partyText } from '../../services/tours';
import StatusChip from '../../components/StatusChip';
import { buildBookingConfirmedMessage, buildGenericReviewMessage, buildReviewRequestMessage } from '../../services/ticket';
import { hasEnded, isValidReviewUrl } from '../../services/reviews';
import { cleanWorkHours, validateWorkHours } from '../../services/hours';

const AdminDashboard: React.FC = () => {
  const { business, path, url: businessUrl, refreshLocations, hasAgenda } = useBusiness();
  // Plan Básica: sin agenda, así que el panel solo trae servicios, QR y horario de atención
  // Tours: pestaña Salidas, "Reservas" en vez de "Citas", "Tours" en vez de "Servicios" y sin Equipo
  const tours = isTours(business.category);
  // Negocio de clases (estudios): ve cupo, maestro y WhatsApp por clase, y el nivel Maestro. Los demás giros no.
  const classBusiness = isClassBusiness(business.category);
  const [activeTab, setActiveTab] = useState<'summary' | 'bookings' | 'departures' | 'customers' | 'classes' | 'services' | 'locations' | 'team' | 'myschedule' | 'qr' | 'settings'>(hasAgenda ? 'summary' : 'services');
  // Nivel de acceso de quien está en el panel (null = todavía se está revisando).
  // Sin Supabase (modo demo) hay una sola persona y es Dueño. La base de datos es la que manda: esto solo esconde lo que no le toca.
  const [role, setRole] = useState<AdminRole | null>(isSupabaseEnabled() ? null : 'owner');
  const canManage = role !== null && canManageBusiness(role); // Dueño o Gerencia: servicios, horarios, equipo, avisos y resumen de ingresos
  const canAccess = role !== null && canManageAccess(role, classBusiness); // Dueño y Gerencia agregan accesos (cada uno a los niveles de abajo); en los estudios también Recepción, que agrega Maestros
  const isTeacher = role === 'teacher'; // Maestro: solo su agenda y su horario
  const [myProfessionalId, setMyProfessionalId] = useState<string | null>(null); // ficha de Equipo del Maestro
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  // Todas las sucursales del negocio (también las ocultas)
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  // Todos los profesionales del negocio (también los ocultos)
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  // Clases con horario fijo y sus fechas canceladas (solo en negocios de clases, #22)
  const [classTimes, setClassTimes] = useState<ClassTime[]>([]);
  const [classCancellations, setClassCancellations] = useState<ClassCancellation[]>([]);
  // Filtros de la lista de citas: '' = todas las sucursales / todos los profesionales
  const [locationFilter, setLocationFilter] = useState('');
  const [proFilter, setProFilter] = useState('');
  // Buscador (folio, nombre o celular) y filtro de citas que faltan por confirmar
  const [search, setSearch] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_SETTINGS);
  // Enlace de reseñas de Google ya guardado (lo que se usa en los mensajes; el de Configuración puede estar sin guardar)
  const [savedReviewUrl, setSavedReviewUrl] = useState('');
  const [editingService, setEditingService] = useState<Partial<Service> | null>(null);
  // El servicio como estaba al abrirlo (no el borrador): decide si salen los campos de clase, así vaciarlos no los esconde
  const savedService = services.find(s => s.id === editingService?.id);
  const classFields = hasAgenda && !tours && showClassFields(classBusiness, savedService);
  // Campo "Sección" (Clase, Servicio o Taller) y su etiqueta en la lista: solo con las secciones prendidas (#28)
  const sectionField = sectionsOn(business, tours);
  const [showTodayOnly, setShowTodayOnly] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Aviso emergente
  const [notification, setNotification] = useState<{type: 'success' | 'error', message: string} | null>(null);
  // Servicio pendiente de eliminar (ventana de confirmación)
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);
  // Cita pendiente de cancelar (ventana de confirmación)
  const [bookingToDelete, setBookingToDelete] = useState<Booking | null>(null);
  // Cita recién cancelada (para ofrecer avisarle al cliente por WhatsApp)
  const [cancelledBooking, setCancelledBooking] = useState<Booking | null>(null);
  // Cita que se está reagendando (ventana para elegir día, con quién y hora)
  const [bookingToReschedule, setBookingToReschedule] = useState<Booking | null>(null);

  // Tarjeta de lealtad (#24): se lee aparte de loadData, para que un error no tumbe Citas ni Clientes (R3.9).
  // null = el negocio no la tiene o no se pudo leer. Cada recarga toma un número y solo guarda la más reciente (R3.14).
  const [loyalty, setLoyalty] = useState<PanelLoyalty | null>(null);
  const loyaltyReq = useRef(0);

  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    const checkAccess = async () => {
      const isAuth = await isAdminLoggedIn(business);
      if (cancelled) return;
      if (!isAuth) {
        navigate(path('/admin/login'));
        return;
      }
      if (isSupabaseEnabled()) {
        // Si no se puede saber el nivel, se queda con uno bajo (Recepción); la base de datos igual decide lo que se guarda
        const info = await getMyAdminInfo(business.id);
        if (cancelled) return;
        setRole(info?.role ?? 'reception');
        setMyProfessionalId(info?.professionalId ?? null);
      }
      loadData();
    };
    checkAccess();
    return () => { cancelled = true; };
  }, [navigate]);

  // Recepción y Maestro no ven las pestañas de configuración (y el Maestro tampoco Clientes ni QR): si caen en una
  // (por ejemplo, la de inicio de un plan Básica), pasan a una que sí ven
  useEffect(() => {
    const hidden =
      role === 'reception' ? ['departures', 'services', 'locations', 'team', 'myschedule']
      : role === 'teacher' ? ['departures', 'classes', 'services', 'locations', 'team', 'customers', 'qr']
      : role === 'owner' || role === 'manager' ? ['myschedule']
      : [];
    if (hidden.includes(activeTab) || (activeTab === 'classes' && role !== null && !canSeeClassesTab(role, business.plan, classBusiness))) {
      setActiveTab(hasAgenda ? 'summary' : 'settings');
    }
  }, [role, activeTab, hasAgenda]);

  // Actualización automática cada 5 minutos (300000 ms) si está activada
  useEffect(() => {
      let intervalId: any;
      if (autoRefresh) {
          intervalId = setInterval(() => {
              loadData(true); // true = actualización silenciosa
          }, 300000);
      }
      return () => {
          if (intervalId) clearInterval(intervalId);
      };
  }, [autoRefresh]);

  // Ocultar el aviso después de 3 segundos
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => {
        setNotification(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const loadData = async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
        // Primero limpiar citas antiguas (ayer y antes)
        await cleanupOldBookings();

        const b = await getBookings(business.id);
        const s = await getServices(business.id);
        const config = await getBusinessSettings(business.id);
        // Si no se pueden leer las sucursales, el panel sigue funcionando como un solo lugar
        const locs = await getLocations(business.id).catch(() => [] as BusinessLocation[]);
        const pros = await getProfessionals(business.id).catch(() => [] as Professional[]);
        // Clases fijas: solo en negocios de clases. Las fechas canceladas desde hace 60 días, para la marca
        // "Clase cancelada este día" también en las citas pasadas recientes (R4.4)
        let fixed: { times: ClassTime[]; cancellations: ClassCancellation[] } | null = { times: [], cancellations: [] };
        if (classBusiness) {
          fixed = await Promise.all([
            getClassTimes(business.id),
            getClassCancellations(business.id, addDaysKey(mexicoNow(new Date()).todayKey, -60))
          ])
            .then(([times, cancellations]) => ({ times, cancellations }))
            .catch(e => {
              console.error('No se pudieron cargar las clases fijas', e);
              return null;
            });
        }

        // Ordenar citas: día ascendente y luego hora ascendente
        const sortedBookings = b.sort((a, b) => {
            const dateA = new Date(a.date);
            const dateB = new Date(b.date);

            // Normalizar a AAAAMMDD para comparar solo días del calendario
            const dayA = dateA.getFullYear() * 10000 + dateA.getMonth() * 100 + dateA.getDate();
            const dayB = dateB.getFullYear() * 10000 + dateB.getMonth() * 100 + dateB.getDate();

            if (dayA !== dayB) return dayA - dayB; // La fecha más próxima primero
            return a.timeSlot.localeCompare(b.timeSlot); // La hora más temprana primero
        });

        setBookings(sortedBookings);
        setServices(s);
        setLocations(locs);
        setProfessionals(pros);
        if (fixed) {
          setClassTimes(fixed.times);
          setClassCancellations(fixed.cancellations);
        } else if (!silent) {
          setNotification({ type: 'error', message: 'No se pudieron cargar las clases fijas. Recarga la página.' });
        }
        // La actualización automática no toca la configuración: así no borra lo que se esté editando sin guardar
        if (!silent) setSettings(config);
        setSavedReviewUrl(isValidReviewUrl(config.googleReviewUrl) ? config.googleReviewUrl.trim() : '');
    } catch (error) {
        console.error("No se pudieron cargar los datos", error);
        handleActionError(error, 'No se pudieron cargar los datos. Revisa tu internet e intenta de nuevo.', silent);
    } finally {
        if (!silent) setIsRefreshing(false);
    }
  };

  // Vuelve a leer la tarjeta con el nivel de acceso actual (R3.7). El Maestro y quien todavía no tiene nivel no la piden (R3.6, R3.9).
  const reloadLoyalty = () => {
    const n = ++loyaltyReq.current;
    const allowed = role === 'owner' || role === 'manager' || role === 'reception';
    if (!hasAgenda || !allowed || !isSupabaseEnabled()) {
      setLoyalty(null);
      return;
    }
    const canUndo = role === 'owner' || role === 'manager';
    getLoyaltyProgram(business.id)
      .then(async program => {
        if (!program) return null;
        const [balances, redemptions] = await Promise.all([
          getLoyaltyBalances(business.id),
          // Los canjes de hoy solo sirven para "Deshacer"; si no se leen, la tarjeta sale igual sin ese botón
          canUndo ? getTodayRedemptions(business.id).catch(() => [] as LoyaltyRedemption[]) : Promise.resolve([] as LoyaltyRedemption[])
        ]);
        return { program, balances, redemptions };
      })
      .then(result => {
        if (n === loyaltyReq.current) setLoyalty(result);
      })
      .catch(e => {
        console.error('No se pudo leer la tarjeta de lealtad', e);
        if (n === loyaltyReq.current) setLoyalty(null);
      });
  };

  // Cada vez que cambian las citas (Actualizar, la actualización automática, al borrar una cita) o el nivel de acceso.
  // No se llama desde loadData: el intervalo y checkAccess usan la loadData del primer render, con role en null (R3.7).
  useEffect(() => {
    reloadLoyalty();
  }, [bookings, role, hasAgenda]);

  // Si la sesión venció, se regresa al acceso; si no, se muestra un aviso
  const handleActionError = (error: unknown, message: string, silent = false) => {
    if (error instanceof Error && error.message === 'session_expired') {
      navigate(path('/admin/login'));
      return;
    }
    if (!silent) setNotification({ type: 'error', message });
  };

  // Fecha en partes: día de la semana y "26 de noviembre de 2026"
  const getFormattedDateParts = (dateStr: string) => getDateParts(new Date(dateStr));

  const exportExcel = async () => {
    // xlsx se carga solo cuando hace falta para no hacer pesada la app
    const XLSX = await import('xlsx');
    const dataToExport = getDisplayedBookings();
    const data = dataToExport.map(b => {
      const { full } = getFormattedDateParts(b.date);
      return {
        'Folio': b.folio || '',
        'Cliente': b.customerName,
        'Celular': b.customerPhone,
        ...(locations.length > 0 ? { 'Sucursal': locationName(b) } : {}),
        ...(professionals.length > 0 ? { 'Con': proName(b) } : {}),
        [tours ? 'Tour' : 'Servicios']: b.selectedServices.map(s => s.title).join(', '),
        ...(tours ? { 'Personas': partyText(b.adults, b.children, 'es') } : {}),
        'Fecha': full,
        'Hora': formatTime(b.timeSlot),
        'Total (MXN)': b.totalPrice,
        'Estado': statusText(b),
        'Registrada': formatDateTimeShort(new Date(b.createdAt))
      };
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Citas");
    XLSX.writeFile(wb, showTodayOnly ? `${business.slug}_citas_de_hoy.xlsx` : `${business.slug}_todas_las_citas.xlsx`);
  };

  // Función general de impresión (sirve para "Imprimir todas" y "Imprimir día")
  const handlePrint = (bookingsToPrint: Booking[], title: string) => {
      const grouped = groupBookingsByDate(bookingsToPrint);
      // Fechas en orden ascendente
      const sortedKeys = Object.keys(grouped).sort((a, b) => {
        const [yA, mA, dA] = a.split('-').map(Number);
        const [yB, mB, dB] = b.split('-').map(Number);
        const dateA = new Date(yA, mA, dA).getTime();
        const dateB = new Date(yB, mB, dB).getTime();
        return dateA - dateB;
      });

      const printWindow = window.open('', '_blank');
      if (printWindow) {
          printWindow.document.write(`
              <html lang="es-MX">
              <head>
                  <title>Imprimir citas - ${escapeHtml(title)}</title>
                  <style>
                      body { font-family: Arial, Helvetica, sans-serif; padding: 20px; color: #000; }
                      h1 { text-align: center; margin-bottom: 10px; font-size: 24px; border-bottom: 2px solid #000; padding-bottom: 10px; }
                      h2 { font-size: 18px; margin-top: 30px; margin-bottom: 10px; background-color: #eee; padding: 10px; border-radius: 5px; }
                      .meta { text-align: center; margin-bottom: 30px; color: #555; font-size: 14px; }
                      table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                      th, td { border: 1px solid #ccc; padding: 8px; text-align: center; font-size: 13px; }
                      th { background-color: #f0f0f0; font-weight: bold; }
                      .total-row { font-weight: bold; background-color: #fafafa; }
                      @media print {
                          body { padding: 0; }
                          button { display: none; }
                          h2 { break-after: avoid; }
                          table { break-inside: auto; }
                          tr { break-inside: avoid; break-after: auto; }
                      }
                  </style>
              </head>
              <body>
                  <h1>${escapeHtml(business.name)}</h1>
                  <div class="meta">Reporte de citas: ${escapeHtml(title)}</div>

                  ${sortedKeys.map(dateKey => {
                      const dayBookings = grouped[dateKey];
                      dayBookings.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));

                      const sampleDate = dayBookings[0].date;
                      const { full, weekday } = getFormattedDateParts(sampleDate);

                      return `
                          <div class="date-group">
                              <h2>${escapeHtml(weekday)}, ${escapeHtml(full)}</h2>
                              <table>
                                  <thead>
                                      <tr>
                                          <th width="12%">Hora</th>
                                          <th width="9%">Folio</th>
                                          <th width="22%">Cliente</th>
                                          <th width="18%">Celular</th>
                                          ${locations.length > 0 ? '<th width="15%">Sucursal</th>' : ''}
                                          ${professionals.length > 0 ? '<th width="12%">Con</th>' : ''}
                                          <th width="18%">Servicios</th>
                                          <th width="12%">Total (MXN)</th>
                                          <th width="10%">Estado</th>
                                      </tr>
                                  </thead>
                                  <tbody>
                                      ${dayBookings.map(b => `
                                          <tr>
                                              <td><b>${escapeHtml(formatTime(b.timeSlot))}</b></td>
                                              <td>${escapeHtml(b.folio || '')}</td>
                                              <td>${escapeHtml(b.customerName)}</td>
                                              <td>${escapeHtml(b.customerPhone)}</td>
                                              ${locations.length > 0 ? `<td>${escapeHtml(locationName(b))}</td>` : ''}
                                              ${professionals.length > 0 ? `<td>${escapeHtml(proName(b))}</td>` : ''}
                                              <td>${escapeHtml(b.selectedServices.map(s => s.title).join(', '))}${b.departureId ? ` · ${escapeHtml(partyText(b.adults, b.children, 'es'))}` : ''}</td>
                                              <td>${escapeHtml(formatMXN(b.totalPrice))}</td>
                                              <td>${escapeHtml(statusText(b))}</td>
                                          </tr>
                                      `).join('')}
                                  </tbody>
                              </table>
                          </div>
                      `;
                  }).join('')}
              </body>
              </html>
          `);
          printWindow.document.close();
          // La política de seguridad no deja correr scripts dentro de la ventana nueva: la impresión se pide desde aquí
          setTimeout(() => { printWindow.focus(); printWindow.print(); }, 300);
      }
  };

  const handleSaveService = async () => {
    if (!editingService?.title || !editingService?.price) return;

    // WhatsApp de la clase: vacío (usa el del negocio) o un celular de 10 dígitos
    const waRaw = (editingService.whatsapp || '').trim();
    if (classFields && waRaw && !isValidMexicanPhone(waRaw)) {
      setNotification({ type: 'error', message: 'El WhatsApp de la clase debe ser un celular de 10 dígitos.' });
      return;
    }

    const newService: Service = {
      id: editingService.id || Math.random().toString(36).substr(2, 9),
      title: editingService.title,
      price: Number(editingService.price),
      durationMinutes: Number(editingService.durationMinutes) || 30,
      description: editingService.description || '',
      locationId: editingService.locationId || null,
      capacity: classFields && editingService.capacity ? Math.min(50, Math.max(1, Math.round(Number(editingService.capacity)))) : null,
      professionalId: classFields ? editingService.professionalId || null : null,
      whatsapp: classFields && waRaw ? toWhatsAppNumber(waRaw) : null,
      ...(tours
        ? {
            childPrice: editingService.childPrice == null ? null : Math.max(0, Number(editingService.childPrice) || 0),
            childLabel: (editingService.childLabel || '').trim(),
            titleEn: (editingService.titleEn || '').trim(),
            descriptionEn: (editingService.descriptionEn || '').trim(),
            stops: (editingService.stops || []).map(stop => stop.trim()).filter(Boolean),
            photoUrl: editingService.photoUrl || ''
          }
        : {}),
      // Sección (#28): solo con el campo; así editar otra cosa no la cambia, y los demás negocios guardan lo mismo de antes
      ...(sectionField ? { activityType: editingService.activityType } : {})
    };

    try {
      await saveService(business.id, newService, classFields, sectionField);
      setEditingService(null);
      loadData(true);
      setNotification({ type: 'success', message: tours ? 'Tour guardado correctamente.' : 'Servicio guardado correctamente.' });
    } catch (e) {
      // class_keeps_capacity: la clase tiene horario fijo y no puede quedarse sin lugares (R1.2)
      handleActionError(e, (e instanceof Error && classErrorMessage(e.message)) || 'No se pudo guardar el servicio. Intenta de nuevo.');
    }
  };

  const handleDeleteService = (service: Service) => {
    setServiceToDelete(service);
  };

  const confirmDeleteService = async () => {
    if (!serviceToDelete) return;
    try {
      await deleteService(business.id, serviceToDelete.id);
      setServiceToDelete(null);
      loadData(true);
      setNotification({ type: 'success', message: 'Servicio eliminado correctamente.' });
    } catch (e) {
      setServiceToDelete(null);
      handleActionError(e, 'No se pudo eliminar el servicio. Intenta de nuevo.');
    }
  };

  // Mensaje de WhatsApp para avisarle al cliente que su cita se canceló
  const buildCancellationLink = (b: Booking): string => {
    const { weekday, full } = getFormattedDateParts(b.date);
    const firstName = b.customerName.trim().split(/\s+/)[0];
    const services = b.selectedServices.map(s => s.title).join(', ');
    const site = businessUrl;
    const message =
      `Hola ${firstName}, te escribimos de ${business.name}. ` +
      `Tu cita${b.folio ? ` con folio ${b.folio}` : ''} del ${weekday.toLowerCase()} ${full} a las ${formatTime(b.timeSlot)} (${services}) se canceló. ` +
      `Si quieres reagendar, puedes reservar otra aquí: ${site} ¡Gracias!`;
    return buildCustomerWhatsAppLink(b.customerPhone, message);
  };

  const confirmDeleteBooking = async () => {
    if (!bookingToDelete) return;
    try {
      await deleteBooking(business.id, bookingToDelete.id);
      setCancelledBooking(bookingToDelete);
      setBookingToDelete(null);
      loadData(true);
    } catch (e) {
      setBookingToDelete(null);
      handleActionError(e, 'No se pudo cancelar la cita. Intenta de nuevo.');
    }
  };

  const handleSaveSettings = async () => {
    const reviewUrl = settings.googleReviewUrl.trim();
    if (reviewUrl && !isValidReviewUrl(reviewUrl)) {
      setNotification({ type: 'error', message: 'El enlace de reseñas debe empezar con https:// y no llevar espacios.' });
      return;
    }
    // "Sin descanso" va vacío (null). Los tours no ven las horas aquí, así que no se les revisan.
    const hours = cleanWorkHours(settings);
    const hoursError = tours ? '' : validateWorkHours(hours, 'apertura');
    if (hoursError) {
      setNotification({ type: 'error', message: hoursError });
      return;
    }
    setSavingSettings(true);
    try {
      await saveBusinessSettings(business.id, { ...hours, googleReviewUrl: reviewUrl });
      setSettings(current => ({ ...current, googleReviewUrl: reviewUrl }));
      setSavedReviewUrl(reviewUrl);
      setNotification({ type: 'success', message: 'Configuración guardada correctamente.' });
    } catch (e) {
      handleActionError(e, 'No se pudo guardar la configuración. Intenta de nuevo.');
    } finally {
      setSavingSettings(false);
    }
  };

  const toggleDayOff = (dayIndex: number) => {
      const current = settings.offDays;
      if (current.includes(dayIndex)) {
          setSettings({...settings, offDays: current.filter(d => d !== dayIndex)});
      } else {
          setSettings({...settings, offDays: [...current, dayIndex]});
      }
  };

  const logout = async () => {
      await logoutAdmin(business);
      navigate(path('/admin/login'));
  }

  // Nombre de la sucursal de una cita ('' si el negocio no usa sucursales o la cita es anterior a ellos)
  function locationName(b: Booking): string {
      return locations.find(l => l.id === b.locationId)?.name || '';
  }

  // Nombre del profesional de una cita ('' si el negocio no usa profesionales o la cita es anterior a ellos)
  function proName(b: Booking): string {
      return professionals.find(p => p.id === b.professionalId)?.name || '';
  }

  // ¿La cita es de hoy en adelante? (las pasadas ya no se confirman)
  function isUpcoming(b: Booking): boolean {
      const d = new Date(b.date);
      const t = new Date();
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()) >= new Date(t.getFullYear(), t.getMonth(), t.getDate());
  }

  // Texto del estado para Excel e impresión ('' en citas que ya pasaron y nunca se confirmaron)
  function statusText(b: Booking): string {
      if (b.status === 'confirmed') return 'Confirmada';
      return isUpcoming(b) ? 'Por confirmar' : '';
  }

  // ¿La cita coincide con lo escrito en el buscador? Folio, nombre o celular
  const matchesSearch = (b: Booking): boolean => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const digits = q.replace(/\D/g, '');
      return (
          (b.folio || '').toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          (digits.length >= 3 && b.customerPhone.replace(/\D/g, '').includes(digits))
      );
  };

  const needsConfirmation = (b: Booking): boolean => b.status !== 'confirmed' && isUpcoming(b);
  const pendingCount = bookings.filter(needsConfirmation).length;

  // Mensaje de WhatsApp para el cliente: "tu cita quedó confirmada"
  const buildConfirmedLink = (b: Booking): string => {
      const location = locations.find(l => l.id === b.locationId);
      return buildCustomerWhatsAppLink(
          b.customerPhone,
          buildBookingConfirmedMessage(b, {
              businessName: business.name,
              siteUrl: businessUrl,
              locationName: location?.name,
              locationAddress: location?.address,
              professionalName: proName(b) || undefined
          })
      );
  };

  // Cambia el estado de una cita (se ve al instante; si no se pudo guardar, regresa como estaba)
  const changeStatus = async (b: Booking, status: BookingStatus) => {
      const previous = b.status;
      setBookings(list => list.map(x => (x.id === b.id ? { ...x, status } : x)));
      try {
          await setBookingStatus(business.id, b.id, status);
      } catch (e) {
          setBookings(list => list.map(x => (x.id === b.id ? { ...x, status: previous } : x)));
          handleActionError(e, 'No se pudo guardar el estado de la cita. Intenta de nuevo.');
      }
  };

  // Marca (o quita) que ya se le mandó el recordatorio al cliente (se ve al instante; si falla, regresa como estaba)
  const changeReminded = async (b: Booking, reminded: boolean) => {
      const previous = b.remindedAt ?? null;
      const next = reminded ? new Date().toISOString() : null;
      setBookings(list => list.map(x => (x.id === b.id ? { ...x, remindedAt: next } : x)));
      try {
          await setBookingReminded(business.id, b.id, next);
      } catch (e) {
          setBookings(list => list.map(x => (x.id === b.id ? { ...x, remindedAt: previous } : x)));
          handleActionError(e, 'No se pudo guardar el recordatorio. Intenta de nuevo.');
      }
  };

  // Marca (o quita) que ya se le pidió la reseña en Google al cliente (se ve al instante; si falla, regresa como estaba)
  const changeReviewRequested = async (b: Booking, requested: boolean) => {
      const previous = b.reviewRequestedAt ?? null;
      const next = requested ? new Date().toISOString() : null;
      setBookings(list => list.map(x => (x.id === b.id ? { ...x, reviewRequestedAt: next } : x)));
      try {
          await setBookingReviewRequested(business.id, b.id, next);
      } catch (e) {
          setBookings(list => list.map(x => (x.id === b.id ? { ...x, reviewRequestedAt: previous } : x)));
          handleActionError(e, 'No se pudo guardar la reseña pedida. Intenta de nuevo.');
      }
  };

  // Mensaje de WhatsApp para pedirle la reseña en Google al cliente de una cita que ya terminó
  const buildReviewLink = (b: Booking): string =>
      buildCustomerWhatsAppLink(
          b.customerPhone,
          buildReviewRequestMessage(b, { businessName: business.name, reviewUrl: savedReviewUrl, professionalName: proName(b) || undefined })
      );

  const getDisplayedBookings = () => {
      const inLocation = (b: Booking) =>
          (!locationFilter || b.locationId === locationFilter) && (!proFilter || b.professionalId === proFilter) &&
          matchesSearch(b) && (!pendingOnly || needsConfirmation(b));
      if (showTodayOnly) {
          const today = new Date();
          const todayVal = today.getFullYear() * 10000 + today.getMonth() * 100 + today.getDate();

          return bookings
            .filter(b => {
                const bd = new Date(b.date);
                const bdVal = bd.getFullYear() * 10000 + bd.getMonth() * 100 + bd.getDate();
                return bdVal === todayVal && inLocation(b);
            })
            .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
      }
      return bookings.filter(inLocation);
  };

  // Agrupar las citas por fecha para la vista principal
  const groupBookingsByDate = (bookingList: Booking[]) => {
      const groups: { [key: string]: Booking[] } = {};
      bookingList.forEach(b => {
          // Se usa AAAA-M-D como llave para agrupar por día del calendario
          const d = new Date(b.date);
          const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
          if (!groups[key]) groups[key] = [];
          groups[key].push(b);
      });
      return groups;
  };

  const displayedBookings = getDisplayedBookings();
  const groupedBookings = groupBookingsByDate(displayedBookings);

  // Ordenar las fechas de menor a mayor (la más próxima primero)
  const sortedDateKeys = Object.keys(groupedBookings).sort((a, b) => {
      const [yA, mA, dA] = a.split('-').map(Number);
      const [yB, mB, dB] = b.split('-').map(Number);
      const dateA = new Date(yA, mA, dA).getTime();
      const dateB = new Date(yB, mB, dB).getTime();
      return dateA - dateB;
  });

  // id = número de día en JavaScript (0 = domingo ... 6 = sábado)
  const weekDays = WEEK_DAYS;

  return (
    <div className="space-y-6 pb-20 relative">
      {/* Aviso emergente */}
      {notification && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl max-w-sm w-full mx-4 relative transform animate-in zoom-in-95 duration-200">
                  <button
                      onClick={() => setNotification(null)}
                      className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors"
                  >
                      <X size={20} />
                  </button>

                  <div className="flex flex-col items-center text-center gap-4">
                      <div className={`w-16 h-16 rounded-full flex items-center justify-center ${notification.type === 'success' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'}`}>
                          {notification.type === 'success' ? <CheckCircle2 size={32} /> : <XCircle size={32} />}
                      </div>
                      <h3 className="text-xl font-bold text-white">
                          {notification.type === 'success' ? 'Listo' : 'Error'}
                      </h3>
                      <p className="text-slate-400">
                          {notification.message}
                      </p>

                      <button
                          onClick={() => setNotification(null)}
                          className={`mt-2 w-full py-3 rounded-xl font-bold text-paper transition-all ${
                              notification.type === 'success' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'
                          }`}
                      >
                          Entendido
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Ventana para confirmar la eliminación de un servicio */}
      {serviceToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl max-w-sm w-full mx-4 relative transform animate-in zoom-in-95 duration-200">
                  <button
                      onClick={() => setServiceToDelete(null)}
                      className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors"
                  >
                      <X size={20} />
                  </button>

                  <div className="flex flex-col items-center text-center gap-4">
                      <div className="w-16 h-16 rounded-full flex items-center justify-center bg-red-500/10 text-red-500">
                          <Trash2 size={32} />
                      </div>
                      <h3 className="text-xl font-bold text-white">Eliminar servicio</h3>
                      <p className="text-slate-400">
                          ¿Seguro que quieres eliminar «{serviceToDelete.title}»?
                      </p>
                      {(() => {
                        // R2.7: si la clase tiene clases fijas, cuántas son y cuántas citas próximas tienen
                        const notice = fixedClassesNotice(
                          'servicio',
                          serviceToDelete.title,
                          classTimes.filter(c => c.serviceId === serviceToDelete.id),
                          bookings,
                          mexicoNow(new Date())
                        );
                        return notice ? <p className="text-amber-400 text-sm">{notice}</p> : null;
                      })()}

                      <div className="flex gap-3 w-full">
                          <button
                              onClick={() => setServiceToDelete(null)}
                              className="flex-1 py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-all"
                          >
                              Cancelar
                          </button>
                          <button
                              onClick={confirmDeleteService}
                              className="flex-1 py-3 rounded-xl font-bold text-paper bg-red-600 hover:bg-red-700 transition-all"
                          >
                              Eliminar
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* Aviso de cita cancelada, con botón para avisarle al cliente por WhatsApp */}
      {cancelledBooking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl max-w-sm w-full mx-4 relative transform animate-in zoom-in-95 duration-200">
                  <button
                      onClick={() => setCancelledBooking(null)}
                      aria-label="Cerrar"
                      className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors"
                  >
                      <X size={20} />
                  </button>

                  <div className="flex flex-col items-center text-center gap-4">
                      <div className="w-16 h-16 rounded-full flex items-center justify-center bg-green-500/10 text-green-500">
                          <CheckCircle2 size={32} />
                      </div>
                      <h3 className="text-xl font-bold text-white">Cita cancelada</h3>
                      <p className="text-slate-400">
                          El horario de las {formatTime(cancelledBooking.timeSlot)} del {getFormattedDateParts(cancelledBooking.date).full} ya quedó libre. ¿Quieres avisarle a {cancelledBooking.customerName.trim().split(/\s+/)[0]} por WhatsApp?
                      </p>

                      <a
                          href={buildCancellationLink(cancelledBooking)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => setCancelledBooking(null)}
                          className="w-full bg-green-600 hover:bg-green-700 text-paper py-3 rounded-xl font-bold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-green-900/20"
                      >
                          <MessageCircle size={20} />
                          Avisar por WhatsApp
                      </a>
                      <button
                          onClick={() => setCancelledBooking(null)}
                          className="w-full py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-all"
                      >
                          Ahora no
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Ventana para reagendar una cita */}
      {bookingToReschedule && (
          <AdminReschedule
              booking={bookingToReschedule}
              bookings={bookings}
              settings={settings}
              locations={locations}
              professionals={professionals}
              services={services}
              classTimes={classTimes}
              classCancellations={classCancellations}
              businessId={business.id}
              businessName={business.name}
              siteUrl={businessUrl}
              onClose={() => setBookingToReschedule(null)}
              onDone={() => loadData(true)}
              onError={(e, message) => { setBookingToReschedule(null); handleActionError(e, message); }}
          />
      )}

      {/* Ventana para confirmar la cancelación de una cita */}
      {bookingToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/60 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-slate-900 border border-slate-700 p-8 rounded-3xl shadow-2xl max-w-sm w-full mx-4 relative transform animate-in zoom-in-95 duration-200">
                  <button
                      onClick={() => setBookingToDelete(null)}
                      aria-label="Cerrar"
                      className="absolute top-4 right-4 text-slate-500 hover:text-white transition-colors"
                  >
                      <X size={20} />
                  </button>

                  <div className="flex flex-col items-center text-center gap-4">
                      <div className="w-16 h-16 rounded-full flex items-center justify-center bg-red-500/10 text-red-500">
                          <Trash2 size={32} />
                      </div>
                      <h3 className="text-xl font-bold text-white">Cancelar cita</h3>
                      <p className="text-slate-400">
                          ¿Cancelar la cita de {bookingToDelete.customerName} el {getFormattedDateParts(bookingToDelete.date).full} a las {formatTime(bookingToDelete.timeSlot)}? El horario quedará libre. Después podrás avisarle al cliente por WhatsApp.
                      </p>

                      <div className="flex gap-3 w-full">
                          <button
                              onClick={() => setBookingToDelete(null)}
                              className="flex-1 py-3 rounded-xl font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-all"
                          >
                              Conservar
                          </button>
                          <button
                              onClick={confirmDeleteBooking}
                              className="flex-1 py-3 rounded-xl font-bold text-paper bg-red-600 hover:bg-red-700 transition-all"
                          >
                              Cancelar cita
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      <div className="flex flex-col md:flex-row justify-between items-center gap-4">
        <h2 className="text-3xl font-black text-white">Panel de administración</h2>
        <button onClick={logout} className="text-red-400 hover:text-red-300 text-sm font-medium border border-red-500/20 px-4 py-2 rounded-lg hover:bg-red-500/10 transition-colors">Cerrar sesión</button>
      </div>

      {role === null ? (
        <p className="pb-3 border-b border-slate-800 text-slate-500 text-sm">Cargando tu panel…</p>
      ) : (
      <div className="flex gap-4 border-b border-slate-800 overflow-x-auto">
        {hasAgenda && (
          <>
        <button
          onClick={() => setActiveTab('summary')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'summary' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          {canManage ? 'Resumen' : 'Pendientes'}
          {activeTab === 'summary' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        <button
          onClick={() => setActiveTab('bookings')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'bookings' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          {tours ? 'Reservas' : 'Citas'}
          {activeTab === 'bookings' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        {tours && canManage && (
        <button
          onClick={() => setActiveTab('departures')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'departures' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          Salidas
          {activeTab === 'departures' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        )}
        {!isTeacher && (
        <button
          onClick={() => setActiveTab('customers')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'customers' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          Clientes
          {activeTab === 'customers' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        )}
        {isTeacher && !tours && (
        <button
          onClick={() => setActiveTab('myschedule')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'myschedule' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          Mi horario
          {activeTab === 'myschedule' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        )}
          </>
        )}
        {hasAgenda && !tours && canSeeClassesTab(role, business.plan, classBusiness) && (
        <button
          onClick={() => setActiveTab('classes')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'classes' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          Clases
          {activeTab === 'classes' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        )}
        {canManage && (
        <button
          onClick={() => setActiveTab('services')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'services' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          {tours ? 'Tours' : 'Servicios'}
          {activeTab === 'services' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        )}
        {hasAgenda && canManage && (
          <>
        <button
          onClick={() => setActiveTab('locations')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'locations' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          {tours ? 'Puntos de encuentro' : 'Sucursales'}
          {activeTab === 'locations' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        {!tours && <button
          onClick={() => setActiveTab('team')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'team' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          Equipo
          {activeTab === 'team' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>}
          </>
        )}
        {!isTeacher && (
        <button
          onClick={() => setActiveTab('qr')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'qr' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          Mi QR
          {activeTab === 'qr' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
        )}
        <button
          onClick={() => setActiveTab('settings')}
          className={`pb-3 px-4 font-medium transition-colors whitespace-nowrap relative ${activeTab === 'settings' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-300'}`}
        >
          {canManage ? 'Configuración' : canAccess ? 'Cuenta y accesos' : 'Mi cuenta'}
          {activeTab === 'settings' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500"></div>}
        </button>
      </div>
      )}

      {activeTab === 'summary' && (
        <>
          <AdminReminders
            bookings={bookings}
            classTimes={classTimes}
            classCancellations={classCancellations}
            businessName={business.name}
            businessUrl={businessUrl}
            locations={locations}
            professionals={professionals}
            onRemind={b => changeReminded(b, true)}
            onUndo={b => changeReminded(b, false)}
          />
          {!isTeacher && (
          <AdminReviews
            bookings={bookings}
            businessName={business.name}
            reviewUrl={savedReviewUrl}
            professionals={professionals}
            tours={tours}
            onMark={b => changeReviewRequested(b, true)}
            onUndo={b => changeReviewRequested(b, false)}
            onOpenSettings={() => setActiveTab('settings')}
            canConfigure={canManage}
          />
          )}
          {/* Los ingresos del Resumen solo los ven Dueño y Gerencia */}
          {canManage && <AdminSummary bookings={bookings} onOpenBookings={() => setActiveTab('bookings')} />}
        </>
      )}

      {activeTab === 'customers' && (
        <AdminCustomers
          bookings={bookings}
          businessName={business.name}
          businessUrl={businessUrl}
          slug={business.slug}
          showSpending={canManage}
          businessId={business.id}
          loyalty={loyalty}
          canUndo={canManage}
          onLoyaltyChanged={() => reloadLoyalty()}
          onLoyaltySuccess={message => setNotification({ type: 'success', message })}
          onLoyaltyError={(error, message) => handleActionError(error, message)}
        />
      )}

      {activeTab === 'bookings' && (
        <div className="space-y-6 animate-in fade-in">

          {/* Barra de acciones */}
          <div className="flex flex-col xl:flex-row gap-4 justify-between bg-slate-900 p-4 rounded-xl border border-slate-800">
              <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                      <input
                          type="search"
                          value={search}
                          onChange={e => setSearch(e.target.value)}
                          placeholder="Buscar folio, nombre o celular"
                          aria-label="Buscar citas por folio, nombre o celular"
                          className="bg-slate-800 text-slate-200 placeholder:text-slate-500 pl-9 pr-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-amber-500 w-full sm:w-64"
                      />
                  </div>

                  <button
                      onClick={() => setPendingOnly(!pendingOnly)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${
                          pendingOnly
                          ? 'bg-amber-600 text-white shadow-lg shadow-amber-900/20 ring-2 ring-amber-500 ring-offset-2 ring-offset-slate-900'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                  >
                      Por confirmar ({pendingCount})
                  </button>

                  <button
                      onClick={() => setShowTodayOnly(!showTodayOnly)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-all ${
                          showTodayOnly
                          ? 'bg-amber-600 text-white shadow-lg shadow-amber-900/20 ring-2 ring-amber-500 ring-offset-2 ring-offset-slate-900'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                  >
                      {showTodayOnly ? <CalendarCheck size={18} /> : <Filter size={18} />}
                      {showTodayOnly ? 'Ver todas las citas' : 'Solo citas de hoy'}
                  </button>

                  <button
                    onClick={() => loadData(false)}
                    disabled={isRefreshing}
                    className="flex items-center gap-2 bg-slate-800 text-slate-300 px-4 py-2 rounded-lg hover:bg-slate-700 transition-colors border border-slate-700"
                  >
                    <RefreshCw size={18} className={isRefreshing ? 'animate-spin' : ''} />
                    <span>Actualizar</span>
                  </button>

                  <button
                    onClick={() => setAutoRefresh(!autoRefresh)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                        autoRefresh
                        ? 'bg-green-500/10 text-green-500 border-green-500/20'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                      <div className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-green-500 animate-pulse' : 'bg-slate-500'}`}></div>
                      {autoRefresh ? 'Actualización automática: sí' : 'Actualización automática: no'}
                  </button>

                  {locations.length > 0 && (
                      <select
                        value={locationFilter}
                        onChange={e => setLocationFilter(e.target.value)}
                        aria-label="Filtrar citas por sucursal"
                        className="bg-slate-800 text-slate-300 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-amber-500"
                      >
                          <option value="">Todas las sucursales</option>
                          {locations.map(l => (
                              <option key={l.id} value={l.id}>{l.name}</option>
                          ))}
                      </select>
                  )}

                  {professionals.length > 0 && !isTeacher && (
                      <select
                        value={proFilter}
                        onChange={e => setProFilter(e.target.value)}
                        aria-label="Filtrar citas por profesional"
                        className="bg-slate-800 text-slate-300 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-amber-500"
                      >
                          <option value="">Todo el equipo</option>
                          {professionals.map(p => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                      </select>
                  )}

                  {showTodayOnly && (
                      <span className="text-sm text-amber-500 font-medium animate-pulse ml-2">
                          {displayedBookings.length} {displayedBookings.length === 1 ? 'cita hoy' : 'citas hoy'}
                      </span>
                  )}
              </div>

              <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handlePrint(bookings, 'Todas las citas')}
                    className="flex items-center gap-2 bg-slate-700 text-white px-4 py-2 rounded-lg hover:bg-slate-600 transition-colors"
                  >
                    <Printer size={18} />
                    Imprimir todas
                  </button>
                  <button
                    onClick={exportExcel}
                    className="flex items-center gap-2 bg-green-700 text-paper px-4 py-2 rounded-lg hover:bg-green-600 transition-colors shadow-lg shadow-green-900/20"
                  >
                    <Download size={18} />
                    Exportar a Excel
                  </button>
              </div>
          </div>

          <div className="space-y-8">
            {sortedDateKeys.length === 0 ? (
                 <div className="bg-slate-900 rounded-xl p-12 text-center border border-slate-800">
                    <CalendarCheck size={48} className="mx-auto text-slate-700 mb-4" />
                    <p className="text-slate-500 text-lg">No hay citas para mostrar.</p>
                 </div>
            ) : (
                sortedDateKeys.map(dateKey => {
                    const dayBookings = groupedBookings[dateKey];
                    // Ordenar las citas del día por hora
                    dayBookings.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));

                    const sampleDate = dayBookings[0].date;
                    const { full, weekday } = getFormattedDateParts(sampleDate);

                    return (
                        <div key={dateKey} className="bg-slate-900 rounded-xl shadow-sm overflow-hidden border border-slate-800">
                            {/* Encabezado de la fecha */}
                            <div className="bg-slate-800/50 p-4 border-b border-slate-800 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <div className="bg-amber-500/10 text-amber-500 p-2 rounded-lg">
                                        <CalendarCheck size={20} />
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-white text-lg flex flex-wrap items-center gap-x-2">
                                            <span>{weekday},</span>
                                            <span className="text-amber-500">{full}</span>
                                        </h3>
                                        <span className="text-xs text-slate-500">{dayBookings.length} {dayBookings.length === 1 ? 'cita registrada' : 'citas registradas'}</span>
                                    </div>
                                </div>
                                <button
                                    onClick={() => handlePrint(dayBookings, `${weekday} ${full}`)}
                                    className="text-xs bg-slate-700 hover:bg-slate-600 text-white px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors"
                                >
                                    <Printer size={14} />
                                    Imprimir
                                </button>
                            </div>

                            {/* Tabla */}
                            <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left">
                                <thead className="bg-slate-950/50 text-slate-400 font-medium border-b border-slate-800">
                                <tr>
                                    <th className="p-4 w-28">Hora</th>
                                    <th className="p-4">Cliente</th>
                                    <th className="p-4">Servicios</th>
                                    <th className="p-4">Total</th>
                                    <th className="p-4 w-24"><span className="sr-only">Acciones</span></th>
                                </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800">
                                {dayBookings.map(booking => (
                                    <tr key={booking.id} className="hover:bg-slate-800/30 transition-colors">
                                    <td className="p-4">
                                        <div className="bg-slate-800 text-center py-1 px-2 rounded text-amber-500 font-bold border border-slate-700 whitespace-nowrap">
                                            {formatTime(booking.timeSlot)}
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <div className="font-bold text-white">{booking.customerName}</div>
                                        <div className="text-slate-500 text-xs font-mono mt-1">
                                            {booking.customerPhone}
                                            {booking.folio && <span className="ml-2 text-amber-500 font-bold tracking-widest">{booking.folio}</span>}
                                        </div>
                                        {locationName(booking) && (
                                            <div className="text-amber-500 text-xs mt-1 flex items-center gap-1">
                                                <MapPin size={12} aria-hidden="true" /> {locationName(booking)}
                                            </div>
                                        )}
                                        {proName(booking) && (
                                            <div className="text-slate-300 text-xs mt-1 flex items-center gap-1">
                                                <User size={12} aria-hidden="true" /> Con {proName(booking)}
                                            </div>
                                        )}
                                        {isCancelledClassBooking(booking, classTimes, classCancellations) && (
                                            <div className="text-red-400 text-xs font-bold mt-1">Clase cancelada este día</div>
                                        )}
                                        {isUpcoming(booking) && (
                                            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                                                <StatusChip status={booking.status} />
                                                {booking.status === 'confirmed' ? (
                                                    <>
                                                        <a
                                                            href={buildConfirmedLink(booking)}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-xs text-slate-300 underline underline-offset-2 hover:text-white"
                                                        >
                                                            Avisar otra vez
                                                        </a>
                                                        <button
                                                            type="button"
                                                            onClick={() => changeStatus(booking, 'pending')}
                                                            className="text-xs text-slate-500 underline underline-offset-2 hover:text-slate-300"
                                                        >
                                                            Deshacer
                                                        </button>
                                                    </>
                                                ) : (
                                                    <a
                                                        href={buildConfirmedLink(booking)}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        onClick={() => changeStatus(booking, 'confirmed')}
                                                        className="inline-flex items-center gap-1.5 whitespace-nowrap bg-green-600 hover:bg-green-700 text-paper text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                                                    >
                                                        <MessageCircle size={14} aria-hidden="true" /> Confirmar y avisar
                                                    </a>
                                                )}
                                            </div>
                                        )}
                                        {savedReviewUrl && hasEnded(booking) && (
                                            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                                                {booking.reviewRequestedAt ? (
                                                    <>
                                                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-green-400">
                                                            <Star size={14} aria-hidden="true" /> Reseña pedida
                                                        </span>
                                                        <a
                                                            href={buildReviewLink(booking)}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-xs text-slate-300 underline underline-offset-2 hover:text-white"
                                                        >
                                                            Mandar otra vez
                                                        </a>
                                                        <button
                                                            type="button"
                                                            onClick={() => changeReviewRequested(booking, false)}
                                                            className="text-xs text-slate-500 underline underline-offset-2 hover:text-slate-300"
                                                        >
                                                            Deshacer
                                                        </button>
                                                    </>
                                                ) : (
                                                    <a
                                                        href={buildReviewLink(booking)}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        onClick={() => changeReviewRequested(booking, true)}
                                                        className="inline-flex items-center gap-1.5 whitespace-nowrap border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                                                    >
                                                        <Star size={14} aria-hidden="true" /> Pedir reseña
                                                    </a>
                                                )}
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-4 text-slate-300">
                                        <div className="flex flex-wrap gap-1">
                                            {booking.selectedServices.map((s, idx) => (
                                                <span key={idx} className="bg-slate-800 px-2 py-0.5 rounded text-xs border border-slate-700">
                                                    {s.title}
                                                </span>
                                            ))}
                                            {booking.departureId && (
                                                <span className="bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded text-xs border border-amber-500/30">
                                                    {partyText(booking.adults, booking.children, 'es')}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="p-4 font-bold text-white">
                                        {formatMXN(booking.totalPrice)}
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-1">
                                        {isUpcoming(booking) && !booking.departureId && !isTeacher && (
                                            <button
                                                onClick={() => setBookingToReschedule(booking)}
                                                aria-label={`Reagendar la cita de ${booking.customerName}`}
                                                title="Reagendar cita"
                                                className="p-2 rounded-lg text-slate-500 hover:text-amber-500 hover:bg-amber-500/10 transition-colors"
                                            >
                                                <CalendarDays size={18} />
                                            </button>
                                        )}
                                        <button
                                            onClick={() => setBookingToDelete(booking)}
                                            aria-label={`Cancelar la cita de ${booking.customerName}`}
                                            title="Cancelar cita"
                                            className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                        >
                                            <Trash2 size={18} />
                                        </button>
                                        </div>
                                    </td>
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                            </div>
                        </div>
                    );
                })
            )}
          </div>
        </div>
      )}

      {activeTab === 'departures' && tours && canManage && (
        <AdminDepartures
          businessId={business.id}
          businessName={business.name}
          tours={services}
          locations={locations}
          bookings={bookings}
          onSuccess={message => setNotification({ type: 'success', message })}
          onError={handleActionError}
        />
      )}

      {activeTab === 'services' && canManage && (
        <div className="space-y-6 animate-in fade-in">
            {!editingService ? (
                 <button
                    onClick={() => setEditingService({})}
                    className="flex items-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-700 transition-colors border border-slate-700"
                 >
                    <Plus size={18} /> {tours ? 'Agregar tour' : 'Agregar servicio'}
                 </button>
            ) : null}

           {editingService && (
               <div className="bg-slate-900 p-6 rounded-xl border border-slate-800 space-y-4 animate-in fade-in slide-in-from-top-4">
                   <h3 className="font-bold text-white">{tours ? (editingService.id ? 'Editar tour' : 'Agregar tour') : (editingService.id ? 'Editar servicio' : 'Agregar servicio')}</h3>
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                       <div>
                         <label htmlFor="servicio-nombre" className="block text-slate-400 text-sm mb-2">{tours ? 'Nombre del tour' : 'Nombre del servicio'}</label>
                         <input
                            id="servicio-nombre"
                            type="text"
                            value={editingService.title || ''}
                            onChange={e => setEditingService({...editingService, title: e.target.value})}
                            className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                         />
                       </div>
                       <div>
                         <label htmlFor="servicio-precio" className="block text-slate-400 text-sm mb-2">{tours ? 'Precio por adulto (MXN)' : 'Precio (MXN)'}</label>
                         <input
                            id="servicio-precio"
                            type="number"
                            value={editingService.price || ''}
                            onChange={e => setEditingService({...editingService, price: Number(e.target.value)})}
                            className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                         />
                       </div>
                       {sectionField && (
                         <div>
                           <label htmlFor="servicio-seccion" className="block text-slate-400 text-sm mb-2">Sección</label>
                           <select
                              id="servicio-seccion"
                              value={toActivityType(editingService.activityType)}
                              onChange={e => setEditingService({...editingService, activityType: toActivityType(e.target.value)})}
                              className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                           >
                              {ACTIVITY_TYPES.map(t => <option key={t} value={t}>{typeName(t)}</option>)}
                           </select>
                         </div>
                       )}
                       {hasAgenda && (
                         <div>
                           <label htmlFor="servicio-duracion" className="block text-slate-400 text-sm mb-2">Duración (minutos)</label>
                           <input
                              id="servicio-duracion"
                              type="number"
                              value={editingService.durationMinutes || ''}
                              onChange={e => setEditingService({...editingService, durationMinutes: Number(e.target.value)})}
                              className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                           />
                         </div>
                       )}
                       {classFields && (
                         <div className="md:col-span-2">
                           <label htmlFor="service-capacity" className="block text-slate-400 text-sm mb-2">Lugares por clase</label>
                           <input
                              id="service-capacity"
                              type="number"
                              min={1}
                              max={50}
                              inputMode="numeric"
                              placeholder="Ej. 6"
                              value={editingService.capacity || ''}
                              onChange={e => setEditingService({...editingService, capacity: e.target.value === '' ? null : Number(e.target.value)})}
                              className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                           />
                           <p className="text-xs text-slate-500 mt-2">Cuántas personas caben en cada clase o sesión de este servicio (de 1 a 50). Si lo dejas vacío, manda el cupo general del horario ({settings.capacity}).</p>
                         </div>
                       )}
                       {classFields && professionals.length > 0 && (
                         <div className="md:col-span-2">
                           <label htmlFor="service-teacher" className="block text-slate-400 text-sm mb-2">Maestro que da la clase</label>
                           <select
                              id="service-teacher"
                              value={editingService.professionalId || ''}
                              onChange={e => {
                                const id = e.target.value || null;
                                // Si otra clase de ese maestro ya tiene WhatsApp, se copia para no escribirlo de nuevo
                                const known = id ? services.find(s => s.professionalId === id && s.whatsapp)?.whatsapp : null;
                                setEditingService({
                                  ...editingService,
                                  professionalId: id,
                                  whatsapp: editingService.whatsapp || known || null
                                });
                              }}
                              className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                           >
                              <option value="">Sin maestro fijo (el cliente elige con quién)</option>
                              {professionals
                                .filter(p => (p.active && (!editingService.locationId || !p.locationId || p.locationId === editingService.locationId)) || p.id === editingService.professionalId)
                                .map(p => <option key={p.id} value={p.id}>{p.name}{p.active ? '' : ' (oculto)'}</option>)}
                           </select>
                           <p className="text-xs text-slate-500 mt-2">Si eliges maestro, esta clase siempre se reserva con él y el cliente ya no tiene que escoger. Los maestros salen de la pestaña Equipo.</p>
                         </div>
                       )}
                       {classFields && (
                         <div className="md:col-span-2">
                           <label htmlFor="service-whatsapp" className="block text-slate-400 text-sm mb-2">WhatsApp de la clase</label>
                           <input
                              id="service-whatsapp"
                              type="tel"
                              inputMode="tel"
                              placeholder="10 dígitos, ej. 55 1234 5678"
                              value={(() => {
                                const digits = (editingService.whatsapp || '').replace(/\D/g, '');
                                return digits.length === 12 && digits.startsWith('52') ? digits.slice(2) : editingService.whatsapp || '';
                              })()}
                              onChange={e => setEditingService({...editingService, whatsapp: e.target.value})}
                              className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                           />
                           <p className="text-xs text-slate-500 mt-2">A este número llega el mensaje de "Confirmar por WhatsApp" de esta clase. Si lo dejas vacío, va al WhatsApp del negocio. Quien reserve verá este número: usa uno de trabajo.</p>
                         </div>
                       )}
                       <div>
                         <label htmlFor="servicio-descripcion" className="block text-slate-400 text-sm mb-2">Descripción (opcional)</label>
                         <input
                            id="servicio-descripcion"
                            type="text"
                            value={editingService.description || ''}
                            onChange={e => setEditingService({...editingService, description: e.target.value})}
                            className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                         />
                       </div>
                       {locations.length > 0 && (
                          <div className="md:col-span-2">
                              <label htmlFor="service-location" className="block text-slate-400 text-sm mb-2">{tours ? 'Punto de encuentro' : 'Disponible en'}</label>
                              <select
                                id="service-location"
                                value={editingService.locationId || ''}
                                onChange={e => setEditingService({...editingService, locationId: e.target.value || null})}
                                className="w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none"
                              >
                                  <option value="">{tours ? 'Sin punto de encuentro' : 'Todas las sucursales'}</option>
                                  {locations.map(l => (
                                      <option key={l.id} value={l.id}>{l.name}{l.active ? '' : ' (oculto)'}</option>
                                  ))}
                              </select>
                          </div>
                       )}
                       {tours && <AdminTourFields value={editingService} onChange={setEditingService} english={business.english} />}
                   </div>
                   <div className="flex justify-end gap-3">
                       <button onClick={() => setEditingService(null)} className="px-4 py-2 text-slate-400 hover:bg-slate-800 rounded-lg">Cancelar</button>
                       <button onClick={handleSaveService} className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700">Guardar</button>
                   </div>
               </div>
           )}

           <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
               {services.map(service => (
                   <div key={service.id} className="bg-slate-900 p-5 rounded-xl border border-slate-800 shadow-sm flex justify-between items-start group hover:border-slate-700 transition-all">
                       <div>
                           <h4 className="font-bold text-white text-lg">{service.title}</h4>
                           {sectionField && (
                               <span className="inline-block mt-1 text-xs font-medium text-amber-500 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">{typeName(toActivityType(service.activityType))}</span>
                           )}
                           <p className="text-sm text-slate-400 mt-2">{formatMXN(service.price)} MXN{tours && service.childPrice != null ? ` · niño ${formatMXN(service.childPrice)}` : ''}</p>
                           {hasAgenda && <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><Clock size={12}/> {service.durationMinutes} min</p>}
                           {hasAgenda && !tours && service.capacity != null && <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><Users size={12}/> {service.capacity === 1 ? '1 lugar' : `${service.capacity} lugares`}</p>}
                           {hasAgenda && !tours && service.professionalId && professionals.find(p => p.id === service.professionalId) && (
                               <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><User size={12}/> Con {professionals.find(p => p.id === service.professionalId)?.name}</p>
                           )}
                           {hasAgenda && !tours && service.whatsapp && (
                               <p className="text-xs text-slate-500 mt-1 flex items-center gap-1"><MessageCircle size={12}/> WhatsApp {service.whatsapp.length === 12 && service.whatsapp.startsWith('52') ? service.whatsapp.slice(2) : service.whatsapp}</p>
                           )}
                           {locations.length > 0 && (
                               <p className="text-xs text-amber-500 mt-1 flex items-center gap-1">
                                   <MapPin size={12} aria-hidden="true" /> {locations.find(l => l.id === service.locationId)?.name || (tours ? 'Sin punto de encuentro' : 'Todas las sucursales')}
                               </p>
                           )}
                       </div>
                       <div className="flex gap-2">
                           <button onClick={() => setEditingService(service)} className="p-2 text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 rounded-full transition-colors">
                               <Edit2 size={16} />
                           </button>
                           <button onClick={() => handleDeleteService(service)} className="p-2 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-full transition-colors">
                               <Trash2 size={16} />
                           </button>
                       </div>
                   </div>
               ))}
           </div>
        </div>
      )}

      {activeTab === 'locations' && canManage && (
        <AdminLocations
          businessId={business.id}
          locations={locations}
          settings={settings}
          onChanged={async () => {
            await loadData(true);
            await refreshLocations();
          }}
          onSuccess={message => setNotification({ type: 'success', message })}
          onError={handleActionError}
          tours={tours}
        />
      )}

      {activeTab === 'classes' && !tours && canSeeClassesTab(role, business.plan, classBusiness) && (
        <AdminClasses
          businessId={business.id}
          businessName={business.name}
          services={services}
          professionals={professionals}
          locations={locations}
          bookings={bookings}
          classTimes={classTimes}
          cancellations={classCancellations}
          onChanged={() => loadData(true)}
          onCancelBooking={b => setBookingToDelete(b)}
          onSuccess={message => setNotification({ type: 'success', message })}
          onError={handleActionError}
        />
      )}

      {activeTab === 'team' && canManage && (
        <AdminProfessionals
          businessId={business.id}
          professionals={professionals}
          classTimes={classTimes}
          bookings={bookings}
          locations={locations}
          settings={settings}
          onChanged={() => loadData(true)}
          onSuccess={message => setNotification({ type: 'success', message })}
          onError={handleActionError}
        />
      )}

      {activeTab === 'myschedule' && isTeacher && (
        <AdminProfessionals
          businessId={business.id}
          professionals={professionals}
          locations={locations}
          settings={settings}
          selfId={myProfessionalId}
          onChanged={() => loadData(true)}
          onSuccess={message => setNotification({ type: 'success', message })}
          onError={handleActionError}
        />
      )}
      {/* "Mi horario" del Maestro: sus clases fijas, solo en negocios de clases (R3.1) */}
      {activeTab === 'myschedule' && isTeacher && !tours && classBusiness && (
        <AdminClasses
          teacherId={myProfessionalId}
          businessId={business.id}
          businessName={business.name}
          services={services}
          professionals={professionals}
          locations={locations}
          bookings={bookings}
          classTimes={classTimes}
          cancellations={classCancellations}
          onChanged={() => loadData(true)}
          onCancelBooking={b => setBookingToDelete(b)}
          onSuccess={message => setNotification({ type: 'success', message })}
          onError={handleActionError}
        />
      )}
      {activeTab === 'myschedule' && isTeacher && !tours && isSupabaseEnabled() && (
        <AdminTelegram
          businessId={business.id}
          mine
          onSuccess={message => setNotification({ type: 'success', message })}
          onError={(error, message) => handleActionError(error, message)}
        />
      )}

      {activeTab === 'qr' && !isTeacher && <AdminQr url={businessUrl} slug={business.slug} businessName={business.name} />}

      {activeTab === 'settings' && (
        <>
          {canManage && (
          <div className="bg-slate-900 p-8 rounded-xl border border-slate-800 shadow-xl animate-in fade-in">
              <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-800">
                   <Settings className="text-amber-500" size={28} />
                   <h2 className="text-2xl font-bold text-white">{tours ? 'Configuración de tours' : hasAgenda ? 'Configuración de citas' : 'Horario de atención'}</h2>
              </div>

              {tours && (
                  <p className="text-slate-400 text-sm">
                      Las fechas, horas y cupos de cada recorrido se manejan en la pestaña <strong className="text-slate-200">Salidas</strong>.
                      Aquí van las reglas generales de tus reservas.
                  </p>
              )}
              {!tours && <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Horario de trabajo */}
                  <div className="space-y-4">
                      <h3 className="font-bold text-white text-lg">Horario de trabajo</h3>
                      <div className="grid grid-cols-2 gap-4">
                          <HourSelect
                            id="config-apertura"
                            label="Hora de apertura"
                            value={settings.workStartTime}
                            onChange={v => setSettings({...settings, workStartTime: v})}
                          />
                          <HourSelect
                            id="config-cierre"
                            label="Hora de cierre"
                            value={settings.workEndTime}
                            onChange={v => setSettings({...settings, workEndTime: v})}
                          />
                      </div>
                  </div>

                  {/* Descanso */}
                  <div className="space-y-4">
                      <h3 className="font-bold text-white text-lg">Descanso (hora de comida)</h3>
                      <div className="grid grid-cols-2 gap-4">
                          <HourSelect
                            id="config-descanso-inicio"
                            label="Inicio del descanso"
                            value={settings.breakStartTime || ''}
                            allowEmpty
                            onChange={v => setSettings({...settings, breakStartTime: v || null})}
                          />
                          <HourSelect
                            id="config-descanso-fin"
                            label="Fin del descanso"
                            value={settings.breakEndTime || ''}
                            allowEmpty
                            onChange={v => setSettings({...settings, breakEndTime: v || null})}
                          />
                      </div>
                  </div>
              </div>

              {/* Días de descanso */}
              <div className="mt-8">
                  <h3 className="font-bold text-white text-lg mb-4">Días de descanso</h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {weekDays.map(day => (
                          <div
                            key={day.id}
                            onClick={() => toggleDayOff(day.id)}
                            className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center gap-3 ${
                                settings.offDays.includes(day.id)
                                ? 'bg-red-500/10 border-red-500 text-red-400'
                                : 'bg-slate-950 border-slate-700 text-slate-400 hover:bg-slate-800'
                            }`}
                          >
                              <div className={`w-5 h-5 rounded flex items-center justify-center border ${
                                  settings.offDays.includes(day.id) ? 'bg-red-500 border-red-500' : 'border-slate-600'
                              }`}>
                                  {settings.offDays.includes(day.id) && <CheckIcon />}
                              </div>
                              <span>{day.label}</span>
                          </div>
                      ))}
                  </div>
              </div>
              </>}

              {hasAgenda && (<>
              {/* Límite de citas por celular */}
              <div className="mt-8">
                  <h3 className="font-bold text-white text-lg mb-2">{tours ? 'Reservas por cliente' : 'Citas por cliente'}</h3>
                  <p className="text-slate-400 text-sm mb-4">
                      {tours
                        ? 'Cuántas reservas próximas puede tener un mismo celular (cada reserva puede llevar varias personas).'
                        : 'Cuántas citas próximas puede tener un mismo celular. Evita que una persona aparte todos los horarios.'}
                  </p>
                  <label htmlFor="max-citas-por-celular" className="block text-slate-400 text-sm mb-2">{tours ? 'Máximo de reservas próximas por celular' : 'Máximo de citas próximas por celular'}</label>
                  <select
                    id="max-citas-por-celular"
                    value={settings.maxBookingsPerPhone}
                    onChange={(e) => setSettings({...settings, maxBookingsPerPhone: Number(e.target.value)})}
                    className="w-full md:w-48 p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500"
                  >
                      {Array.from({length: 20}, (_, i) => i + 1).map(n => (
                          <option key={n} value={n}>{n}</option>
                      ))}
                  </select>
              </div>

              {/* Lugares por horario (los tours no: el cupo va en cada salida) */}
              {!tours && <div className="mt-8">
                  <h3 className="font-bold text-white text-lg mb-2">Lugares por horario</h3>
                  <p className="text-slate-400 text-sm mb-4">
                      Cuántas personas pueden reservar al mismo tiempo. Déjalo en 1 si atiendes una persona a la vez; ponlo en 6 si tu clase tiene 6 lugares.
                      {locations.length > 0 && ' Cada sucursal puede tener su propio número.'}
                  </p>
                  <label htmlFor="cupo-por-horario" className="block text-slate-400 text-sm mb-2">Lugares por horario</label>
                  <select
                    id="cupo-por-horario"
                    value={settings.capacity}
                    onChange={(e) => setSettings({...settings, capacity: Number(e.target.value)})}
                    className="w-full md:w-48 p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500"
                  >
                      {Array.from({length: 50}, (_, i) => i + 1).map(n => (
                          <option key={n} value={n}>{n}</option>
                      ))}
                  </select>
              </div>}

              {/* Deslinde de responsabilidad */}
              <div className="mt-8">
                  <h3 className="font-bold text-white text-lg mb-2">{tours ? 'Condiciones del recorrido' : 'Deslinde de responsabilidad'}</h3>
                  <p className="text-slate-400 text-sm mb-4">
                      Si lo activas, tus clientes tienen que aceptarlo antes de reservar. Queda registrada la fecha en que lo aceptaron.
                  </p>
                  <label className="flex items-center gap-3 cursor-pointer text-slate-200 mb-4">
                      <input
                        type="checkbox"
                        checked={settings.waiverEnabled}
                        onChange={(e) => setSettings({...settings, waiverEnabled: e.target.checked})}
                        className="h-5 w-5 accent-amber-500"
                      />
                      {tours ? 'Pedir que acepten las condiciones al reservar' : 'Pedir que acepten el deslinde al reservar'}
                  </label>
                  {settings.waiverEnabled && (
                      <div className="space-y-3">
                          <label htmlFor="texto-deslinde" className="block text-slate-400 text-sm">{tours ? 'Texto de las condiciones' : 'Texto del deslinde'}</label>
                          <textarea
                            id="texto-deslinde"
                            rows={7}
                            maxLength={4000}
                            value={settings.waiverText}
                            placeholder={DEFAULT_WAIVER_TEXT}
                            onChange={(e) => setSettings({...settings, waiverText: e.target.value})}
                            className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500 text-sm leading-relaxed"
                          />
                          <p className="text-xs text-slate-500">
                              Si lo dejas en blanco, se muestra un texto general. Conviene que lo revise la persona que lleva tu negocio o un abogado.
                          </p>
                          {!settings.waiverText && (
                              <button
                                type="button"
                                onClick={() => setSettings({...settings, waiverText: DEFAULT_WAIVER_TEXT})}
                                className="text-sm text-amber-500 hover:underline"
                              >
                                  Usar el texto general como punto de partida
                              </button>
                          )}
                      </div>
                  )}
              </div>

              </>)}

              {/* Reseñas en Google (todos los planes) */}
              <div className="mt-8 pt-6 border-t border-slate-800">
                  <h3 className="font-bold text-white text-lg mb-2 flex items-center gap-2">
                      <Star size={20} className="text-amber-500" aria-hidden="true" /> Reseñas en Google
                  </h3>
                  <p className="text-slate-400 text-sm mb-4">
                      Pega el enlace para que tus clientes te califiquen. En tu Perfil de Negocio de Google toca
                      {' '}<strong className="text-slate-200">“Pedir reseñas”</strong> (o “Obtener más reseñas”), copia el enlace y pégalo aquí.
                      {hasAgenda && ' Después, en Resumen y en cada cita que ya terminó, tendrás el botón “Pedir reseña”.'}
                  </p>
                  <label htmlFor="enlace-resenas" className="block text-slate-400 text-sm mb-2">Enlace de reseñas</label>
                  <input
                    id="enlace-resenas"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    maxLength={500}
                    value={settings.googleReviewUrl}
                    placeholder="https://g.page/r/.../review"
                    onChange={(e) => setSettings({...settings, googleReviewUrl: e.target.value})}
                    className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500 text-sm"
                  />
                  {settings.googleReviewUrl.trim() !== '' && !isValidReviewUrl(settings.googleReviewUrl) && (
                      <p className="text-xs text-red-400 mt-2">El enlace debe empezar con https:// y no llevar espacios.</p>
                  )}
                  {isValidReviewUrl(settings.googleReviewUrl) && (
                      <div className="mt-3 flex flex-wrap gap-3">
                          <a
                            href={settings.googleReviewUrl.trim()}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700"
                          >
                              <ExternalLink size={14} aria-hidden="true" /> Probar enlace
                          </a>
                          <a
                            href={buildShareWhatsAppLink(buildGenericReviewMessage({ businessName: business.name, reviewUrl: settings.googleReviewUrl.trim(), tours }))}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-xs font-bold text-paper hover:bg-green-700"
                          >
                              <Share2 size={14} aria-hidden="true" /> Mandarlo por WhatsApp
                          </a>
                      </div>
                  )}
                  <p className="text-xs text-slate-500 mt-3">
                      Pídela a todos tus clientes por igual y sin regalos ni descuentos a cambio: Google puede quitar las reseñas que no siguen sus reglas.
                  </p>
              </div>

              {/* Botón de guardar */}
              <div className="mt-8 pt-6 border-t border-slate-800 flex justify-end">
                  <button
                    onClick={handleSaveSettings}
                    disabled={savingSettings}
                    className="flex items-center gap-2 bg-green-600 text-paper px-6 py-3 rounded-xl font-bold shadow-lg shadow-green-900/20 hover:bg-green-700 transition-all disabled:opacity-50"
                  >
                      {savingSettings ? <div className="w-5 h-5 border-2 border-paper/30 border-t-paper rounded-full animate-spin"></div> : <Save size={20} />}
                      Guardar cambios
                  </button>
              </div>
          </div>
          )}
          {hasAgenda && canManage && isSupabaseEnabled() && (
            <AdminLoyaltySettings
              businessId={business.id}
              onSaved={() => reloadLoyalty()}
              onSuccess={message => setNotification({ type: 'success', message })}
              onError={(error, message) => handleActionError(error, message)}
            />
          )}
          {hasAgenda && canManage && isSupabaseEnabled() && (
            <AdminTelegram
              businessId={business.id}
              onSuccess={message => setNotification({ type: 'success', message })}
              onError={(error, message) => handleActionError(error, message)}
            />
          )}
          {canAccess && role && isSupabaseEnabled() && (
            <AdminAccess
              businessId={business.id}
              businessName={business.name}
              panelUrl={`${businessUrl}/admin`}
              myRole={role}
              classBusiness={classBusiness}
              teamCards={professionals.map(p => ({ id: p.id, name: p.name, title: p.title }))}
              classTimes={classTimes}
              onChanged={() => loadData(true)}
              onSuccess={message => setNotification({ type: 'success', message })}
              onError={(error, message) => handleActionError(error, message)}
            />
          )}
          {isSupabaseEnabled() && <AdminAccount />}
        </>
      )}
    </div>
  );
};

const CheckIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="text-paper"><polyline points="20 6 9 17 4 12"></polyline></svg>
);

export default AdminDashboard;
