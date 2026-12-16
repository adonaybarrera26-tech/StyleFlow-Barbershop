import React, { useEffect, useState } from 'react';
import { Gift, Save } from 'lucide-react';
import { getLoyaltySettings, saveLoyaltySettings } from '../../services/dataService';

const SAVE_ERROR = 'No se pudo guardar la tarjeta de lealtad. Intenta de nuevo.';

// Configuración de la tarjeta de lealtad: meta y premio (R4.1). Solo sale si el negocio la tiene activa:
// la activa Balam Logic desde la base. El panel la muestra solo a Dueño y Gerencia, con agenda.
const AdminLoyaltySettings: React.FC<{
  businessId: string;
  onSaved: () => void;
  onSuccess: (message: string) => void;
  onError: (error: unknown, message: string) => void;
}> = ({ businessId, onSaved, onSuccess, onError }) => {
  const [active, setActive] = useState(false);
  const [goal, setGoal] = useState('10');
  const [reward, setReward] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getLoyaltySettings(businessId)
      .then(program => {
        if (cancelled) return;
        setActive(!!program);
        if (program) {
          setGoal(String(program.goal));
          setReward(program.reward);
        }
      })
      .catch(() => { if (!cancelled) setActive(false); });
    return () => { cancelled = true; };
  }, [businessId]);

  if (!active) return null;

  const goalNumber = Number(goal);
  const cleanReward = reward.trim();
  const valid =
    Number.isInteger(goalNumber) && goalNumber >= 3 && goalNumber <= 50 &&
    cleanReward.length >= 3 && cleanReward.length <= 80;

  const save = async () => {
    if (!valid) {
      // Fuera de rango: el mismo aviso y lo escrito se queda en pantalla (R4.3)
      onError(new Error('invalid'), SAVE_ERROR);
      return;
    }
    setSaving(true);
    try {
      await saveLoyaltySettings(businessId, { goal: goalNumber, reward: cleanReward });
      setReward(cleanReward);
      onSuccess('Tarjeta de lealtad guardada.');
      onSaved();
    } catch (e) {
      // R4.3: el aviso, sin limpiar los campos
      onError(e, SAVE_ERROR);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-slate-900 rounded-xl border border-slate-800 p-6 md:p-8 space-y-4">
      <h3 className="font-bold text-white text-lg flex items-center gap-2">
        <Gift size={20} className="text-amber-500" aria-hidden="true" /> Tarjeta de lealtad
      </h3>
      <p className="text-slate-400 text-sm">
        Cada cita pasada da un sello. Al juntar la meta, el cliente se gana el premio. El cambio de meta cuenta desde hoy: los premios ya entregados no cambian.
      </p>
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <label className="block text-sm text-slate-400">
          Meta (sellos)
          <input
            type="number"
            inputMode="numeric"
            min={3}
            max={50}
            value={goal}
            onChange={e => setGoal(e.target.value)}
            className="mt-2 w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500"
          />
        </label>
        <label className="block text-sm text-slate-400">
          Premio
          <input
            type="text"
            maxLength={80}
            value={reward}
            placeholder="1 clase gratis"
            onChange={e => setReward(e.target.value.replace(/[\r\n\t\u2028\u2029]/g, ' '))}
            className="mt-2 w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-white outline-none focus:border-amber-500"
          />
        </label>
      </div>
      <p className="text-xs text-slate-500">La meta va de 3 a 50 sellos y el premio, de 3 a 80 letras.</p>
      <div className="flex justify-end">
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-2 bg-green-600 text-paper px-5 py-2.5 rounded-xl font-bold hover:bg-green-700 disabled:opacity-50"
        >
          <Save size={18} aria-hidden="true" /> Guardar tarjeta
        </button>
      </div>
    </div>
  );
};

export default AdminLoyaltySettings;
