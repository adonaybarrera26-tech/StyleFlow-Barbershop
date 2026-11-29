import React, { useState } from 'react';
import { Copy, Check, Download } from 'lucide-react';
import QrCode, { copyText, downloadQrPng } from '../../components/QrCode';

// "Mi QR": el link del negocio y su código QR, para imprimirlo, ponerlo en redes o mandarlo por WhatsApp
const AdminQr: React.FC<{ url: string; slug: string; businessName: string }> = ({ url, slug, businessName }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="bg-slate-900 p-8 rounded-xl border border-slate-800 shadow-xl animate-in fade-in">
      <h2 className="text-2xl font-bold text-white">Tu link y tu código QR</h2>
      <p className="mt-2 text-slate-400 text-sm max-w-xl">
        Ponlos en tu mostrador, tus tarjetas, tu Instagram o tu WhatsApp: tus clientes lo escanean y ven tu página.
      </p>

      <div className="mt-8 flex flex-col items-center gap-6 md:flex-row md:items-start">
        <QrCode value={url} label={`Código QR de ${businessName}`} className="h-56 w-56 shrink-0 rounded-lg" />

        <div className="w-full space-y-4">
          <div>
            <p className="text-slate-400 text-sm mb-2">Tu link</p>
            <p className="break-all rounded-xl border border-slate-700 bg-slate-950 p-3 text-white">{url}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 font-semibold text-white hover:bg-slate-700"
            >
              {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
              {copied ? 'Link copiado' : 'Copiar link'}
            </button>
            <button
              type="button"
              onClick={() => downloadQrPng(url, `qr-${slug}.png`)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-3 font-semibold text-white hover:bg-amber-700"
            >
              <Download size={18} aria-hidden="true" />
              Descargar QR (imagen)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminQr;
