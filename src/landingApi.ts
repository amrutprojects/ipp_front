/*
 * Where the landing page (public/landing.html) reads its content: the IPP API's GET /ipp/landing, beside the portal's own
 * API (VITE_API_BASE_URL, default /api/v1). `npm run build` writes it into the page's <meta name="cms-api"> (vite.config.ts),
 * so the page and the portal always use the same API; a relative address is the site's own (the page resolves it).
 */
export const landingApiFor = (base: string | undefined): string => `${(base?.trim() || '/api/v1').replace(/\/+$/, '')}/ipp`;

const attribute = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* A full http(s) address without a trailing slash, '' when it is not one. */
const fullAddress = (v: string | undefined): string => {
  const s = v?.trim().replace(/\/+$/, '') ?? '';
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !/\s/.test(s) ? s : '';
  } catch {
    return '';
  }
};

/*
 * The picture of a shared link (WhatsApp, Facebook, X, …): the favicon uploaded in Manage → CMS, at its fixed address
 * (GET /ipp/cms/logos/favicon, always the current one). Link previews read the page's HTML without running its script, so
 * `npm run build` names it in <meta property="og:image">. A preview needs a full address: the API's own when
 * VITE_API_BASE_URL is one, else the website's address (VITE_SITE_URL) before the relative API; neither = no picture.
 */
export const shareImageFor = (base: string | undefined, site: string | undefined): string => {
  const api = landingApiFor(base);
  if (fullAddress(api)) return `${api}/cms/logos/favicon`;
  const origin = fullAddress(site);
  return origin ? `${origin}${api.startsWith('/') ? '' : '/'}${api}/cms/logos/favicon` : '';
};

/* Where the build puts the share picture's tags in the page's <head>. */
export const SHARE_IMAGE_MARK = '<!-- share-image -->';

/*
 * The landing page as built: its <meta name="cms-api"> set for this API base, and the share picture's tags (og:image,
 * twitter:image) in place of SHARE_IMAGE_MARK, or the mark taken out when there is no full address for it.
 */
export const withLandingApi = (html: string, base: string | undefined, site?: string): string => {
  const image = shareImageFor(base, site);
  const tags = image
    ? `<meta property="og:image" content="${attribute(image)}">\n<meta name="twitter:image" content="${attribute(image)}">`
    : '';
  return html
    .replace(/(<meta name="cms-api" content=")[^"]*(">)/, (_m, open: string, close: string) => `${open}${attribute(landingApiFor(base))}${close}`)
    .replace(SHARE_IMAGE_MARK, () => tags);
};
