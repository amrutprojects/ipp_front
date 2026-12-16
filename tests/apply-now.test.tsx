import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import landingHtml from '../public/landing.html?raw';
import App from '../src/App';
import { applyUrlIssue, URL_NEEDED, URL_TEXT } from '../src/pages/manage/cms/ApplyLinkPanel';
import type { ApplyNowSetting } from '../src/types';
import { access, CENTRE_ALL, type TestRole } from './admins';

/*
 * The website's Apply Now button: the Super Admin's tab Manage → CMS → Apply link (GET / PUT /manage/settings/apply-now), and
 * the button in the website's header and mobile menu (public/landing.html, from GET /landing's apply_now), its only one.
 */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const FORM = 'https://forms.gle/AbC123xyz';
const OFF: ApplyNowSetting = { enabled: false, url: null, updated_at: null, updated_by: null };
type Call = { method: string; url: string; body: unknown };
/* A landing page saved earlier with Register / Login header buttons: they stay stored, but neither the CMS nor the website shows them. */
const headerCta = (label: string) => ({ enabled: true, label, action: 'url', url: 'https://example.org/' + label.toLowerCase(), section: 'home' });
const LANDING = { header: { register: headerCta('Register'), login: headerCta('Login'), mobile_bar: true }, nav: [{ label: 'About', section: 'about', enabled: true }] };

function mockApi(opts: { role?: TestRole; saved?: ApplyNowSetting | null; put?: (body: unknown) => Response } = {}) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Super Admin', email: 'admin@example.com', ...access(opts.role ?? 'ADMIN') } });
    if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [] } });
    if (url.endsWith('/manage/cms/landing')) return json(200, { data: { content: LANDING, defaults: LANDING, logo: null, updated_at: null, updated_by: null } });
    if (url.endsWith('/manage/settings/apply-now')) {
      if (method === 'GET') return opts.saved === null ? json(404, { message: 'Not found' }) : json(200, { data: opts.saved ?? OFF });
      if (opts.put) return opts.put(body);
      const b = body as { enabled: boolean; url: string };
      return json(200, { data: { enabled: b.enabled, url: b.url || null, updated_at: '2026-12-15T10:30:00Z', updated_by: 'Super Admin' } });
    }
    return json(404, { message: 'not mocked' });
  });
  return calls;
}
const puts = (calls: Call[]) => calls.filter((c) => c.method === 'PUT' && c.url.endsWith('/manage/settings/apply-now'));

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
const renderSettings = () => renderAt('/manage/cms/apply');
async function card() {
  const region = await screen.findByRole('region', { name: 'Apply link' });
  await waitFor(() => expect(within(region).queryByText('Loading…')).not.toBeInTheDocument());
  return region;
}

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('the address of the Apply Now button', () => {
  it('is needed while the button is on, and must be a full https:// address', () => {
    expect(applyUrlIssue(true, '')).toBe(URL_NEEDED);
    expect(applyUrlIssue(true, '   ')).toBe(URL_NEEDED);
    expect(applyUrlIssue(false, '')).toBe('');
    for (const ok of [FORM, 'https://docs.google.com/forms/d/e/1FAIpQLSf/viewform', 'https://www.example.org/apply?x=1#a'])
      expect(applyUrlIssue(true, ` ${ok} `)).toBe('');
    for (const bad of ['http://forms.gle/x', 'forms.gle/x', 'javascript:alert(1)', 'data:text/html,x', 'https://u:p@forms.gle/x', 'https://forms.gle/a b', 'https://localhost/x'])
      expect(applyUrlIssue(true, bad)).toBe(URL_TEXT);
    expect(applyUrlIssue(true, `https://forms.gle/${'a'.repeat(2000)}`)).toBe('The address must be at most 2000 characters');
  });
});

describe('Manage → CMS → Apply link (the Super Admin’s)', () => {
  it('switches the button on with a form address, checked before it is sent', async () => {
    const calls = mockApi();
    renderSettings();
    const region = await card();
    const toggle = within(region).getByRole('switch', { name: 'Show the Apply Now button' });
    const address = within(region).getByLabelText(/^Form address/);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(within(region).getByText('Not shown on the website now.')).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(region).getByRole('button', { name: 'Save' }));
    expect(await within(region).findByText(URL_NEEDED)).toBeInTheDocument();
    await userEvent.type(address, 'http://forms.gle/AbC123xyz');
    await userEvent.click(within(region).getByRole('button', { name: 'Save' }));
    expect(await within(region).findByText(URL_TEXT)).toBeInTheDocument();
    expect(puts(calls)).toEqual([]);

    await userEvent.clear(address);
    await userEvent.type(address, `  ${FORM} `);
    await userEvent.click(within(region).getByRole('button', { name: 'Save' }));
    expect(await within(region).findByText('Saved: the Apply Now button is shown on the website.')).toBeInTheDocument();
    expect(puts(calls).map((c) => c.body)).toEqual([{ enabled: true, url: FORM }]);
    const live = within(region).getByRole('link', { name: FORM });
    expect(live).toHaveAttribute('href', FORM);
    expect(live).toHaveAttribute('target', '_blank');
    expect(live).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(region).getByText('Last changed by Super Admin, 15/12/2026, 04:00 pm.')).toBeInTheDocument();
  });

  it('switches it off and keeps the address', async () => {
    const calls = mockApi({ saved: { enabled: true, url: FORM, updated_at: '2026-12-14T05:00:00Z', updated_by: 'Super Admin' } });
    renderSettings();
    const region = await card();
    expect(within(region).getByLabelText(/^Form address/)).toHaveValue(FORM);
    await userEvent.click(within(region).getByRole('switch', { name: 'Show the Apply Now button' }));
    await userEvent.click(within(region).getByRole('button', { name: 'Save' }));
    expect(await within(region).findByText('Saved: the Apply Now button is hidden.')).toBeInTheDocument();
    expect(puts(calls).map((c) => c.body)).toEqual([{ enabled: false, url: FORM }]);
    expect(within(region).getByText('Not shown on the website now.')).toBeInTheDocument();
  });

  it('shows what the API refuses on the address box', async () => {
    mockApi({
      put: () => json(422, { message: 'Validation failed', error: { code: 'VALIDATION', details: [{ field: 'body.url', message: 'Refused by the API' }] } }),
    });
    renderSettings();
    const region = await card();
    await userEvent.click(within(region).getByRole('switch', { name: 'Show the Apply Now button' }));
    await userEvent.type(within(region).getByLabelText(/^Form address/), FORM);
    await userEvent.click(within(region).getByRole('button', { name: 'Save' }));
    expect(await within(region).findByText('Refused by the API')).toBeInTheDocument();
    expect(within(region).getByText('Please correct the highlighted field.')).toBeInTheDocument();
  });

  it('is a tab of the CMS menu, after Header & menu', async () => {
    mockApi();
    renderSettings();
    await card();
    const tabs = within(screen.getByRole('navigation', { name: 'Landing page sections' })).getAllByRole('link').map((a) => a.textContent);
    expect(tabs.slice(0, 4)).toEqual(['Site & links', 'Header & menu', 'Apply link', 'Hero']);
    expect(screen.getByRole('link', { name: 'Apply link' })).toHaveAttribute('href', '/manage/cms/apply');
  });

  it('is not shown to anyone but the Super Admin, even one who may edit the CMS', async () => {
    const calls = mockApi({ role: CENTRE_ALL });
    renderSettings();
    const nav = await screen.findByRole('navigation', { name: 'Landing page sections' });
    expect(within(nav).queryByRole('link', { name: 'Apply link' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Header & menu' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Apply link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Show the Apply Now button' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/manage/settings/apply-now'))).toBe(false);
  });

  it('says so on a server without the setting', async () => {
    mockApi({ saved: null });
    renderSettings();
    const region = await screen.findByRole('region', { name: 'Apply link' });
    expect(await within(region).findByText('This server does not have the Apply Now button yet.')).toBeInTheDocument();
    expect(within(region).queryByRole('switch')).not.toBeInTheDocument();
  });

  it('is no longer in Settings', async () => {
    const calls = mockApi();
    renderAt('/manage/settings');
    await screen.findByRole('heading', { name: 'Settings of a centre' });
    expect(screen.queryByRole('switch', { name: 'Show the Apply Now button' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/manage/settings/apply-now'))).toBe(false);
  });

  it('the Header & menu tab has no Register or Login button to set any more', async () => {
    mockApi();
    renderAt('/manage/cms/header');
    const region = await screen.findByRole('region', { name: 'Header & menu' });
    expect(within(region).queryByText('First header button')).not.toBeInTheDocument();
    expect(within(region).queryByText('Second header button')).not.toBeInTheDocument();
    expect(within(region).queryByText(/keep both buttons in a bar/)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------------------------------------- the website */

const page = new DOMParser().parseFromString(landingHtml, 'text/html');
const pageScript = [...page.querySelectorAll('script')].map((s) => s.textContent ?? '').find((t) => t.includes("'use strict'")) ?? '';

/* The website as a browser opens it, its GET /landing answering `answer`; resolves once it has drawn the answer. */
async function openWebsite(answer: Record<string, unknown>, { phone = false } = {}) {
  document.head.innerHTML = page.head.innerHTML;
  document.body.innerHTML = page.body.innerHTML;
  window.matchMedia = vi.fn().mockReturnValue({ matches: phone, addEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
  const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { data: { content: {}, courses: [], faqs: [], ...answer } }));
  new Function(pageScript)();
  await waitFor(() => expect(document.getElementById('site-footer')).not.toHaveAttribute('hidden'));
  await waitFor(() => expect(localStorage.getItem('ipp-landing-cms-v1')).not.toBeNull());
  expect(String(fetched.mock.calls[0]?.[0])).toMatch(/\/api\/v1\/ipp\/landing$/);
  return [...document.querySelectorAll<HTMLAnchorElement>('#header-cta a[data-apply-now]')];
}

describe('the website’s Apply Now button', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('is in the header while it is on, opening the form in a new tab', async () => {
    const header = await openWebsite({ apply_now: { enabled: true, url: FORM } });
    expect(header).toHaveLength(1);
    const a = header[0]!;
    expect(a.textContent?.trim()).toBe('Apply Now');
    expect(a.getAttribute('href')).toBe(FORM);
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a.getAttribute('aria-label')).toBe('Apply Now (opens in a new tab)');
    expect(a).toHaveClass('btn', 'btn-primary', 'btn-sm');
    /* Only there: not in the hero, the mobile bar or the ☰ menu (which holds the links only). */
    expect(document.querySelectorAll('a[data-apply-now]')).toHaveLength(1);
    expect(document.querySelector('#mobile-menu a[data-apply-now]')).toBeNull();
    expect(document.querySelector('#mobile-bar a[data-apply-now], .hero a[data-apply-now]')).toBeNull();
  });

  it('is the only button of the header: no Register or Login, and no bar on phones, whatever the CMS stored', async () => {
    const header = await openWebsite({ content: LANDING, apply_now: { enabled: true, url: FORM } });
    expect(header).toHaveLength(1);
    expect([...document.querySelectorAll('#header-cta a')]).toEqual(header);
    expect(document.getElementById('mobile-bar')?.innerHTML).toBe('');
    expect(document.getElementById('mobile-bar')).not.toHaveClass('on');
    expect(document.body).not.toHaveClass('has-bar');
    expect(document.querySelector('a[href="https://example.org/register"], a[href="https://example.org/login"]')).toBeNull();
  });

  it('is not there while it is off, from an API without it, or with an address that is not https://', async () => {
    for (const apply_now of [
      { enabled: false, url: null },
      undefined,
      { enabled: true, url: null },
      { enabled: true, url: 'javascript:alert(1)' },
      { enabled: true, url: 'http://forms.gle/AbC123xyz' },
      { enabled: 'true', url: FORM },
    ]) {
      localStorage.clear();
      vi.restoreAllMocks();
      const header = await openWebsite(apply_now === undefined ? { content: LANDING } : { content: LANDING, apply_now });
      expect(header).toHaveLength(0);
      /* Nor any other button in its place. */
      expect(document.querySelectorAll('#header-cta a, #mobile-bar a')).toHaveLength(0);
    }
  });
});

describe('the website’s header: one line, the menu links between the logo and Apply Now', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.classList.remove('nav-folded', 'hdr-1', 'hdr-2', 'hdr-3');
    document.body.classList.remove('menu-open');
  });
  const root = document.documentElement;
  const css = [...page.querySelectorAll('style')].map((st) => st.textContent ?? '').join('\n');
  const LINKS = ['Home', 'About Programme', 'Courses', 'Eligibility', 'Documents Required', 'Programme Benefits', 'FAQs'];
  const SITE = {
    logo: { path: '/cms/logos/logo', version: '1' },
    logo_right: { path: '/cms/logos/logo_right', version: '1' },
    apply_now: { enabled: true, url: FORM },
    courses: [{ id: 'c1', title: 'Full Stack Java', is_active: true }],
    faqs: [{ id: 'f1', question: 'Who can apply?', answer: 'Eligible youth.', is_active: true }],
  };
  const texts = (sel: string) => [...document.querySelectorAll(sel)].map((a) => a.textContent);
  const size = () => ['hdr-1', 'hdr-2', 'hdr-3'].filter((c) => root.classList.contains(c));
  /*
   * Two logos of 200 × 50, shown as high as the header's size makes them (46, 42, 38 or 34). `width(height)` is how wide the
   * page lays each out at that height; a logo laid out narrower than 200 × height / 50 is squeezed.
   */
  function logosLaidOut(width: (height: number) => number) {
    const height = () => (root.classList.contains('hdr-3') ? 34 : root.classList.contains('hdr-2') ? 38 : root.classList.contains('hdr-1') ? 42 : 46);
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(200);
    vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(50);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return this instanceof HTMLImageElement ? height() : 0;
    });
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return this instanceof HTMLImageElement ? width(height()) : 0;
    });
  }
  const relayout = () => window.dispatchEvent(new Event('resize'));

  it('puts the logo, then every menu link, then Apply Now in one line while they fit at full size', async () => {
    logosLaidOut((h) => (200 * h) / 50);
    await openWebsite(SITE);
    const row = [...document.querySelector('.header-inner')!.children].map((el) => el.id || el.className);
    expect(row).toEqual(['brand', 'nav', 'header-cta', 'nav-toggle']);
    expect(texts('#nav-list a')).toEqual(LINKS);
    expect(root).not.toHaveClass('nav-folded');
    expect(size()).toEqual([]);
    /* The ☰ button stays hidden (it shows only while the links are folded). */
    expect(css).toContain('.nav-toggle{display:none;');
    expect(css).toContain('.nav-folded .nav-toggle{display:grid}');
  });

  it('gets smaller step by step to keep the one line, and folds the links into ☰ only when even the smallest does not fit', async () => {
    /* The logos have room for 152 px each: squeezed at 46, 42 high (184, 168), whole at 38 high (152). */
    let room = 152;
    logosLaidOut((h) => Math.min(room, (200 * h) / 50));
    await openWebsite(SITE);
    expect(size()).toEqual(['hdr-2']);
    expect(root).not.toHaveClass('nav-folded');
    /* Narrower: whole at the smallest size (136 at 34 high). */
    room = 136;
    relayout();
    expect(size()).toEqual(['hdr-3']);
    expect(root).not.toHaveClass('nav-folded');
    /* Narrower still: the links go into the ☰ menu, every one of them, and the header is back to full size. */
    room = 100;
    relayout();
    expect(root).toHaveClass('nav-folded');
    expect(size()).toEqual([]);
    expect(texts('#mobile-nav a')).toEqual(LINKS);
    expect(document.querySelectorAll('#header-cta a[data-apply-now]')).toHaveLength(1);
    /* Room again: one line at full size. */
    room = 400;
    relayout();
    expect(root).not.toHaveClass('nav-folded');
    expect(size()).toEqual([]);
  });

  it('on phones always has the ☰ menu, which opens under the header with every link and closes on a link, Escape or the backdrop', async () => {
    await openWebsite(SITE, { phone: true });
    expect(root).toHaveClass('nav-folded');
    const toggle = document.querySelector<HTMLButtonElement>('.nav-toggle')!;
    const menu = document.getElementById('mobile-menu')!;
    expect(menu.closest('.site-header')).not.toBeNull();
    expect(texts('#mobile-nav a')).toEqual(LINKS);

    toggle.click();
    expect(menu).toHaveClass('open');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-label', 'Close menu');
    expect(document.body).toHaveClass('menu-open');
    menu.querySelector<HTMLAnchorElement>('a[href="#eligibility"]')!.click();
    expect(menu).not.toHaveClass('open');
    expect(document.body).not.toHaveClass('menu-open');

    toggle.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(menu).not.toHaveClass('open');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    toggle.click();
    document.querySelector<HTMLElement>('.menu-backdrop')!.click();
    expect(menu).not.toHaveClass('open');
  });

  it('keeps the title whole and the links between the logo and Apply Now', () => {
    /* The title never shrinks below its text: the logos give way instead. */
    expect(css).toContain('.site-header .brand-text{min-width:min-content}');
    expect(css).toContain('.site-header .brand-logo,.site-header .brand-logo-r{flex:0 1 auto;min-width:40px}');
    /* The links fill the room between the title and Apply Now, centred in it, on one line. */
    expect(css).toContain('.site-header .nav{flex:1 0 auto}');
    expect(css).toContain('.site-header .nav ul{justify-content:center}');
    expect(css).toMatch(/\.nav a\{[^}]*white-space:nowrap/);
    expect(css).not.toContain('nav-below');
  });
});
