import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// V41 — la versione mostrata nell'app (barra laterale, Nexus Gate) viene
// da package.json: un solo numero da aggiornare a ogni rilascio.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

/** Sincronizza `const VERSION = 'af-v…'` in `dist/sw.js` con `package.json`. */
function syncSwVersionPlugin(version) {
  return {
    name: 'sync-sw-version',
    writeBundle(options) {
      const outDir = options?.dir || 'dist';
      const swPath = resolve(outDir, 'sw.js');
      if (!existsSync(swPath)) return;
      const src = readFileSync(swPath, 'utf-8');
      const next = src.replace(/const VERSION = ['"][^'"]+['"];/, `const VERSION = 'af-v${version}';`);
      if (next !== src) writeFileSync(swPath, next, 'utf-8');
    }
  };
}

export default defineConfig({
  plugins: [react(), syncSwVersionPlugin(pkg.version)],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  server: {
    port: 5173,
    strictPort: false
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // V34.3 — risolve il warning Vite/Vercel "Some chunks are larger than
    // 500 kB after minification": prima l'intera app (7 pagine + librerie
    // esterne) finiva in un unico bundle da ~660 kB. Le pagine ora sono
    // già lazy-loaded via React.lazy (vedi App.jsx) — questo manualChunks
    // isola in più le librerie esterne (React stesso + Supabase, che
    // cambiano raramente rispetto al codice applicativo) in chunk dedicati
    // e cacheabili a lungo dal browser fra un deploy e l'altro.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/')) {
            if (
              normalized.includes('/node_modules/react/') ||
              normalized.includes('/node_modules/react-dom/') ||
              normalized.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (normalized.includes('/node_modules/@supabase/')) {
              return 'vendor-supabase';
            }
            if (normalized.includes('/node_modules/katex/')) {
              return 'vendor-katex';
            }
          }
          if (
            normalized.includes('/src/utils/studyPlanner.js') ||
            normalized.includes('/src/utils/sintesiEngine.js') ||
            normalized.includes('/src/utils/campusEngine.js') ||
            normalized.includes('/src/utils/calibration.js') ||
            normalized.includes('/src/utils/ankiBridge.js') ||
            normalized.includes('/src/utils/googleCalendar.js') ||
            normalized.includes('/src/utils/dossierPatch.js') ||
            normalized.includes('/src/data/vanvitelliCourseMap.js') ||
            normalized.includes('/src/data/trophies.js') ||
            normalized.includes('/src/data/defaultSchema.js')
          ) {
            return 'af-engines';
          }
          return undefined;
        }
      }
    }
  }
});
