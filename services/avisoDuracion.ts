// Textos del aviso cuando la cita termina después del cierre (o de la salida del profesional) o se cruza
// con el descanso. Son funciones puras que regresan texto plano: la pantalla los pinta como texto de React.
// Solo en español (la página de reservas solo está en español). Spec: .kiro/specs/35-aviso-duracion/
import { EndNotice } from '../types';
import { formatTime } from './format';
import { w } from './words';

// "a la 1:30 p.m." con la 1, "a las 8:30 p.m." con las demás
const atTime = (slot: string): string => {
  const text = formatTime(slot);
  return `${text.startsWith('1:') ? 'a la' : 'a las'} ${text}`;
};

const closeLabel = (n: EndNotice): string =>
  n.proName
    ? `la hora de salida de ${n.proName} (${formatTime(n.closeTime as string)})`
    : `la hora de cierre (${formatTime(n.closeTime as string)})`;

const breakLabel = (n: EndNotice): string =>
  `el descanso (${formatTime(n.breakRange!.start)} a ${formatTime(n.breakRange!.end)})`;

// Línea chica en el botón de la hora: "termina 8:30 p.m."
export const endNoticeLabel = (n: EndNotice): string => `termina ${formatTime(n.end)}`;

// Aviso completo (debajo de las horas, en el resumen y en el ticket)
// confirmLabel: cómo se ve el botón de confirmar en el ticket (en inglés dice "Confirm on WhatsApp")
export const endNoticeText = (n: EndNotice, options: { rescheduling?: boolean; confirmLabel?: string } = {}): string => {
  const when = `${w('Tu cita')} terminaría ${atTime(n.end)}${n.nextDay ? ' del día siguiente' : ''}`;
  let first: string;
  if (n.closeTime && n.breakRange) {
    first = `${when}, se cruza con ${breakLabel(n)} y pasa de ${closeLabel(n)}.`;
  } else if (n.closeTime) {
    first = `${when}, después de ${closeLabel(n)}.`;
  } else {
    first = `${when} y se cruza con ${breakLabel(n)}.`;
  }
  const button = options.rescheduling ? 'Avisar por WhatsApp' : options.confirmLabel ?? 'Confirmar por WhatsApp';
  const second =
    `Si se puede o no depende del negocio: escríbele por WhatsApp con el botón «${button}» de tu ticket ` +
    'para acordarlo (pueden aceptarla, proponerte otra hora o cobrar un extra).';
  return `${first} ${second}`;
};

// Línea del mensaje de WhatsApp: "• Termina: 8:30 p.m. (después del cierre). ¿Se puede?"
export const endNoticeWhatsAppLine = (n: EndNotice): string => {
  const close = n.proName ? `la salida de ${n.proName}` : 'el cierre';
  let why: string;
  if (n.closeTime && n.breakRange) {
    why = `se cruza con el descanso y pasa ${n.proName ? `de ${close}` : 'del cierre'}`;
  } else if (n.closeTime) {
    why = n.proName ? `después de ${close}` : 'después del cierre';
  } else {
    why = 'se cruza con el descanso';
  }
  return `• Termina: ${formatTime(n.end)}${n.nextDay ? ' del día siguiente' : ''} (${why}). ¿Se puede?`;
};
