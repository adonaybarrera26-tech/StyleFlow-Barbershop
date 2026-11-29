import React, { useMemo } from 'react';
import { makeQr } from '../services/qr';

const QUIET_ZONE = 4; // módulos blancos alrededor, como pide la norma

// Código QR para una dirección. Siempre es negro sobre blanco (así lo leen todos los celulares), sin importar el tema del negocio.
const QrCode: React.FC<{ value: string; label: string; className?: string }> = ({ value, label, className }) => {
  const grid = useMemo(() => makeQr(value), [value]);
  const size = grid.length + QUIET_ZONE * 2;

  // Un solo trazo con todos los módulos oscuros
  const path = useMemo(() => {
    const parts: string[] = [];
    grid.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) parts.push(`M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`);
      })
    );
    return parts.join('');
  }, [grid]);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
};

// Baja el código como imagen PNG (para imprimirlo o mandarlo)
export const downloadQrPng = (value: string, filename: string): void => {
  const grid = makeQr(value);
  const modules = grid.length + QUIET_ZONE * 2;
  const scale = Math.max(1, Math.floor(1024 / modules));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = modules * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  grid.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + QUIET_ZONE) * scale, (y + QUIET_ZONE) * scale, scale, scale);
    })
  );
  canvas.toBlob(blob => {
    if (!blob) return;
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }, 'image/png');
};

// Copia un texto al portapapeles. Regresa false si el navegador no lo permite.
export const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    return false;
  }
};

export default QrCode;
