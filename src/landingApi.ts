/*
 * Where the landing page (public/landing.html) reads its content: the IPP API's GET /ipp/landing, beside the portal's own
 * API (VITE_API_BASE_URL, default /api/v1). `npm run build` writes it into the page's <meta name="cms-api"> (vite.config.ts),
 * so the page and the portal always use the same API; a relative address is the site's own (the page resolves it).
 */
export const landingApiFor = (base: string | undefined): string => `${(base?.trim() || '/api/v1').replace(/\/+$/, '')}/ipp`;

const attribute = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* The landing page with its <meta name="cms-api"> set for this API base. */
export const withLandingApi = (html: string, base: string | undefined): string =>
  html.replace(/(<meta name="cms-api" content=")[^"]*(">)/, (_m, open: string, close: string) => `${open}${attribute(landingApiFor(base))}${close}`);
