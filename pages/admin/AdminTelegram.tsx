import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Loader2, CheckCircle2, Trash2 } from 'lucide-react';
import {
  TelegramLinkCode,
  TelegramStatus,
  buildTelegramLink,
  createTelegramLinkCode,
  getTelegramStatus,
  removeTelegramChat,
  sendTelegramTest
} from '../../services/telegram';

interface Props {
  businessId: string;
  onSuccess: (message: string) => void;
  onError: (error: unknown, message: string) => void; // si la sesión venció, regresa al acceso
}

const POLL_MS = 3000;
const DATE_SHORT = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' });

// "Avisos por Telegram": conecta el Telegram de quien atiende el negocio con un código de un solo uso
const AdminTelegram: React.FC<Props> = ({ businessId, onSuccess, onError }) => {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [link, setLink] = useState<TelegramLinkCode | null>(null);
  const [creating, setCreating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [expiredNote, setExpiredNote] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const next = await getTelegramStatus(businessId);
      if (alive.current) setStatus(next);
      return next;
    } catch (e) {
      // Sin la parte de la base de datos o sin internet, la sección simplemente no aparece
      if (e instanceof Error && e.message === 'session_expired') onError(e, '');
      return null;
    }
  }, [businessId, onError]);

  useEffect(() => {
    load();
  }, [load]);

  // Mientras hay un código a la espera, se revisa cada 3 segundos si ya se conectó
  useEffect(() => {
    if (!link) return;
    const expiresAt = new Date(link.expiresAt).getTime();
    const timer = window.setInterval(async () => {
      const next = await load();
      if (!alive.current) return;
      if (next && !next.codePending) {
        // El código ya se usó (o venció)
        setLink(null);
        if (Date.now() < expiresAt) onSuccess('Telegram conectado. Te llegó un mensaje de confirmación.');
        else setExpiredNote(true);
      } else if (Date.now() >= expiresAt) {
        setLink(null);
        setExpiredNote(true);
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [link, load, onSuccess]);

  if (!status || !status.configured) return null;

  const startLink = async () => {
    setCreating(true);
    setExpiredNote(false);
    try {
      setLink(await createTelegramLinkCode(businessId));
    } catch (e) {
      onError(e, 'No se pudo crear el código. Intenta de nuevo.');
    } finally {
      if (alive.current) setCreating(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const sent = await sendTelegramTest(businessId);
      onSuccess(sent > 0 ? 'Listo, revisa tu Telegram: te mandamos un aviso de prueba.' : 'Todavía no hay ningún Telegram conectado.');
    } catch (e) {
      onError(e, 'No se pudo mandar el aviso de prueba. Intenta de nuevo.');
    } finally {
      if (alive.current) setTesting(false);
    }
  };

  const remove = async (chatId: string) => {
    try {
      await removeTelegramChat(businessId, chatId);
      setConfirmRemove(null);
      await load();
      onSuccess('Listo, ese Telegram ya no recibirá avisos.');
    } catch (e) {
      onError(e, 'No se pudo quitar. Intenta de nuevo.');
    }
  };

  const hasChats = status.chats.length > 0;
  const primaryBtn =
    'inline-flex items-center justify-center gap-2 whitespace-nowrap bg-amber-600 hover:bg-amber-500 text-white font-bold px-5 py-3 rounded-lg transition-colors disabled:opacity-50';
  const ghostBtn =
    'inline-flex items-center justify-center gap-2 whitespace-nowrap border border-slate-700 text-slate-200 hover:bg-slate-800 font-bold px-5 py-3 rounded-lg transition-colors disabled:opacity-50';

  return (
    <div className="mt-6 bg-slate-900 p-8 rounded-xl border border-slate-800 shadow-xl">
      <div className="flex items-center gap-3 mb-2 pb-4 border-b border-slate-800">
        <Send className="text-amber-500" size={28} />
        <h2 className="text-2xl font-bold text-white">Avisos por Telegram</h2>
      </div>
      <p className="text-slate-400 text-sm mb-6">
        Recibe en tu celular un mensaje cada vez que alguien reserva, reagenda o cancela una cita.
      </p>

      {hasChats && (
        <ul className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden mb-6 max-w-xl">
          {status.chats.map(chat => (
            <li key={chat.id} className="p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-900">
              <div className="min-w-0">
                <p className="font-bold text-white truncate flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-green-400 shrink-0" aria-hidden="true" />
                  {chat.label || 'Telegram'}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">Conectado el {DATE_SHORT.format(new Date(chat.createdAt))}</p>
              </div>
              {confirmRemove === chat.id ? (
                <div className="flex items-center gap-3 text-sm">
                  <span className="text-slate-300">¿Quitar?</span>
                  <button type="button" onClick={() => remove(chat.id)} className="text-red-400 font-bold underline underline-offset-2">
                    Sí, quitar
                  </button>
                  <button type="button" onClick={() => setConfirmRemove(null)} className="text-slate-400 underline underline-offset-2">
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRemove(chat.id)}
                  className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-red-400 whitespace-nowrap"
                >
                  <Trash2 size={14} aria-hidden="true" /> Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {link ? (
        <div className="max-w-xl rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-4">
          <ol className="space-y-2 text-slate-200 text-sm list-decimal list-inside">
            <li>Toca el botón para abrir Telegram.</li>
            <li>
              En el chat del bot toca <strong>Iniciar</strong> (o <strong>Start</strong>).
            </li>
          </ol>
          <a href={buildTelegramLink(link.bot, link.code)} target="_blank" rel="noreferrer" className={`${primaryBtn} w-full sm:w-auto`}>
            <Send size={18} aria-hidden="true" /> Abrir Telegram
          </a>
          <p className="text-xs text-slate-400">
            ¿No se abrió? Busca <span className="text-slate-200">@{link.bot}</span> en Telegram y escríbele{' '}
            <span className="text-slate-200 font-mono break-all">/start {link.code}</span>
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="inline-flex items-center gap-2 text-amber-500">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Esperando a que toques Iniciar…
            </span>
            <button type="button" onClick={() => setLink(null)} className="text-slate-400 underline underline-offset-2 hover:text-slate-200">
              Cancelar
            </button>
          </div>
          <p className="text-xs text-slate-500">El código sirve una sola vez y vence en 15 minutos.</p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={startLink} disabled={creating} className={primaryBtn}>
            {creating ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
            {hasChats ? 'Conectar otro Telegram' : 'Activar avisos de Telegram'}
          </button>
          {hasChats && (
            <button type="button" onClick={sendTest} disabled={testing} className={ghostBtn}>
              {testing && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
              Mandar aviso de prueba
            </button>
          )}
        </div>
      )}

      {expiredNote && !link && <p className="mt-4 text-sm text-amber-500">El código venció. Toca el botón para crear uno nuevo.</p>}
    </div>
  );
};

export default AdminTelegram;
