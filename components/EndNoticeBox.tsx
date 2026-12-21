import React from 'react';
import { AlertTriangle } from 'lucide-react';

// Aviso de que la cita termina después del cierre o cruza el descanso. Recibe el texto ya armado
// (services/avisoDuracion.ts) y lo pinta como texto normal. No bloquea nada. Spec: .kiro/specs/35-aviso-duracion/
const EndNoticeBox: React.FC<{ text: string }> = ({ text }) => (
  <div role="note" className="flex items-start gap-3 p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-100 text-sm text-left">
    <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
    <p>{text}</p>
  </div>
);

export default EndNoticeBox;
