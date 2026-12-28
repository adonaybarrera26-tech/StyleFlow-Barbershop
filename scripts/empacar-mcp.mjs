// Prepara el conector de IA (supabase/functions/mcp-negocio) con las reglas que comparte con la app (services/) para
// publicarlo en Supabase: un archivo por módulo, con index.js como entrada. Uso: node scripts/empacar-mcp.mjs [carpeta de salida]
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
    lib: { entry: 'supabase/functions/mcp-negocio/index.ts', formats: ['es'] },
    rollupOptions: { output: { preserveModules: true, entryFileNames: ({ name }) => `${name.split('/').pop()}.js` } }
  }
});
console.log(`Listo: ${carpeta}/ (entrada: index.js)`);
