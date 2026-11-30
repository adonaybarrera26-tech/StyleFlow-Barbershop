import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { Service } from '../../types';
import { photoToDataUrl } from '../../services/photo';
import { assetUrl } from '../../services/themes';

// Datos extra de un tour en el formulario de Panel › Tours: boleto de niño, lugares que se visitan,
// foto de portada y, si el negocio tiene inglés, nombre y descripción en inglés.

interface Props {
  value: Partial<Service>;
  onChange: (next: Partial<Service>) => void;
  english: boolean;
}

const input = 'w-full p-3 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-amber-500 outline-none';

const AdminTourFields: React.FC<Props> = ({ value, onChange, english }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const hasChild = value.childPrice != null;

  const pickPhoto = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setPhotoError('');
    try {
      onChange({ ...value, photoUrl: await photoToDataUrl(file, 640, 480) });
    } catch (e) {
      setPhotoError('No se pudo usar esa foto. Prueba con otra (JPG o PNG).');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="md:col-span-2 space-y-4 rounded-xl border border-slate-800 bg-slate-950/40 p-4">
      <p className="text-sm font-semibold text-amber-400">Datos del tour</p>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex items-center gap-3 md:col-span-2">
          <input
            type="checkbox"
            checked={hasChild}
            onChange={e => onChange({ ...value, childPrice: e.target.checked ? value.price ? Math.round(Number(value.price) * 0.75) : 0 : null })}
            className="h-5 w-5 accent-amber-500"
          />
          <span className="text-sm text-slate-200">Tiene boleto de niño (precio distinto)</span>
        </label>
        {hasChild && (
          <>
            <label className="block">
              <span className="mb-2 block text-sm text-slate-400">Precio de niño (MXN)</span>
              <input type="number" min={0} value={value.childPrice ?? ''} onChange={e => onChange({ ...value, childPrice: Math.max(0, Number(e.target.value) || 0) })} className={input} />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm text-slate-400">¿Quiénes pagan boleto de niño?</span>
              <input type="text" maxLength={60} placeholder="7 a 15 años" value={value.childLabel || ''} onChange={e => onChange({ ...value, childLabel: e.target.value })} className={input} />
            </label>
          </>
        )}

        <label className="block md:col-span-2">
          <span className="mb-2 block text-sm text-slate-400">Lugares que se visitan (uno por renglón, en orden)</span>
          <textarea
            rows={5}
            placeholder={'Casa de los Azulejos\nPalacio Postal\nTemplo Mayor'}
            value={(value.stops || []).join('\n')}
            onChange={e => onChange({ ...value, stops: e.target.value.split('\n').map(s => s.trimStart()).slice(0, 20) })}
            className={input}
          />
        </label>

        <div className="md:col-span-2">
          <span className="mb-2 block text-sm text-slate-400">Foto de portada</span>
          <div className="flex items-center gap-4">
            <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-900">
              {value.photoUrl ? <img src={assetUrl(value.photoUrl)} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-xs text-slate-600">Sin foto</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white hover:bg-slate-700 disabled:opacity-60">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} {value.photoUrl ? 'Cambiar foto' : 'Subir foto'}
              </button>
              {value.photoUrl && (
                <button type="button" onClick={() => onChange({ ...value, photoUrl: '' })} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-400 hover:bg-red-500/10">
                  <Trash2 size={16} /> Quitar
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => pickPhoto(e.target.files?.[0])} />
          </div>
          {photoError && <p className="mt-2 text-sm text-red-400">{photoError}</p>}
          <p className="mt-2 text-xs text-slate-500">Se recorta sola en horizontal (4:3). Sin foto se muestra una ilustración de la ciudad.</p>
        </div>

        {english && (
          <>
            <label className="block">
              <span className="mb-2 block text-sm text-slate-400">Nombre en inglés (opcional)</span>
              <input type="text" maxLength={120} placeholder="Night of Legends" value={value.titleEn || ''} onChange={e => onChange({ ...value, titleEn: e.target.value })} className={input} />
            </label>
            <label className="block md:col-span-2">
              <span className="mb-2 block text-sm text-slate-400">Descripción en inglés (opcional)</span>
              <textarea rows={3} maxLength={600} value={value.descriptionEn || ''} onChange={e => onChange({ ...value, descriptionEn: e.target.value })} className={input} />
            </label>
          </>
        )}
      </div>
    </div>
  );
};

export default AdminTourFields;
