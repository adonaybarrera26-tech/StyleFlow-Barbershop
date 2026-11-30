import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { assetUrl } from '../services/themes';

// Galería de trabajos de la portada: cuadrícula de fotos; al tocar una se ve grande,
// con flechas para pasar a la anterior o a la siguiente. Las fotos salen de business.gallery.

interface Props {
  images: string[];
  businessName: string;
  title?: string; // en blanco = "Trabajos"
  subtitle?: string;
}

const Gallery: React.FC<Props> = ({ images, businessName, title = 'Trabajos', subtitle = 'Toca una foto para verla grande.' }) => {
  const [open, setOpen] = useState<number | null>(null);
  const total = images.length;

  const close = useCallback(() => setOpen(null), []);
  const move = useCallback(
    (step: number) => setOpen(current => (current === null ? null : (current + step + total) % total)),
    [total]
  );

  // Teclado: Escape cierra y las flechas cambian de foto
  useEffect(() => {
    if (open === null) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      else if (event.key === 'ArrowLeft') move(-1);
      else if (event.key === 'ArrowRight') move(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close, move]);

  if (total === 0) return null;

  const navButton = 'absolute top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border-2 border-slate-700 bg-slate-900 text-white transition-colors hover:border-amber-500';

  return (
    <section className="mt-16 w-full max-w-lg" aria-labelledby="trabajos-titulo">
      <h2 id="trabajos-titulo" className="text-5xl text-white">
        {title}
      </h2>
      <p className="mt-2 text-slate-400">{subtitle}</p>

      <ul className="mt-6 grid grid-cols-2 gap-2">
        {images.map((src, index) => (
          <li key={src}>
            <button
              type="button"
              onClick={() => setOpen(index)}
              aria-label={`Ver el trabajo ${index + 1} de ${total}`}
              className="block w-full overflow-hidden rounded-lg border-2 border-slate-700 bg-slate-900 transition-colors hover:border-amber-500"
            >
              <img
                src={assetUrl(src)}
                alt={`Trabajo ${index + 1} de ${businessName}`}
                loading="lazy"
                decoding="async"
                className="block w-full object-cover"
                style={{ aspectRatio: '3 / 4' }}
              />
            </button>
          </li>
        ))}
      </ul>

      {open !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Trabajo ${open + 1} de ${total}`}
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{ zIndex: 1000, background: 'rgb(0 0 0 / 0.92)' }}
          onClick={close}
        >
          <img
            src={assetUrl(images[open])}
            alt={`Trabajo ${open + 1} de ${businessName}`}
            className="max-h-full max-w-full rounded-lg object-contain"
            style={{ maxHeight: '86vh' }}
            onClick={event => event.stopPropagation()}
          />
          <button
            type="button"
            onClick={close}
            aria-label="Cerrar"
            className="absolute right-4 top-4 flex h-12 w-12 items-center justify-center rounded-full border-2 border-slate-700 bg-slate-900 text-white transition-colors hover:border-amber-500"
          >
            <X size={22} aria-hidden="true" />
          </button>
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={event => {
                  event.stopPropagation();
                  move(-1);
                }}
                aria-label="Foto anterior"
                className={`${navButton} left-3`}
              >
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={event => {
                  event.stopPropagation();
                  move(1);
                }}
                aria-label="Foto siguiente"
                className={`${navButton} right-3`}
              >
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};

export default Gallery;
