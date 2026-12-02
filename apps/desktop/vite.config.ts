import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  root: fileURLToPath(new URL('./src/renderer', import.meta.url)),
  base: './',
  plugins: [react()],
  // Tauri expects a fixed port and must see its own CLI output.
  clearScreen: false,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // Default sync server shown in the sign-in form (set LYRIX_SYNC_URL at build time).
    __DEFAULT_SYNC_URL__: JSON.stringify(process.env.LYRIX_SYNC_URL ?? ''),
  },
  build: {
    outDir: fileURLToPath(new URL('./dist/renderer', import.meta.url)),
    emptyOutDir: true,
    // WebView2 (Chromium) on Windows; WebKitGTK for Linux dev builds.
    target: ['es2022', 'chrome120', 'safari17'],
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
});
