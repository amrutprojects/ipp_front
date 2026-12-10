import { useEffect, useState } from 'react';
import { api, apiUrl } from './api';

/*
 * The header of every signed-in page and of the portal's sign-in pages: a title, a by-line (English and Marathi), a logo on
 * the left and one on the right, set in Manage → CMS → Signed-in header (GET /app-header). Asked once per page load and
 * shared; the CMS page passes a saved change on at once. Until the answer comes (or when it fails) the built-in texts and
 * the Sumago logo are shown, so a header is never empty.
 */
export interface HeaderLogo {
  path: string;
  version: string;
}
export interface AppHeader {
  title: string;
  byline_en: string;
  byline_mr: string;
  logos: { left: HeaderLogo | null; right: HeaderLogo | null };
  /* The browser tab's icon of the whole application (Manage → CMS); null = the built-in one. */
  favicon: HeaderLogo | null;
}
export const DEFAULT_APP_HEADER: AppHeader = {
  title: '3 MONTH INTERNSHIP PLACEMENT PROGRAM',
  byline_en: 'by Sumago Infotech Pvt. Ltd.',
  byline_mr: 'सुमागो इन्फोटेक प्रा. लि. द्वारे',
  logos: { left: null, right: null },
  favicon: null,
};

let kept: AppHeader | null = null;
let asked: Promise<void> | null = null;
const listeners = new Set<(h: AppHeader) => void>();

const isLogo = (v: unknown): v is HeaderLogo =>
  !!v && typeof v === 'object' && typeof (v as HeaderLogo).path === 'string' && typeof (v as HeaderLogo).version === 'string';
const text = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

/* A partial or odd answer never breaks a header: what is missing is the built-in value. */
function readHeader(d: unknown): AppHeader {
  const v = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
  const logos = (v.logos && typeof v.logos === 'object' ? v.logos : {}) as Record<string, unknown>;
  return {
    title: text(v.title, '') || DEFAULT_APP_HEADER.title,
    byline_en: text(v.byline_en, DEFAULT_APP_HEADER.byline_en),
    byline_mr: text(v.byline_mr, DEFAULT_APP_HEADER.byline_mr),
    logos: {
      left: isLogo(logos.left) ? logos.left : null,
      right: isLogo(logos.right) ? logos.right : null,
    },
    favicon: isLogo(v.favicon) ? v.favicon : null,
  };
}

/* The icons of index.html, put back when the CMS favicon is removed. */
let builtInIcons: HTMLLinkElement[] | null = null;
/* The browser tab's icon: the one uploaded in the CMS, else the built-in ones. */
function applyFavicon(favicon: HeaderLogo | null) {
  if (typeof document === 'undefined') return;
  const head = document.head;
  builtInIcons ??= [...head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')];
  head.querySelectorAll('link[data-cms-favicon]').forEach((l) => l.remove());
  if (favicon) {
    builtInIcons.forEach((l) => l.remove());
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = logoSrc(favicon);
    link.dataset.cmsFavicon = '';
    head.appendChild(link);
  } else builtInIcons.forEach((l) => l.isConnected || head.appendChild(l));
}

/* Shows a header saved in the CMS everywhere on this page at once; the browser tab is named by its title too. */
export function showAppHeader(h: unknown) {
  const before = kept?.title ?? DEFAULT_APP_HEADER.title;
  kept = readHeader(h);
  if (typeof document !== 'undefined' && document.title === before) document.title = kept.title;
  applyFavicon(kept.favicon);
  for (const tell of listeners) tell(kept);
}

function load() {
  asked ??= api<AppHeader>('/app-header')
    .then((r) => showAppHeader(r.data))
    .catch(() => undefined);
  return asked;
}

export function useAppHeader(): AppHeader {
  const [header, setHeader] = useState<AppHeader>(() => kept ?? DEFAULT_APP_HEADER);
  useEffect(() => {
    let live = true;
    const show = (h: AppHeader) => {
      if (live) setHeader(h);
    };
    listeners.add(show);
    if (kept) show(kept);
    else void load();
    return () => {
      live = false;
      listeners.delete(show);
    };
  }, []);
  return header;
}

/* Where an image of the headers loads from (its version in the address, so a new image is never an old cached one). */
export const logoSrc = (logo: HeaderLogo) => apiUrl(`${logo.path}?v=${encodeURIComponent(logo.version)}`);

/* For tests: forget what was asked. */
export function resetAppHeader() {
  kept = null;
  asked = null;
  applyFavicon(null);
}
