// Pruebas del aviso cuando la cita termina después del cierre o cruza el descanso.
// Spec: .kiro/specs/35-aviso-duracion/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endNotice, freeSpots, toMinutes, type Schedule } from '../services/slots';

const horario = (cambios: Partial<Schedule> = {}): Schedule => ({
  workStartTime: '10:00',
  workEndTime: '19:00',
  breakStartTime: null,
  breakEndTime: null,
  offDays: [0],
  slotInterval: 30,
  capacity: 1,
  ...cambios,
});

const conDescanso = horario({ breakStartTime: '14:00', breakEndTime: '15:00' });

// ---------- Tarea 1: cálculo ----------

test('R2.4 — una cita que termina a tiempo no tiene aviso', () => {
  assert.equal(endNotice('10:00', 60, horario()), null);
  assert.equal(endNotice('16:00', 120, conDescanso), null);
});

test('R1.1 — terminar justo a la hora de cierre no cuenta como tarde', () => {
  assert.equal(endNotice('17:00', 120, horario()), null);
  assert.equal(endNotice('18:30', 30, horario()), null);
});

test('R1.1 — una cita que termina después del cierre trae la hora de fin y la de cierre', () => {
  assert.deepEqual(endNotice('18:30', 120, horario()), {
    end: '20:30',
    nextDay: false,
    closeTime: '19:00',
    proName: null,
    breakRange: null,
  });
});

test('R1.3 — terminar justo al empezar el descanso no cuenta como cruzarlo', () => {
  assert.equal(endNotice('13:00', 60, conDescanso), null);
  assert.equal(endNotice('12:30', 90, conDescanso), null);
});

test('R1.3 — una cita que se cruza con el descanso trae el descanso', () => {
  assert.deepEqual(endNotice('13:30', 60, conDescanso), {
    end: '14:30',
    nextDay: false,
    closeTime: null,
    proName: null,
    breakRange: { start: '14:00', end: '15:00' },
  });
});

test('R1.3 — una cita que cruza el descanso y además termina tarde trae las dos cosas', () => {
  const aviso = endNotice('13:00', 420, conDescanso);
  assert.ok(aviso);
  assert.equal(aviso.end, '20:00');
  assert.equal(aviso.closeTime, '19:00');
  assert.deepEqual(aviso.breakRange, { start: '14:00', end: '15:00' });
});

test('R1.3 — una cita que empieza después del descanso no lo cruza', () => {
  assert.equal(endNotice('15:00', 120, conDescanso), null);
});

test('R1.5 — si la hora de fin pasa de medianoche se escribe con la hora del reloj y nextDay', () => {
  const aviso = endNotice('22:00', 180, horario({ workEndTime: '23:00' }));
  assert.ok(aviso);
  assert.equal(aviso.end, '01:00');
  assert.equal(aviso.nextDay, true);
  assert.equal(aviso.closeTime, '23:00');
  // Terminar exactamente a medianoche también es el día siguiente a las 0:00
  const medianoche = endNotice('22:00', 120, horario({ workEndTime: '23:00' }));
  assert.equal(medianoche?.end, '00:00');
  assert.equal(medianoche?.nextDay, true);
});

test('R1.2 — con profesional se usa su horario y su nombre', () => {
  // Marco sale a las 20:00 aunque el negocio cierre a las 19:00 en este ejemplo
  const marco = horario({ workEndTime: '20:00' });
  assert.equal(endNotice('18:30', 90, marco, 'Marco'), null);
  const aviso = endNotice('19:00', 120, marco, 'Marco');
  assert.ok(aviso);
  assert.equal(aviso.closeTime, '20:00');
  assert.equal(aviso.proName, 'Marco');
});

test('R2.4 — una duración de cero o negativa nunca da aviso', () => {
  assert.equal(endNotice('18:59', 0, horario()), null);
  assert.equal(endNotice('18:59', -30, horario()), null);
});

test('R3.1 — lo que ya funciona: una cita de 3 h a las 9:00 bloquea 10:00 y 11:00 y libera las 12:00', () => {
  const citas = [{ timeSlot: '09:00', totalDuration: 180 }];
  assert.equal(freeSpots(toMinutes('10:00'), 30, 1, citas, 30), 0);
  assert.equal(freeSpots(toMinutes('11:00'), 30, 1, citas, 30), 0);
  assert.equal(freeSpots(toMinutes('11:30'), 30, 1, citas, 30), 0);
  assert.equal(freeSpots(toMinutes('12:00'), 30, 1, citas, 30), 1);
  // Una cita de 2 h a las 8:00 también choca (terminaría a las 10:00)
  assert.equal(freeSpots(toMinutes('08:00'), 120, 1, citas, 30), 0);
});

// ---------- Tarea 2: textos ----------

import { endNoticeLabel, endNoticeText, endNoticeWhatsAppLine } from '../services/avisoDuracion';
import { buildConfirmMessage, buildRescheduleMessage } from '../services/ticket';
import { setBookingNoun } from '../services/words';
import type { EndNotice, MyBooking } from '../types';

const aviso = (cambios: Partial<EndNotice> = {}): EndNotice => ({
  end: '20:30',
  nextDay: false,
  closeTime: '19:00',
  proName: null,
  breakRange: null,
  ...cambios,
});
const DESCANSO = { start: '14:00', end: '15:00' };
const SEGUNDA =
  'Si se puede o no depende del negocio: escríbele por WhatsApp con el botón «Confirmar por WhatsApp» de tu ticket para acordarlo (pueden aceptarla, proponerte otra hora o cobrar un extra).';

test('R1.2 — termina tarde, sin profesional', () => {
  setBookingNoun('cita');
  assert.equal(endNoticeText(aviso()), `Tu cita terminaría a las 8:30 p.m., después de la hora de cierre (7:00 p.m.). ${SEGUNDA}`);
});

test('R1.2 — termina tarde, con profesional: nombra su hora de salida', () => {
  setBookingNoun('cita');
  assert.equal(
    endNoticeText(aviso({ closeTime: '20:00', proName: 'Marco' })),
    `Tu cita terminaría a las 8:30 p.m., después de la hora de salida de Marco (8:00 p.m.). ${SEGUNDA}`
  );
});

test('R1.3 — cruza el descanso', () => {
  setBookingNoun('cita');
  assert.equal(
    endNoticeText(aviso({ end: '14:30', closeTime: null, breakRange: DESCANSO })),
    `Tu cita terminaría a las 2:30 p.m. y se cruza con el descanso (2:00 p.m. a 3:00 p.m.). ${SEGUNDA}`
  );
});

test('R1.3 — cruza el descanso y termina tarde, sin y con profesional', () => {
  setBookingNoun('cita');
  assert.equal(
    endNoticeText(aviso({ breakRange: DESCANSO })),
    `Tu cita terminaría a las 8:30 p.m., se cruza con el descanso (2:00 p.m. a 3:00 p.m.) y pasa de la hora de cierre (7:00 p.m.). ${SEGUNDA}`
  );
  assert.equal(
    endNoticeText(aviso({ closeTime: '20:00', proName: 'Marco', breakRange: DESCANSO })),
    `Tu cita terminaría a las 8:30 p.m., se cruza con el descanso (2:00 p.m. a 3:00 p.m.) y pasa de la hora de salida de Marco (8:00 p.m.). ${SEGUNDA}`
  );
});

test('R1.8 — "a la" con la 1 y "a las" con las demás', () => {
  setBookingNoun('cita');
  assert.match(endNoticeText(aviso({ end: '13:30', closeTime: null, breakRange: { start: '13:00', end: '14:00' } })), /^Tu cita terminaría a la 1:30 p\.m\. y/);
  assert.match(endNoticeText(aviso({ end: '12:30', closeTime: null, breakRange: { start: '12:00', end: '13:00' } })), /^Tu cita terminaría a las 12:30 p\.m\. y/);
  assert.match(endNoticeText(aviso()), /^Tu cita terminaría a las 8:30 p\.m\.,/);
});

test('R1.5 — después de medianoche: "del día siguiente" en el aviso, pero no en el botón', () => {
  setBookingNoun('cita');
  const tarde = aviso({ end: '01:00', nextDay: true, closeTime: '23:00' });
  assert.match(endNoticeText(tarde), /^Tu cita terminaría a la 1:00 a\.m\. del día siguiente, después de la hora de cierre \(11:00 p\.m\.\)\./);
  assert.equal(endNoticeLabel(tarde), 'termina 1:00 a.m.');
});

test('R1.1 — texto del botón', () => {
  assert.equal(endNoticeLabel(aviso()), 'termina 8:30 p.m.');
  assert.equal(endNoticeLabel(aviso({ end: '14:30', closeTime: null, breakRange: DESCANSO })), 'termina 2:30 p.m.');
});

test('R1.8 — un negocio de clases dice "clase"', () => {
  setBookingNoun('clase');
  try {
    assert.match(endNoticeText(aviso()), /^Tu clase terminaría a las 8:30 p\.m\./);
  } finally {
    setBookingNoun('cita');
  }
});

test('R2.2 — al reagendar, el aviso nombra el botón «Avisar por WhatsApp»', () => {
  setBookingNoun('cita');
  assert.ok(endNoticeText(aviso(), { rescheduling: true }).endsWith(
    'Si se puede o no depende del negocio: escríbele por WhatsApp con el botón «Avisar por WhatsApp» de tu ticket para acordarlo (pueden aceptarla, proponerte otra hora o cobrar un extra).'
  ));
});

test('R2.3 — línea de WhatsApp según el motivo', () => {
  assert.equal(endNoticeWhatsAppLine(aviso()), '• Termina: 8:30 p.m. (después del cierre). ¿Se puede?');
  assert.equal(endNoticeWhatsAppLine(aviso({ closeTime: '20:00', proName: 'Marco' })), '• Termina: 8:30 p.m. (después de la salida de Marco). ¿Se puede?');
  assert.equal(endNoticeWhatsAppLine(aviso({ end: '14:30', closeTime: null, breakRange: DESCANSO })), '• Termina: 2:30 p.m. (se cruza con el descanso). ¿Se puede?');
  assert.equal(endNoticeWhatsAppLine(aviso({ breakRange: DESCANSO })), '• Termina: 8:30 p.m. (se cruza con el descanso y pasa del cierre). ¿Se puede?');
  assert.equal(
    endNoticeWhatsAppLine(aviso({ closeTime: '20:00', proName: 'Marco', breakRange: DESCANSO })),
    '• Termina: 8:30 p.m. (se cruza con el descanso y pasa de la salida de Marco). ¿Se puede?'
  );
  assert.equal(endNoticeWhatsAppLine(aviso({ end: '01:00', nextDay: true, closeTime: '23:00' })), '• Termina: 1:00 a.m. del día siguiente (después del cierre). ¿Se puede?');
});

const cita: MyBooking = {
  id: 'x',
  date: '2027-01-12T12:00:00',
  timeSlot: '18:30',
  services: [{ id: 's1', title: 'Circuito de spa', price: 650, durationMinutes: 120 } as MyBooking['services'][number]],
  totalPrice: 650,
  totalDuration: 120,
  folio: 'TEST',
};

test('R2.3, R3.2 — el mensaje de confirmar lleva la línea antes de "Quedo atento"', () => {
  setBookingNoun('cita');
  const sin = buildConfirmMessage(cita, 'Sereno Spa', 'Ana');
  const con = buildConfirmMessage(cita, 'Sereno Spa', 'Ana', aviso());
  assert.equal(con, sin.replace('Quedo atento', '• Termina: 8:30 p.m. (después del cierre). ¿Se puede?\nQuedo atento'));
});

test('R2.3 — el mensaje de reagendar lleva la línea antes de "Quedo atento"', () => {
  setBookingNoun('cita');
  const antes = { date: '2027-01-11T12:00:00', timeSlot: '12:00' };
  const sin = buildRescheduleMessage(cita, 'Sereno Spa', antes, 'Ana');
  const con = buildRescheduleMessage(cita, 'Sereno Spa', antes, 'Ana', aviso());
  assert.equal(con, sin.replace('Quedo atento', '• Termina: 8:30 p.m. (después del cierre). ¿Se puede?\nQuedo atento'));
});

test('R2.4 — sin aviso, los mensajes quedan idénticos a hoy', () => {
  setBookingNoun('cita');
  assert.equal(buildConfirmMessage(cita, 'Sereno Spa', 'Ana', null), buildConfirmMessage(cita, 'Sereno Spa', 'Ana'));
  assert.doesNotMatch(buildConfirmMessage(cita, 'Sereno Spa', 'Ana'), /Termina/);
  assert.equal(
    buildConfirmMessage(cita, 'Sereno Spa', 'Ana'),
    'Hola, soy Ana. Acabo de reservar una cita en Sereno Spa:\n' +
      '• Folio: TEST\n' +
      '• Fecha: Martes, 12 de enero de 2027\n' +
      '• Hora: 6:30 p.m.\n' +
      '• Servicios: Circuito de spa\n' +
      '• Total: $650\n' +
      'Quedo atento a su confirmación. ¡Gracias!'
  );
});

// ---------- Tarea 3: "Cualquiera disponible" ----------

import { mergeSlots } from '../services/slots';

type Hora = { time: string; pro: string; notice: EndNotice | null };
const hora = (time: string, pro: string, tarde = false): Hora => ({ time, pro, notice: tarde ? aviso() : null });

test('R1.7 — si el primero tendría aviso y otro no, la hora se asigna al que sí alcanza', () => {
  const dani = [hora('16:00', 'Dani'), hora('17:00', 'Dani', true)];
  const luis = [hora('16:00', 'Luis'), hora('17:00', 'Luis')];
  const juntas = mergeSlots([dani, luis]);
  assert.deepEqual(juntas.map(s => `${s.time} ${s.pro}`), ['16:00 Dani', '17:00 Luis']);
  assert.equal(juntas[1].notice, null);
});

test('R1.7 — entre varios que alcanzan, gana el primero en el orden de hoy', () => {
  const juntas = mergeSlots([[hora('17:00', 'Dani', true)], [hora('17:00', 'Luis')], [hora('17:00', 'Marco')]]);
  assert.deepEqual(juntas.map(s => s.pro), ['Luis']);
});

test('R1.7 — si con ninguno termina a tiempo, queda el primero libre (como hoy) con su aviso', () => {
  const juntas = mergeSlots([[hora('19:00', 'Dani', true)], [hora('19:00', 'Luis', true)]]);
  assert.deepEqual(juntas.map(s => s.pro), ['Dani']);
  assert.ok(juntas[0].notice);
});

test('R1.7, R3.1 — las horas que salen son las mismas, sin repetir y en orden (días de descanso = null)', () => {
  const dani = [hora('12:00', 'Dani'), hora('10:00', 'Dani', true)];
  const luis = [hora('11:00', 'Luis'), hora('10:00', 'Luis'), hora('09:30', 'Luis')];
  const juntas = mergeSlots([dani, null, luis]);
  assert.deepEqual(juntas.map(s => s.time), ['09:30', '10:00', '11:00', '12:00']);
  assert.deepEqual(mergeSlots([null, null]), []);
  // Sin profesionales (un solo candidato) todo queda igual
  assert.deepEqual(mergeSlots([[hora('10:00', 'x', true)]]).map(s => s.time), ['10:00']);
});

// Las pruebas de pantalla leen el código (no hay pruebas de React en este repo)
import fs from 'node:fs';
import path from 'node:path';
const leerPagina = (archivo: string): string => fs.readFileSync(path.resolve('pages', 'user', archivo), 'utf8');

test('R1.7 — la página junta los horarios con mergeSlots y cada hora trae su aviso', () => {
  const pagina = leerPagina('BookingPage.tsx');
  const efecto = pagina.slice(pagina.indexOf('const slotsFor = '), pagina.indexOf('setAvailableSlots(free)'));
  assert.match(efecto, /mergeSlots\(perCandidate\)/, 'no junta con mergeSlots');
  assert.doesNotMatch(efecto, /new Map</, 'sigue juntando a mano');
  assert.match(efecto, /notice: endNotice\(time, noticeMinutes, sch,/, 'cada hora no calcula su aviso con el horario de su profesional');
});

// ---------- Tarea 4: página de reservas, resumen y reagendar ----------

const pagina = () => leerPagina('BookingPage.tsx');
const botonesDeHora = (codigo: string) =>
  codigo.slice(codigo.indexOf('{availableSlots.map(('), codigo.indexOf('{needsWaiverNow && waiverBlock}'));

test('R1.1 — el botón de una hora con aviso dice "termina …"; las demás quedan igual', () => {
  const botones = botonesDeHora(pagina());
  assert.match(botones, /availableSlots\.map\(\(\{ time, free, pro, notice \}\)/, 'los botones no leen el aviso de cada hora');
  assert.match(botones, /\{notice && \(\s*<span[^>]*>\{endNoticeLabel\(notice\)\}<\/span>/, 'el botón no muestra endNoticeLabel solo cuando hay aviso');
});

test('R1.2, R1.3, R1.4 — el aviso sale debajo de las horas y no cambia ningún botón deshabilitado', () => {
  const codigo = pagina();
  const paso = botonesDeHora(codigo);
  assert.match(paso, /\{selectedNotice && \(\s*<div[^>]*>\s*<EndNoticeBox text=\{endNoticeText\(selectedNotice, \{ rescheduling: Boolean\(reschedule\) \}\)\} \/>/, 'no hay aviso bajo las horas');
  assert.match(codigo, /const selectedNotice = availableSlots\.find\(slot => slot\.time === selectedTime\)\?\.notice \?\? null;/);
  // Los botones de continuar, confirmar y reagendar no dependen del aviso
  for (const disabled of codigo.match(/disabled=\{[^}]*\}/g) ?? []) {
    assert.doesNotMatch(disabled, /notice/i, `un botón se deshabilita por el aviso: ${disabled}`);
  }
});

test('R2.1 — el resumen muestra el aviso debajo de "Fecha y hora"', () => {
  const codigo = pagina();
  const resumen = codigo.slice(codigo.indexOf("{w('Resumen de tu cita')}"), codigo.indexOf('Total a pagar en el local'));
  const fecha = resumen.indexOf('label="Fecha y hora"');
  const caja = resumen.indexOf('<EndNoticeBox text={endNoticeText(selectedNotice)} />');
  assert.ok(fecha > -1 && caja > fecha, 'el aviso no está en el resumen después de "Fecha y hora"');
  assert.match(resumen, /\{selectedNotice && <EndNoticeBox/);
});

test('R1.6 — en una clase fija las horas no traen aviso', () => {
  const codigo = pagina();
  const fija = codigo.slice(codigo.indexOf('if (fixedClass) {'), codigo.indexOf('setAvailableSlots(fixedFree)'));
  assert.match(fija, /notice: null/);
  assert.doesNotMatch(fija, /endNotice\(/);
});

test('R2.2 — al reagendar se usa la duración actual de cada servicio', () => {
  assert.match(
    pagina(),
    /const noticeMinutes = selectedServices\.reduce\(\(sum, s\) => sum \+ \(services\.find\(x => x\.id === s\.id\)\?\.durationMinutes \?\? s\.durationMinutes\), 0\);/
  );
});

test('R2.3 — el aviso viaja al ticket al reservar y al reagendar', () => {
  const codigo = pagina();
  const estados = codigo.match(/const ticketState: TicketState = \{[\s\S]*?\};/g) ?? [];
  assert.equal(estados.length, 2, 'se esperaban los dos estados del ticket (reservar y reagendar)');
  for (const estado of estados) {
    assert.match(estado, /\.\.\.\(selectedNotice \? \{ endNotice: selectedNotice \} : \{\}\)/, 'un estado del ticket no lleva el aviso');
  }
});

// ---------- Tarea 5: ticket ----------

test('R2.3, R2.4 — el ticket muestra el aviso solo cuando viene, justo antes del botón de WhatsApp', () => {
  const codigo = leerPagina('SuccessPage.tsx');
  assert.match(codigo, /const \{ ticket, phone, customerName, rescheduled, previous, endNotice \} = state;/);
  const caja = codigo.indexOf('{endNotice && <EndNoticeBox text={endNoticeText(endNotice, { rescheduling: Boolean(rescheduled),');
  const whatsapp = codigo.indexOf('{/* Confirmar (o avisar del cambio) por WhatsApp */}');
  assert.ok(caja > -1, 'el ticket no muestra el aviso cuando viene');
  assert.ok(caja < whatsapp, 'el aviso no está antes del botón de WhatsApp');
  // En la vista de cita cancelada no aparece
  const cancelada = codigo.slice(codigo.indexOf('if (cancelled) {'), codigo.indexOf('  return (', codigo.indexOf('if (cancelled) {') + 40));
  assert.doesNotMatch(cancelada, /EndNoticeBox/);
});

test('R2.3 — el ticket pasa el aviso a los dos mensajes de WhatsApp', () => {
  const codigo = leerPagina('SuccessPage.tsx');
  assert.match(codigo, /buildRescheduleMessage\(ticket, business\.name, previous, customerName, endNotice\)/);
  assert.match(codigo, /buildConfirmMessage\(ticket, business\.name, customerName, endNotice\)/);
});

// ---------- Tarea 6: seguridad ----------

test('R3.3 — el aviso se pinta como texto de React, sin HTML armado a mano', () => {
  const caja = fs.readFileSync(path.resolve('components', 'EndNoticeBox.tsx'), 'utf8');
  for (const [nombre, codigo] of [['EndNoticeBox.tsx', caja], ['BookingPage.tsx', pagina()], ['SuccessPage.tsx', leerPagina('SuccessPage.tsx')]]) {
    assert.doesNotMatch(codigo, /dangerouslySetInnerHTML/, `${nombre} usa dangerouslySetInnerHTML`);
  }
  assert.match(caja, /<p className="text-slate-200">\{text\}<\/p>/, 'la caja no pinta el texto como texto');
});

test('R3.1 — el aviso no entra en el armado de horas ni en los lugares libres', () => {
  const slots = fs.readFileSync(path.resolve('services', 'slots.ts'), 'utf8');
  const armado = slots.slice(slots.indexOf('export const generateTimeSlots'), slots.indexOf('const toClock'));
  const lugares = slots.slice(slots.indexOf('export const freeSpots ='));
  assert.ok(armado.length > 0 && lugares.length > 0);
  assert.doesNotMatch(armado, /notice/i, 'generateTimeSlots usa el aviso');
  assert.doesNotMatch(lugares, /notice/i, 'freeSpots o freeSpotsForServices usan el aviso');
  // En la página, el aviso no filtra horas: solo se agrega como dato de cada una
  const efecto = pagina().slice(pagina().indexOf('const slotsFor = '), pagina().indexOf('setAvailableSlots(free)'));
  assert.doesNotMatch(efecto, /\.filter\([^)]*notice/, 'la página quita horas por el aviso');
});

test('R3.2 — la línea de WhatsApp no lleva nombre ni celular de la clienta y va por buildWhatsAppLink', () => {
  const linea = endNoticeWhatsAppLine(aviso({ proName: 'Marco', closeTime: '20:00' }));
  assert.doesNotMatch(linea, /\d{10}|Ana/);
  const ticket = leerPagina('SuccessPage.tsx');
  assert.match(ticket, /href=\{buildWhatsAppLink\(\s*business,\s*rescheduled\s*\?\s*buildRescheduleMessage\(/);
});

// ---------- Revisión en frío del PR #80 ----------

test('R1.2 — el aviso se lee en todos los temas: texto de cuerpo slate y nada del acento por debajo de 500', () => {
  const caja = fs.readFileSync(path.resolve('components', 'EndNoticeBox.tsx'), 'utf8');
  assert.doesNotMatch(caja, /text-amber-(50|100|200|300|400)\b/, 'usa un paso claro del acento como color de texto');
  assert.match(caja, /<p className="text-slate-200">\{text\}<\/p>/, 'el texto no usa el color de texto de los temas');
  assert.match(caja, /role="status"/, 'el lector de pantalla no anuncia el aviso');
});

test('R1.1 — en el botón elegido la línea "termina" hereda el color del botón', () => {
  const botones = botonesDeHora(pagina());
  const linea = botones.slice(botones.indexOf('{notice && ('), botones.indexOf('{endNoticeLabel(notice)}'));
  assert.match(linea, /selectedTime === time \? 'opacity-80' : 'text-amber-400'/);
});

test('R1.4 — reservar y reagendar no se detienen por el aviso', () => {
  const codigo = pagina();
  for (const nombre of ['const handleBooking', 'const handleReschedule']) {
    const inicio = codigo.indexOf(nombre);
    assert.ok(inicio > -1, `no encontré ${nombre}`);
    // Hasta la siguiente declaración del componente (las funciones no cierran todas con la misma sangría)
    const resto = codigo.slice(inicio + nombre.length);
    const fin = resto.search(/\n  (const|if|return|useEffect)\b/);
    const cuerpo = resto.slice(0, fin);
    const usos = cuerpo.match(/selectedNotice/g) ?? [];
    const enElTicket = cuerpo.match(/\.\.\.\(selectedNotice \? \{ endNotice: selectedNotice \} : \{\}\)/g) ?? [];
    assert.equal(usos.length, enElTicket.length * 2, `${nombre} usa el aviso para algo más que mandarlo al ticket`);
    assert.equal(enElTicket.length, 1, `${nombre} no manda el aviso al ticket`);
  }
});

test('R1.8 — en el ticket el aviso nombra el botón como se ve (también en inglés)', () => {
  setBookingNoun('cita');
  assert.ok(endNoticeText(aviso(), { confirmLabel: 'Confirm on WhatsApp' }).includes('con el botón «Confirm on WhatsApp» de tu ticket'));
  const ticket = leerPagina('SuccessPage.tsx');
  assert.match(ticket, /endNoticeText\(endNotice, \{ rescheduling: Boolean\(rescheduled\), confirmLabel: tr\('Confirmar por WhatsApp', 'Confirm on WhatsApp'\) \}\)/);
});
