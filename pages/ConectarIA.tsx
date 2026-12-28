import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import PasswordInput from '../components/PasswordInput';
import { SUPABASE_CONFIG } from '../constants';
import { IA_CLIENT_ID } from '../services/iaCliente';
import { createAIAuth, readAuthorizationId } from '../services/conectarIA';

// Autorizar a Claude a consultar el negocio. Supabase manda aquí con ?authorization_id=... Spec: .kiro/specs/39-conectar-ia/
type View = 'login' | 'ask' | 'leaving' | 'expired' | 'off';

const CAN = [
  'Ver tu agenda, tus clases y tu equipo',
  'Ver tus clientas: nombre, visitas y los últimos 4 dígitos de su celular',
  'Ver tus ingresos estimados'
];
const auth = createAIAuth({ ...SUPABASE_CONFIG, clientId: IA_CLIENT_ID });
const NETWORK = 'No pudimos conectarnos. Revisa tu internet e intenta de nuevo.';

const ConectarIA: React.FC = () => {
  const [authorizationId] = useState(() => readAuthorizationId(window.location.search));
  const [view, setView] = useState<View>(!IA_CLIENT_ID ? 'off' : authorizationId ? 'login' : 'expired');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [account, setAccount] = useState('');
  const [returnsTo, setReturnsTo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // La sesión de esta pantalla: solo en memoria (R2.7)
  const token = useRef<string | null>(null);

  useEffect(() => {
    document.title = 'Conectar con Claude · Balam Logic';
  }, []);

  const closeSession = async () => {
    const current = token.current;
    token.current = null;
    if (current) await auth.endSession(current);
  };

  const finish = async (result: { kind: 'redirect'; url: string } | { kind: 'expired' } | { kind: 'network' }) => {
    if (result.kind === 'network') {
      setError(NETWORK);
      return;
    }
    setView(result.kind === 'redirect' ? 'leaving' : 'expired');
    await closeSession();
    if (result.kind === 'redirect') window.location.replace(result.url);
  };

  const enter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !authorizationId) return;
    setError('');
    if (!email.trim() || !password) {
      setError('Escribe tu correo y tu contraseña.');
      return;
    }
    setBusy(true);
    const session = await auth.signIn(email.trim(), password);
    if (!session.ok) {
      setError(session.reason === 'network' ? NETWORK : 'Correo o contraseña incorrectos.');
      setBusy(false);
      return;
    }
    token.current = session.token;
    setPassword('');
    const result = await auth.load(authorizationId, session.token);
    if (result.kind === 'ask') {
      setAccount(result.email || session.email);
      setReturnsTo(result.returnsTo);
      setView('ask');
    } else {
      if (result.kind === 'network') await closeSession();
      await finish(result);
    }
    setBusy(false);
  };

  const decide = async (action: 'approve' | 'deny') => {
    if (busy || !authorizationId || !token.current) return;
    setError('');
    setBusy(true);
    await finish(await auth.decide(authorizationId, token.current, action));
    setBusy(false);
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-4">
      <div className="bg-slate-900 p-6 sm:p-8 rounded-3xl shadow-2xl w-full max-w-md border border-slate-800">
        <div className="flex justify-center mb-5">
          <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center text-amber-500">
            <Sparkles size={30} aria-hidden="true" />
          </div>
        </div>
        <h1 className="text-2xl font-bold text-center text-white">Conectar con Claude</h1>

        {view === 'login' && (
          <form onSubmit={enter} className="space-y-5 mt-2">
            <p className="text-center text-slate-400">Entra con el correo y la contraseña de tu panel. Hazlo solo si tú empezaste esto desde tu Claude.</p>
            <div>
              <label htmlFor="ia-correo" className="block text-sm font-medium text-slate-400 mb-2">Correo</label>
              <input
                id="ia-correo"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoCapitalize="none"
                autoComplete="email"
                className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white focus:ring-2 focus:ring-amber-500 focus:border-transparent outline-none"
              />
            </div>
            <PasswordInput label="Contraseña" value={password} onChange={setPassword} autoComplete="current-password" />
            {error && <p role="alert" className="text-red-500 text-sm text-center bg-red-500/10 py-2 px-3 rounded-lg">{error}</p>}
            <button type="submit" disabled={busy} className="w-full bg-white text-slate-950 py-3 rounded-xl font-bold hover:bg-slate-200 transition-colors flex justify-center items-center gap-2 disabled:opacity-60">
              {busy && <Loader2 size={18} className="animate-spin" />}
              Continuar
            </button>
            <p className="text-center text-xs text-slate-500">Revisa que la dirección sea app.balamlogic.com antes de escribir tu contraseña.</p>
          </form>
        )}

        {view === 'ask' && (
          <div className="space-y-5 mt-2">
            <p className="text-center text-slate-400">Entraste como <span className="text-white break-all">{account}</span></p>
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
              <p className="text-white font-medium">En el negocio donde eres Dueño o Gerencia, Claude podrá:</p>
              <ul className="space-y-2 text-sm">
                {CAN.map(item => (
                  <li key={item} className="flex gap-2"><Check size={18} className="text-green-500 shrink-0" aria-hidden="true" />{item}</li>
                ))}
                <li className="flex gap-2"><X size={18} className="text-red-500 shrink-0" aria-hidden="true" />No podrá crear, cambiar ni cancelar nada</li>
              </ul>
            </div>
            <p className="text-sm text-slate-400">
              Cuando preguntes algo, los nombres y las citas que Claude consulte se mandan a Anthropic, la empresa de Claude. Al terminar regresas a <span className="text-white">{returnsTo}</span>.
            </p>
            {error && <p role="alert" className="text-red-500 text-sm text-center bg-red-500/10 py-2 px-3 rounded-lg">{error}</p>}
            <button type="button" onClick={() => decide('approve')} disabled={busy} className="w-full bg-white text-slate-950 py-3 rounded-xl font-bold hover:bg-slate-200 transition-colors flex justify-center items-center gap-2 disabled:opacity-60">
              {busy && <Loader2 size={18} className="animate-spin" />}
              Permitir
            </button>
            <button type="button" onClick={() => decide('deny')} disabled={busy} className="w-full border border-slate-700 text-slate-300 py-3 rounded-xl font-medium hover:bg-slate-800 transition-colors disabled:opacity-60">
              No permitir
            </button>
          </div>
        )}

        {view === 'leaving' && (
          <p role="status" className="mt-6 text-center text-slate-300 flex justify-center items-center gap-2">
            <Loader2 size={18} className="animate-spin" /> Regresando a Claude…
          </p>
        )}
        {view === 'expired' && (
          <p role="alert" className="mt-4 text-center text-slate-300">Este enlace ya no sirve. Vuelve a Claude y toca Conectar otra vez.</p>
        )}
        {view === 'off' && <p className="mt-4 text-center text-slate-300">La conexión con Claude todavía no está disponible.</p>}
      </div>
    </main>
  );
};

export default ConectarIA;
