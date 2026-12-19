/// <reference types="node" />
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { isCmsEnabled } from './src/cmsEnabled';
import { withLandingApi } from './src/landingApi';
import { TO_LOGIN_HTML, withoutLandingRedirect } from './src/websiteOff';

/*
 * The built landing page (copied from public/) reads its content from the same API as the portal, and names the CMS favicon
 * as the picture of a shared link (src/landingApi.ts).
 */
const landingApi = (base: string | undefined, site: string | undefined): Plugin => ({
  name: 'ipp-landing-api',
  apply: 'build',
  writeBundle(options) {
    const file = join(options.dir ?? 'dist', 'landing.html');
    if (existsSync(file)) writeFileSync(file, withLandingApi(readFileSync(file, 'utf8'), base, site));
  },
});

/*
 * VITE_CMS_ENABLED=false (src/cmsEnabled.ts): there is no website. index.html does not send "/" to it, and landing.html is
 * only a way to the staff login, in the build and on the dev server.
 */
const websiteOff = (): Plugin => ({
  name: 'ipp-website-off',
  transformIndexHtml: { order: 'pre', handler: withoutLandingRedirect },
  configureServer(server) {
    server.middlewares.use('/landing.html', (_req, res) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(TO_LOGIN_HTML);
    });
  },
  writeBundle(options) {
    writeFileSync(join(options.dir ?? 'dist', 'landing.html'), TO_LOGIN_HTML);
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react(), isCmsEnabled(env.VITE_CMS_ENABLED) ? landingApi(env.VITE_API_BASE_URL, env.VITE_SITE_URL) : websiteOff()],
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
