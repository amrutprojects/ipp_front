import indexHtml from '../index.html?raw';
import landingHtml from '../public/landing.html?raw';
import { landingApiFor, SHARE_IMAGE_MARK, shareImageFor, withLandingApi } from '../src/landingApi';

/*
 * The site's home page is the public landing page (public/landing.html, content from Manage → CMS). "/" opens it before
 * the portal loads; every other address stays the portal.
 */
const homeScript = /<script>\s*(if \(location\.pathname === '\/'\)[^<]*)<\/script>/.exec(indexHtml)?.[1] ?? '';
const run = (pathname: string, search = '', hash = '') => {
  const replace = vi.fn();
  new Function('location', homeScript)({ pathname, search, hash, replace });
  return replace;
};

describe('the home page', () => {
  it('opens the landing page from "/", keeping the query and the anchor', () => {
    expect(homeScript).not.toBe('');
    expect(run('/', '?utm=sms', '#courses')).toHaveBeenCalledWith('/landing.html?utm=sms#courses');
  });

  it('leaves every portal address alone', () => {
    for (const path of ['/login', '/register', '/manage', '/manage/cms', '/landing.html']) expect(run(path)).not.toHaveBeenCalled();
  });

  it("is the landing page that reads its own server's CMS and links to that server's portal", () => {
    expect(landingHtml).toContain('<meta name="cms-api" content="/api/v1/ipp">');
    expect(landingHtml).toContain("register_url: portalPage('/register')");
    expect(landingHtml).toContain("login_url: portalPage('/login')");
    /* No server is written into the page: production, test and a developer's machine each lead to themselves. */
    expect(landingHtml).not.toMatch(/https?:\/\/[a-z0-9.-]*sumago\.ai/i);
    /* Shown as "/" again once it has opened. */
    expect(landingHtml).toContain("location.pathname === '/landing.html'");
    expect(landingHtml).not.toMatch(/sarthi/i);
    expect(landingHtml).not.toContain('Employment is not guaranteed');
  });
});

describe("the landing page's API (written by npm run build)", () => {
  it("is the portal's API base (VITE_API_BASE_URL) + /ipp, relative by default", () => {
    expect(landingApiFor(undefined)).toBe('/api/v1/ipp');
    expect(landingApiFor('  ')).toBe('/api/v1/ipp');
    expect(landingApiFor('/api/v1/')).toBe('/api/v1/ipp');
    expect(landingApiFor('https://ippapi.example.test/api/v1')).toBe('https://ippapi.example.test/api/v1/ipp');
  });

  it('is set in the meta of the page, escaped, and nothing else changes', () => {
    const built = withLandingApi(landingHtml, '/api/v1/');
    expect(built).toContain('<meta name="cms-api" content="/api/v1/ipp">');
    expect(built).toBe(landingHtml.replace(SHARE_IMAGE_MARK, ''));
    const full = withLandingApi(landingHtml, 'https://ippapi.example.test/api/v1');
    expect(full).toContain('<meta name="cms-api" content="https://ippapi.example.test/api/v1/ipp">');
    expect(withLandingApi(landingHtml, 'https://x.test/a"b<c>&$1')).toContain('content="https://x.test/a&quot;b&lt;c&gt;&amp;$1/ipp"');
  });
});

describe('the picture of a shared link (og:image, written by npm run build)', () => {
  it("is the CMS favicon's fixed address, in full", () => {
    expect(shareImageFor('https://ippapi.example.test/api/v1', undefined)).toBe('https://ippapi.example.test/api/v1/ipp/cms/logos/favicon');
    /* A relative API is the website's own: the website's address goes before it. */
    expect(shareImageFor('/api/v1', 'https://ipp.example.test/')).toBe('https://ipp.example.test/api/v1/ipp/cms/logos/favicon');
    expect(shareImageFor(undefined, ' https://ipp.example.test ')).toBe('https://ipp.example.test/api/v1/ipp/cms/logos/favicon');
    expect(shareImageFor('api/v1', 'https://ipp.example.test')).toBe('https://ipp.example.test/api/v1/ipp/cms/logos/favicon');
    /* No full address to write: no picture. */
    expect(shareImageFor('/api/v1', undefined)).toBe('');
    expect(shareImageFor('/api/v1', '')).toBe('');
    expect(shareImageFor('/api/v1', 'ipp.example.test')).toBe('');
    expect(shareImageFor('/api/v1', 'javascript:alert(1)')).toBe('');
  });

  it('is named in the head as og:image and twitter:image in place of the mark, escaped', () => {
    expect(landingHtml.split(SHARE_IMAGE_MARK)).toHaveLength(2);
    const built = withLandingApi(landingHtml, '/api/v1', 'https://ipp.example.test');
    const image = 'https://ipp.example.test/api/v1/ipp/cms/logos/favicon';
    expect(built).toContain(`<meta property="og:image" content="${image}">\n<meta name="twitter:image" content="${image}">`);
    expect(built).not.toContain(SHARE_IMAGE_MARK);
    expect(built.indexOf('og:image')).toBeLessThan(built.indexOf('</head>'));
    expect(withLandingApi(landingHtml, 'https://x.test/a"b')).toContain('<meta property="og:image" content="https://x.test/a&quot;b/ipp/cms/logos/favicon">');
  });

  it('is left out, with its mark, when there is no full address', () => {
    const built = withLandingApi(landingHtml, '/api/v1');
    expect(built).not.toContain('property="og:image"');
    expect(built).not.toContain('twitter:image" content');
    expect(built).not.toContain(SHARE_IMAGE_MARK);
  });
});
