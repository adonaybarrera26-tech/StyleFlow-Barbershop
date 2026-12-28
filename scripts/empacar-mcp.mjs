// Junta el conector de IA (supabase/functions/mcp-negocio) y las reglas que comparte con la app (services/) en un solo
// archivo, que es el que se publica en Supabase. Uso: node scripts/empacar-mcp.mjs [carpeta de salida]
// No se guarda en el repo: siempre se genera del código revisado. Usa Vite, que ya es parte del proyecto.
import { build } from 'vite';

const carpeta = process.argv[2] ?? 'dist-mcp';
await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: {
    outDir: carpeta,
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    lib: { entry: 'supabase/functions/mcp-negocio/index.ts', formats: ['es'], fileName: () => 'index.js' }
  }
});
console.log(`Listo: ${carpeta}/index.js`);
