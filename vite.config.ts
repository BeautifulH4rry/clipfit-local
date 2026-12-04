import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// NOTE: No COOP / COEP headers are configured on purpose.
// The app never relies on SharedArrayBuffer, so it can coexist with
// third-party scripts such as Google AdSense.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    // ffmpeg.wasm spawns its own worker via `new URL(..., import.meta.url)`;
    // pre-bundling breaks that resolution in dev.
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    // Two crawlable entry pages sharing one app bundle: English at /, Japanese at /ja/.
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        ja: resolve(__dirname, 'ja/index.html'),
      },
    },
  },
});
