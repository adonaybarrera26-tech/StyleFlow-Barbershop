// Junta el conector de IA (supabase/functions/mcp-negocio) y las reglas que comparte con la app (services/) en un solo
// archivo, que es el que se publica en Supabase. Uso: node scripts/empacar-mcp.mjs [archivo de salida]
// No se guarda en el repo: siempre se genera del código revisado.
import { build } from 'esbuild';

const salida = process.argv[2] ?? 'dist-mcp/index.js';
await build({
  entryPoints: ['supabase/functions/mcp-negocio/index.ts'],
  outfile: salida,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'none',
  banner: { js: '// Generado con scripts/empacar-mcp.mjs desde el repo StyleFlow-Barbershop. No editar aquí.' }
});
console.log(`Listo: ${salida}`);
