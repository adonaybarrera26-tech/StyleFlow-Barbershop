import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Users, UserPlus, Loader2, Trash2, Copy, Check, Share2, RefreshCw } from 'lucide-react';
import { copyText } from '../../components/QrCode';
import { inputClass } from './AdminLocations';
import { buildShareWhatsAppLink } from '../../services/format';
import { ClassTime } from '../../types';
import {
  AdminAccessEntry,
  AdminRole,
  InviteResult,
  MAX_ADMINS,
  ROLE_LABELS,
  accessErrorMessage,
  changeAdminRole,
  inviteAdmin,
  listAdmins,
  removeAdmin,
  roleHints,
  rolesToExplain,
  rolesYouCanGrant
} from '../../services/access';

interface Props {
  businessId: string;
  businessName: string;
  panelUrl: string; // dirección del panel, para mandársela a la persona
  myRole: AdminRole; // nivel de quien tiene la sesión: decide qué niveles puede dar
  classBusiness: boolean; // negocio de clases (estudio): solo ahí se ofrece y se explica el nivel Maestro
  teamCards: { id: string; name: string; title: string }[]; // fichas de Equipo, para ligar a un Maestro con una que ya existe
  classTimes?: ClassTime[]; // clases fijas del negocio: una ficha con clases fijas no se borra (R6.9)
  onChanged?: () => void; // cuando se crea o se borra una ficha de Equipo, para recargar la lista del panel
  onSuccess: (message: string) => void;
  onError: (error: unknown, message: string) => void; // si la sesión venció, regresa al acceso
}

const DATE_SHORT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });

const isSessionError = (e: unknown): boolean => e instanceof Error && e.message === 'session_expired';

// "Accesos": cada nivel decide quién entra al panel por debajo de él (Dueño > Gerencia > Recepción > Maestro).
// Se muestra a Dueño, Gerencia y Recepción; el Maestro no la ve.
const AdminAccess: React.FC<Props> = ({ businessId, businessName, panelUrl, myRole, classBusiness, teamCards, classTimes = [], onChanged, onSuccess, onError }) => {
  const grantable = rolesYouCanGrant(myRole, classBusiness); // niveles que puede dar quien tiene la sesión
  const changeable = grantable.filter(r => r !== 'teacher'); // el Maestro no cambia de nivel: se quita y se vuelve a agregar
  const [entries, setEntries] = useState<AdminAccessEntry[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>(grantable.includes('reception') ? 'reception' : grantable[0] ?? 'teacher');
  const [teacherName, setTeacherName] = useState('');
  const [teacherTitle, setTeacherTitle] = useState('');
  const [teacherCard, setTeacherCard] = useState(''); // '' = ficha nueva
  const [deleteCard, setDeleteCard] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [formError, setFormError] = useState('');
  const [invited, setInvited] = useState<InviteResult | null>(null);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [rowError, setRowError] = useState('');
  const [copied, setCopied] = useState(false);
  const alive = useRef(true);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const list = await listAdmins(businessId);
      if (!alive.current) return;
      setEntries(list);
      setLoadError('');
    } catch (e) {
      if (isSessionError(e)) {
        onErrorRef.current(e, '');
        return;
      }
      if (alive.current) setLoadError(accessErrorMessage(e));
    }
  }, [businessId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setInvited(null);
    const clean = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
      setFormError(accessErrorMessage(new Error('invalid_email')));
      return;
    }
    if (role === 'teacher' && !teacherCard && !teacherName.trim()) {
      setFormError(accessErrorMessage(new Error('invalid_name')));
      return;
    }
    setInviting(true);
    try {
      const result = await inviteAdmin(
        businessId,
        clean,
        role,
        role === 'teacher'
          ? teacherCard
            ? { professionalId: teacherCard }
            : { name: teacherName.trim(), title: teacherTitle.trim() }
          : {}
      );
      if (!alive.current) return;
      setInvited(result);
      setEmail('');
      setTeacherName('');
      setTeacherTitle('');
      setTeacherCard('');
      if (role === 'teacher' && !teacherCard) onChanged?.(); // se creó una ficha nueva de Equipo
      await load();
    } catch (err) {
      if (isSessionError(err)) {
        onErrorRef.current(err, '');
        return;
      }
      if (alive.current) setFormError(accessErrorMessage(err));
    } finally {
      if (alive.current) setInviting(false);
    }
  };

  const handleRoleChange = async (target: AdminAccessEntry, next: AdminRole) => {
    if (next === target.role) return;
    setRowError('');
    setBusyEmail(target.email);
    let sessionLost = false;
    try {
      await changeAdminRole(businessId, target.email, next);
      onSuccess(`${target.email} ahora es ${ROLE_LABELS[next]}.`);
    } catch (err) {
      if (isSessionError(err)) {
        sessionLost = true;
        onErrorRef.current(err, '');
      } else if (alive.current) {
        setRowError(accessErrorMessage(err));
      }
    }
    if (!sessionLost) await load();
    if (alive.current) setBusyEmail(null);
  };

  const handleRemove = async (target: AdminAccessEntry) => {
    setRowError('');
    setBusyEmail(target.email);
    let sessionLost = false;
    try {
      const wantsCardGone = target.role === 'teacher' && deleteCard;
      await removeAdmin(businessId, target.email, wantsCardGone);
      if (alive.current) {
        setConfirmRemove(null);
        setDeleteCard(false);
      }
      if (wantsCardGone) onChanged?.();
      // La ficha con clases fijas se queda aunque se pida borrarla (R6.9)
      const cardKept = wantsCardGone && !!target.professionalId && classTimes.some(c => c.professionalId === target.professionalId);
      onSuccess(cardKept ? 'Se quitó el acceso. Su ficha se quedó porque tiene clases fijas: pásalas a otro maestro.' : `${target.email} ya no tiene acceso.`);
    } catch (err) {
      if (isSessionError(err)) {
        sessionLost = true;
        onErrorRef.current(err, '');
      } else if (alive.current) {
        setRowError(accessErrorMessage(err));
      }
    }
    if (!sessionLost) await load();
    if (alive.current) setBusyEmail(null);
  };

  const handleCopy = async () => {
    if (await copyText(panelUrl)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const shareMessage = `Te di acceso al panel de ${businessName}. Entra aquí: ${panelUrl}`;
  const count = entries?.length ?? 0;
  // Solo el Dueño ve a todos, así que solo él puede saber de antemano que se llenó; los demás lo ven al intentar agregar
  const full = myRole === 'owner' && count >= MAX_ADMINS;
  const unlinkedCards = teamCards.filter(c => !entries?.some(e => e.professionalId === c.id));

  return (
    <div className="mt-6 bg-slate-900 p-8 rounded-xl border border-slate-800 shadow-xl">
      <div className="flex items-center gap-3 mb-2 pb-4 border-b border-slate-800">
        <Users className="text-amber-500" size={28} />
        <h2 className="text-2xl font-bold text-white">Accesos</h2>
      </div>
      <p className="text-slate-400 text-sm mb-6">
        Decide quién puede entrar a este panel y qué puede hacer. Cada persona entra con su propio correo y contraseña.
        {myRole !== 'owner' && ` Tú puedes dar acceso a: ${grantable.map(r => ROLE_LABELS[r]).join(' y ')}.`}
      </p>

      <ul className="space-y-2 mb-8 text-sm">
        {rolesToExplain(classBusiness).map(r => (
          <li key={r} className="text-slate-400">
            <strong className="text-slate-200">{ROLE_LABELS[r]}:</strong> {roleHints(classBusiness)[r]}
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-white text-lg">
          Quién tiene acceso{entries ? (myRole === 'owner' ? ` (${count} de ${MAX_ADMINS})` : ` (${count})`) : ''}
        </h3>
        <button
          type="button"
          onClick={load}
          aria-label="Actualizar la lista de accesos"
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </div>

      {loadError && <p role="alert" className="text-red-500 text-sm bg-red-500/10 py-2 px-3 rounded-lg mb-3">{loadError}</p>}
      {!entries && !loadError && (
        <p className="flex items-center gap-2 text-slate-400 text-sm"><Loader2 size={16} className="animate-spin" /> Cargando…</p>
      )}

      {entries && (
        <ul className="divide-y divide-slate-800 border border-slate-800 rounded-xl">
          {entries.map(entry => {
            const busy = busyEmail === entry.email;
            return (
              <li key={entry.email} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="min-w-0">
                    <p className="text-white font-medium break-all">
                      {entry.email}
                      {entry.isMe && <span className="ml-2 text-xs font-bold text-amber-500 border border-amber-500/30 bg-amber-500/10 rounded-full px-2 py-0.5">Tú</span>}
                    </p>
                    <p className="text-xs text-slate-500">
                      Desde {DATE_SHORT.format(new Date(entry.createdAt))}
                      {entry.role === 'teacher' && entry.professionalName ? ` · Ficha de Equipo: ${entry.professionalName}` : ''}
                    </p>
                  </div>
                  {entry.isMe ? (
                    <span className="text-sm font-bold text-slate-300">{ROLE_LABELS[entry.role]}</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      {entry.role === 'teacher' ? (
                        <span className="text-sm font-bold text-slate-300 px-2">{ROLE_LABELS.teacher}</span>
                      ) : (
                        <select
                          value={entry.role}
                          disabled={busy}
                          onChange={ev => handleRoleChange(entry, ev.target.value as AdminRole)}
                          aria-label={`Nivel de acceso de ${entry.email}`}
                          className="bg-slate-800 text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-amber-500 disabled:opacity-50"
                        >
                          {changeable.map(r => (
                            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setDeleteCard(false);
                          setConfirmRemove(confirmRemove === entry.email ? null : entry.email);
                        }}
                        aria-label={`Quitar el acceso de ${entry.email}`}
                        className="p-2 rounded-lg text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition-colors disabled:opacity-50"
                      >
                        {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
                      </button>
                    </div>
                  )}
                </div>

                {confirmRemove === entry.email && !entry.isMe && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm">
                    <p className="text-slate-300">
                      ¿Quitar el acceso de <strong className="text-white break-all">{entry.email}</strong>? Ya no podrá entrar a este panel.
                    </p>
                    {entry.role === 'teacher' && entry.professionalId && (
                      <label className="mt-3 flex items-start gap-3 cursor-pointer text-slate-300">
                        <input
                          type="checkbox"
                          checked={deleteCard}
                          onChange={ev => setDeleteCard(ev.target.checked)}
                          className="mt-0.5 h-5 w-5 accent-red-500 shrink-0"
                        />
                        <span>
                          Borrar también su ficha de Equipo{entry.professionalName ? ` (${entry.professionalName})` : ''}.
                          <span className="block text-xs text-slate-500">
                            {classBusiness
                              ? 'Si ya tuvo citas o tiene clases fijas, la ficha se queda para no perder su historial ni sus clases; puedes ocultarla en Equipo.'
                              : 'Si ya tuvo citas, la ficha se queda para no perder su historial; puedes ocultarla en Equipo.'}
                          </span>
                        </span>
                      </label>
                    )}
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmRemove(null)}
                        className="flex-1 py-2 rounded-lg font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemove(entry)}
                        className="flex-1 py-2 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 transition-colors disabled:opacity-50"
                      >
                        Quitar acceso
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {rowError && <p role="alert" className="mt-3 text-red-500 text-sm bg-red-500/10 py-2 px-3 rounded-lg">{rowError}</p>}

      <form onSubmit={handleInvite} className="mt-8 space-y-4 max-w-md">
        <h3 className="font-bold text-white text-lg">Dar acceso a otra persona</h3>
        <div>
          <label htmlFor="access-email" className="block text-slate-400 text-sm mb-2">Su correo</label>
          <input
            id="access-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            maxLength={254}
            placeholder="persona@correo.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
            disabled={full}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="access-role" className="block text-slate-400 text-sm mb-2">Qué puede hacer</label>
          <select
            id="access-role"
            value={role}
            onChange={e => setRole(e.target.value as AdminRole)}
            disabled={full}
            className={inputClass}
          >
            {[...grantable].reverse().map(r => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
          <p className="mt-2 text-xs text-slate-500">{roleHints(classBusiness)[role]}</p>
        </div>

        {role === 'teacher' && (
          <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-sm text-slate-400">
              Cada maestro tiene su ficha en <strong className="text-slate-200">Equipo</strong>: con ella tus alumnas lo eligen al reservar y él cambia su propio horario.
            </p>
            {unlinkedCards.length > 0 && (
              <div>
                <label htmlFor="access-card" className="block text-slate-400 text-sm mb-2">Ficha de Equipo</label>
                <select
                  id="access-card"
                  value={teacherCard}
                  onChange={e => setTeacherCard(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Crear una ficha nueva</option>
                  {unlinkedCards.map(c => (
                    <option key={c.id} value={c.id}>Usar la de {c.name}{c.title ? ` (${c.title})` : ''}</option>
                  ))}
                </select>
              </div>
            )}
            {!teacherCard && (
              <>
                <div>
                  <label htmlFor="access-teacher-name" className="block text-slate-400 text-sm mb-2">Nombre del maestro</label>
                  <input
                    id="access-teacher-name"
                    type="text"
                    maxLength={80}
                    placeholder="Ej. Nayeli"
                    value={teacherName}
                    onChange={e => setTeacherName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="access-teacher-title" className="block text-slate-400 text-sm mb-2">Disciplina o puesto (opcional)</label>
                  <input
                    id="access-teacher-title"
                    type="text"
                    maxLength={60}
                    placeholder="Ej. Pole fitness"
                    value={teacherTitle}
                    onChange={e => setTeacherTitle(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {full && <p className="text-amber-500 text-sm bg-amber-500/10 py-2 px-3 rounded-lg">{accessErrorMessage(new Error('limit_reached'))}</p>}
        {formError && <p role="alert" className="text-red-500 text-sm bg-red-500/10 py-2 px-3 rounded-lg">{formError}</p>}

        <button
          type="submit"
          disabled={inviting || full || !email.trim()}
          className="flex items-center gap-2 bg-amber-500 text-black px-6 py-3 rounded-xl font-bold hover:bg-amber-400 transition-colors disabled:opacity-50"
        >
          {inviting ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />}
          Dar acceso
        </button>
      </form>

      {invited && (
        <div role="status" className="mt-6 rounded-xl border border-green-500/30 bg-green-500/5 p-4 space-y-3 max-w-md">
          <p className="text-green-400 text-sm font-bold">
            Listo: <span className="break-all">{invited.email}</span> ya tiene acceso como {ROLE_LABELS[invited.role]}.
          </p>
          {invited.role === 'teacher' && (
            <p className="text-slate-300 text-sm">
              Solo verá su propia agenda y, en «Mi horario», podrá cambiar sus horas y días de descanso.
            </p>
          )}
          {invited.accountCreated && invited.emailSent && (
            <p className="text-slate-300 text-sm">
              Le mandamos un correo para que cree su contraseña. Si no lo ve, que revise su carpeta de spam.
            </p>
          )}
          {invited.accountCreated && !invited.emailSent && (
            <p className="text-amber-500 text-sm">
              No pudimos mandarle el correo. Pásale el enlace de abajo y que toque “¿Olvidaste tu contraseña?” para crearla.
            </p>
          )}
          {!invited.accountCreated && (
            <p className="text-slate-300 text-sm">Esa persona ya tenía cuenta: entra con la contraseña de siempre.</p>
          )}
          <p className="text-xs text-slate-500 break-all">{panelUrl}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700"
            >
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied ? 'Copiado' : 'Copiar enlace'}
            </button>
            <a
              href={buildShareWhatsAppLink(shareMessage)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-xs font-bold text-white hover:bg-green-700"
            >
              <Share2 size={14} aria-hidden="true" /> Mandarlo por WhatsApp
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminAccess;
