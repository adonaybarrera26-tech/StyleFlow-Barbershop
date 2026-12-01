// Conexión de Tailwind con los colores, letras y esquinas de cada negocio.
// (Antes esto vivía dentro de index.html y Tailwind se descargaba de internet cada vez que se abría la app.)
//
// Los colores, las letras y las esquinas NO están fijos: salen de variables CSS que cada
// negocio cambia según su giro (ver services/themes.ts). Aquí solo se conectan a Tailwind:
//   slate = fondos y textos      amber = color principal del negocio
//   white = títulos (la "tinta")  black = texto sobre el color principal
//   paper = blanco fijo (texto sobre botones verdes y rojos)   scrim = fondo oscuro de ventanas

const v = name => `rgb(var(--${name}) / <alpha-value>)`;
const ramp = (prefix, steps) => Object.fromEntries(steps.map(step => [step, v(`${prefix}-${step}`)]));

/** @type {import('tailwindcss').Config} */
export default {
  // Tailwind solo genera las clases que encuentra escritas en estos archivos
  content: [
    './index.html',
    './App.tsx',
    './constants.ts',
    './types.ts',
    './components/**/*.{ts,tsx}',
    './pages/**/*.{ts,tsx}',
    './services/**/*.{ts,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        slate: ramp('slate', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        amber: ramp('accent', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
        white: v('ink'),
        black: v('on-accent'),
        paper: '#FFFFFF',
        scrim: v('scrim')
      },
      fontFamily: {
        sans: ['var(--font-body)'],
        display: ['var(--font-display)']
      },
      borderRadius: {
        lg: 'var(--r-lg)',
        xl: 'var(--r-xl)',
        '2xl': 'var(--r-2xl)',
        '3xl': 'var(--r-3xl)'
      }
    }
  }
};
