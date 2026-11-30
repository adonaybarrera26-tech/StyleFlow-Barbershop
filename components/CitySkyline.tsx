import React from 'react';

// Ciudad de México de noche, como si se viera por el visor de una cámara: Catedral, Bellas Artes con su cúpula
// encendida, la Torre Latinoamericana, faroles de luz ámbar y estelas de autos de una foto de larga exposición.
// Es una ilustración (no una foto): los colores salen del tema (variables --accent-*), así que siguen al color de marca.

// Ventanas encendidas de la torre: patrón fijo (siempre se ve igual)
const TOWER_WINDOWS: [number, number][] = [];
for (let row = 0; row < 15; row++) {
  for (let col = 0; col < 4; col++) {
    if ((row * 7 + col * 3) % 5 === 0 || (row + col) % 7 === 0) TOWER_WINDOWS.push([col, row]);
  }
}

const STARS: [number, number, number][] = [
  [40, 30, 1.1], [92, 58, 0.8], [140, 22, 1], [210, 40, 0.7], [262, 18, 1.2], [318, 52, 0.8],
  [356, 26, 0.9], [420, 64, 1.1], [452, 30, 0.7], [18, 80, 0.7], [180, 74, 0.6], [470, 96, 0.8],
];

interface Props {
  className?: string;
  // Recorte: 'wide' para la portada de los tours (más ancho que alto) y 'square' para la portada general
  shape?: 'wide' | 'square';
}

const CitySkyline: React.FC<Props> = ({ className = '', shape = 'wide' }) => {
  const viewBox = shape === 'square' ? '60 20 360 360' : '0 0 480 300';
  return (
    <svg viewBox={viewBox} className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky-night" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#070B14" />
          <stop offset="55%" stopColor="#13203A" />
          <stop offset="100%" stopColor="#2A2A3A" />
        </linearGradient>
        <radialGradient id="sky-moon" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF6E0" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#FFF6E0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sky-dome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: 'rgb(var(--accent-300))' }} />
          <stop offset="100%" style={{ stopColor: 'rgb(var(--accent-700))' }} />
        </linearGradient>
        <linearGradient id="sky-glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: 'rgb(var(--accent-500))', stopOpacity: 0 }} />
          <stop offset="100%" style={{ stopColor: 'rgb(var(--accent-500))', stopOpacity: 0.32 }} />
        </linearGradient>
        <radialGradient id="sky-lamp" cx="50%" cy="0%" r="100%">
          <stop offset="0%" style={{ stopColor: 'rgb(var(--accent-300))', stopOpacity: 0.55 }} />
          <stop offset="100%" style={{ stopColor: 'rgb(var(--accent-500))', stopOpacity: 0 }} />
        </radialGradient>
        <linearGradient id="sky-fog" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9FB4D6" stopOpacity="0" />
          <stop offset="100%" stopColor="#9FB4D6" stopOpacity="0.16" />
        </linearGradient>
      </defs>

      {/* Cielo, luna y estrellas */}
      <rect x="0" y="0" width="480" height="300" fill="url(#sky-night)" />
      <circle cx="392" cy="70" r="54" fill="url(#sky-moon)" />
      <circle cx="392" cy="70" r="15" fill="#F7EFD9" />
      <circle cx="386" cy="66" r="3" fill="#E5DABE" opacity="0.7" />
      <circle cx="397" cy="76" r="2" fill="#E5DABE" opacity="0.6" />
      {STARS.map(([x, y, r], i) => (
        <circle key={i} className="twinkle-dot" cx={x} cy={y} r={r} fill="#FFFFFF" style={{ animationDelay: `${-i * 0.37}s` }} />
      ))}

      {/* Resplandor de la ciudad */}
      <rect x="0" y="150" width="480" height="110" fill="url(#sky-glow)" />

      {/* Edificios del fondo */}
      <g fill="#141C2C">
        <rect x="0" y="182" width="26" height="80" />
        <rect x="24" y="170" width="20" height="92" />
        <rect x="196" y="176" width="22" height="86" />
        <rect x="244" y="162" width="30" height="100" />
        <rect x="270" y="186" width="20" height="76" />
        <rect x="350" y="170" width="26" height="92" />
        <rect x="372" y="184" width="34" height="78" />
        <rect x="402" y="160" width="22" height="102" />
        <rect x="420" y="178" width="30" height="84" />
        <rect x="446" y="168" width="34" height="94" />
      </g>
      <g style={{ fill: 'rgb(var(--accent-300))' }} opacity="0.5">
        <rect x="250" y="172" width="3" height="4" /><rect x="262" y="186" width="3" height="4" /><rect x="250" y="200" width="3" height="4" />
        <rect x="408" y="172" width="3" height="4" /><rect x="408" y="196" width="3" height="4" /><rect x="456" y="180" width="3" height="4" />
        <rect x="462" y="204" width="3" height="4" /><rect x="380" y="196" width="3" height="4" /><rect x="30" y="184" width="3" height="4" />
      </g>

      {/* Catedral: dos torres con remate de campana */}
      <g fill="#0E1422">
        <rect x="46" y="176" width="112" height="86" />
        <rect x="52" y="140" width="26" height="40" />
        <rect x="126" y="140" width="26" height="40" />
        <path d="M50 142 Q65 112 80 142 Z" />
        <path d="M124 142 Q139 112 154 142 Z" />
        <rect x="63" y="104" width="4" height="12" />
        <rect x="137" y="104" width="4" height="12" />
        <path d="M84 176 Q105 150 126 176 Z" />
        <rect x="102" y="142" width="6" height="12" />
      </g>
      <g style={{ fill: 'rgb(var(--accent-400))' }} opacity="0.75">
        <path d="M60 160 q5 -8 10 0 v10 h-10 Z" />
        <path d="M134 160 q5 -8 10 0 v10 h-10 Z" />
        <path d="M98 214 q7 -12 14 0 v26 h-14 Z" />
      </g>

      {/* Torre Latinoamericana: escalonada, con antena y luz roja */}
      <g>
        <rect x="300" y="62" width="40" height="200" fill="#0F1626" />
        <rect x="304" y="50" width="32" height="14" fill="#0F1626" />
        <rect x="309" y="40" width="22" height="12" fill="#0F1626" />
        <rect x="314" y="32" width="12" height="10" fill="#0F1626" />
        <rect x="319" y="6" width="2" height="28" fill="#0F1626" />
        <circle className="beacon" cx="320" cy="6" r="2.6" fill="#FF4D4D" />
        <g style={{ fill: 'rgb(var(--accent-300))' }}>
          {TOWER_WINDOWS.map(([c, r]) => (
            <rect key={`${c}-${r}`} x={306 + c * 8} y={72 + r * 12} width="4" height="5" opacity={0.55 + ((c + r) % 3) * 0.15} />
          ))}
        </g>
        <rect x="300" y="62" width="2" height="200" fill="#FFFFFF" opacity="0.06" />
      </g>

      {/* Palacio de Bellas Artes: cúpula encendida */}
      <g>
        <rect x="170" y="196" width="128" height="66" fill="#141B2A" />
        <rect x="164" y="190" width="140" height="8" fill="#1B2436" />
        <g fill="#232E44">
          {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
            <rect key={i} x={176 + i * 15.5} y={200} width="5" height="44" />
          ))}
        </g>
        <path d="M200 190 Q234 80 268 190 Z" fill="url(#sky-dome)" />
        <g style={{ stroke: 'rgb(var(--accent-800))' }} strokeWidth="1.2" fill="none" opacity="0.8">
          <path d="M234 136 Q218 160 212 190" />
          <path d="M234 136 Q226 160 224 190" />
          <path d="M234 136 L234 190" />
          <path d="M234 136 Q242 160 244 190" />
          <path d="M234 136 Q250 160 256 190" />
        </g>
        <rect x="228" y="124" width="12" height="12" style={{ fill: 'rgb(var(--accent-400))' }} />
        <path d="M226 125 Q234 112 242 125 Z" style={{ fill: 'rgb(var(--accent-300))' }} />
        <rect x="233" y="104" width="2" height="10" style={{ fill: 'rgb(var(--accent-200))' }} />
        <path d="M176 192 Q188 168 200 192 Z" style={{ fill: 'rgb(var(--accent-600))' }} />
        <path d="M268 192 Q280 168 292 192 Z" style={{ fill: 'rgb(var(--accent-600))' }} />
        <g style={{ fill: 'rgb(var(--accent-300))' }} opacity="0.7">
          <rect x="182" y="226" width="8" height="14" />
          <rect x="228" y="222" width="12" height="18" />
          <rect x="278" y="226" width="8" height="14" />
        </g>
      </g>

      {/* Neblina */}
      <rect x="0" y="200" width="480" height="64" fill="url(#sky-fog)" />

      {/* Calle: faroles y estelas de luz de una foto de larga exposición */}
      <rect x="0" y="258" width="480" height="42" fill="#06080D" />
      {[30, 150, 270, 390].map(x => (
        <g key={x}>
          <path d={`M${x - 30} 300 L${x} 222 L${x + 30} 300 Z`} fill="url(#sky-lamp)" />
          <rect x={x - 1} y="222" width="2" height="38" fill="#2B3445" />
          <rect x={x - 5} y="218" width="10" height="5" rx="1.5" style={{ fill: 'rgb(var(--accent-200))' }} />
        </g>
      ))}
      <g fill="none" strokeLinecap="round">
        <path className="light-trail" d="M-20 276 C120 270 300 270 500 274" strokeWidth="2.2" style={{ stroke: 'rgb(var(--accent-300))' }} opacity="0.85" />
        <path className="light-trail" d="M-20 281 C140 276 320 277 500 280" strokeWidth="1.4" style={{ stroke: 'rgb(var(--accent-500))', animationDelay: '-1.6s' }} opacity="0.7" />
        <path className="light-trail light-trail-back" d="M500 289 C340 285 160 286 -20 290" strokeWidth="2" stroke="#FF5A4E" opacity="0.75" />
        <path className="light-trail light-trail-back" d="M500 294 C320 291 140 292 -20 295" strokeWidth="1.2" stroke="#FF8A70" opacity="0.55" style={{ animationDelay: '-2.2s' }} />
      </g>
    </svg>
  );
};

export default CitySkyline;
