import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

const offline = {
  name: 'sin-conexion',
  apply: 'build' as const,
  closeBundle() {
    const path = new URL('./dist/service-worker.js', import.meta.url);
    const assets = readdirSync(new URL('./dist/assets/', import.meta.url)).map(name => `'/assets/${name}'`).join(', ');
    writeFileSync(path, readFileSync(path, 'utf8').replace('__VERSION__', version).replace('/* __ASSETS__ */', assets));
  },
};

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), offline],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  publicDir: 'public',
  server: { host: '0.0.0.0', port: 4173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
