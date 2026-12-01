/// <reference types="node" />
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { withLandingApi } from './src/landingApi';

/* The built landing page (copied from public/) reads its content from the same API as the portal (src/landingApi.ts). */
const landingApi = (base: string | undefined): Plugin => ({
  name: 'ipp-landing-api',
  apply: 'build',
  writeBundle(options) {
    const file = join(options.dir ?? 'dist', 'landing.html');
    if (existsSync(file)) writeFileSync(file, withLandingApi(readFileSync(file, 'utf8'), base));
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react(), landingApi(env.VITE_API_BASE_URL)],
    base: '/',
    server: {
      port: 5176,
      strictPort: true,
      /* Dev only: API calls go to the backend through this server, so the browser stays same-origin. */
      proxy: { '/api': { target: env.VITE_API_PROXY_TARGET || 'http://localhost:5001', changeOrigin: true } },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./tests/setup.ts'],
    },
  };
});
