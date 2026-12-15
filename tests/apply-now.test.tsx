import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import landingHtml from '../public/landing.html?raw';
import App from '../src/App';
import { applyUrlIssue, URL_NEEDED, URL_TEXT } from '../src/pages/manage/ApplyNowSettings';
import type { ApplyNowSetting } from '../src/types';
import { access, CENTRE_ALL, type TestRole } from './admins';

/*
 * The website's Apply Now button: the Super Admin's card in Settings (GET / PUT /manage/settings/apply-now), and the button
 * in the website's header and mobile menu (public/landing.html, from GET /landing's apply_now).
 */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const FORM = 'https://forms.gle/AbC123xyz';
const OFF: ApplyNowSetting = { enabled: false, url: null, updated_at: null, updated_by: null };
type Call = { method: string; url: string; body: unknown };

function mockApi(opts: { role?: TestRole; saved?: ApplyNowSetting | null; put?: (body: unknown) => Response } = {}) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Super Admin', email: 'admin@example.com', ...access(opts.role ?? 'ADMIN') } });
    if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [] } });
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

const renderSettings = () =>
  render(
    <MemoryRouter initialEntries={['/manage/settings']}>
      <App />
    </MemoryRouter>,
  );
async function card() {
  const region = await screen.findByRole('region', { name: 'Apply Now button (website)' });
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

describe('the Super Admin’s Apply Now card (Settings)', () => {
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

  it('is not shown to anyone but the Super Admin, nor by an API without it', async () => {
    const calls = mockApi({ role: CENTRE_ALL });
    renderSettings();
    await screen.findByRole('heading', { name: 'Settings of a centre' });
    expect(screen.queryByRole('region', { name: 'Apply Now button (website)' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/manage/settings/apply-now'))).toBe(false);
    vi.restoreAllMocks();

    mockApi({ saved: null });
    const { unmount } = renderSettings();
    await screen.findByRole('heading', { name: 'Settings of a centre' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Apply Now button (website)' })).not.toBeInTheDocument());
    unmount();
  });
});

/* ------------------------------------------------------------------------------------------------- the website */

const page = new DOMParser().parseFromString(landingHtml, 'text/html');
const pageScript = [...page.querySelectorAll('script')].map((s) => s.textContent ?? '').find((t) => t.includes("'use strict'")) ?? '';

/* The website as a browser opens it, its GET /landing answering `answer`; resolves once it has drawn the answer. */
async function openWebsite(answer: Record<string, unknown>) {
  document.head.innerHTML = page.head.innerHTML;
  document.body.innerHTML = page.body.innerHTML;
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
  const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { data: { content: {}, courses: [], faqs: [], ...answer } }));
  new Function(pageScript)();
  await waitFor(() => expect(document.getElementById('site-footer')).not.toHaveAttribute('hidden'));
  await waitFor(() => expect(localStorage.getItem('ipp-landing-cms-v1')).not.toBeNull());
  expect(String(fetched.mock.calls[0]?.[0])).toMatch(/\/api\/v1\/ipp\/landing$/);
  const buttons = (id: string) => [...document.querySelectorAll<HTMLAnchorElement>(`#${id} a[data-apply-now]`)];
  return { header: buttons('header-cta'), menu: buttons('mobile-menu-cta') };
}

describe('the website’s Apply Now button', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('is in the header and the mobile menu while it is on, opening the form in a new tab', async () => {
    const { header, menu } = await openWebsite({ apply_now: { enabled: true, url: FORM } });
    expect(header).toHaveLength(1);
    expect(menu).toHaveLength(1);
    for (const a of [...header, ...menu]) {
      expect(a.textContent?.trim()).toBe('Apply Now');
      expect(a.getAttribute('href')).toBe(FORM);
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
      expect(a.getAttribute('aria-label')).toBe('Apply Now (opens in a new tab)');
    }
    expect(header[0]).toHaveClass('btn', 'btn-primary', 'btn-sm');
    /* Not in the hero or the mobile bar. */
    expect(document.querySelectorAll('a[data-apply-now]')).toHaveLength(2);
    expect(document.querySelector('#mobile-bar a[data-apply-now], .hero a[data-apply-now]')).toBeNull();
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
      const { header, menu } = await openWebsite(apply_now === undefined ? {} : { apply_now });
      expect([header.length, menu.length]).toEqual([0, 0]);
    }
  });
});
