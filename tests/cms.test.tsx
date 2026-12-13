import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { resetAppHeader } from '../src/appHeader';
import type { CmsCourse, CmsFaq, Doc } from '../src/pages/manage/cms/cmsTypes';
import { access, type TestRole } from './admins';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const cta = (label: string, action: string) => ({ enabled: true, label, action, url: '', section: 'home' });
const CONTENT: Doc = {
  links: { register_url: 'https://ipp.sumago.ai/register', login_url: 'https://ipp.sumago.ai/login', landing_url: 'https://landing.example.test/' },
  branding: { logo_alt: 'Logo', title_line1: '3 MONTH INTERNSHIP', title_line2: '& PLACEMENT PROGRAM', show_title_with_logo: true },
  hero: {
    badge_tag: '100% FREE',
    title_line1: '3 MONTH INTERNSHIP',
    paragraphs: ['First paragraph'],
    primary: cta('Register Now', 'register'),
    secondary: cta('Login', 'login'),
    stats: [{ icon: 'gift', value: '100%', label: 'FREE Training', enabled: true }],
  },
  courses: { enabled: true, eyebrow: 'Courses', title: 'Choose Your Career Path', subtitle: '', button_label: 'Register Now', closed_label: 'Closed', note: '' },
  faqs: { enabled: true, eyebrow: 'FAQs', title: 'Frequently Asked Questions', subtitle: '' },
};
const course = (over: Partial<CmsCourse>): CmsCourse => ({
  id: 'c1',
  title: 'Certification Course in Cyber Security',
  short_title: 'Cyber Security',
  description: 'Learn security.',
  icon: 'shield',
  tags: ['Network Security'],
  registration_open: true,
  display_order: 10,
  is_active: true,
  updated_at: '2026-11-27T10:00:00Z',
  ...over,
});
const COURSES = [course({}), course({ id: 'c2', title: 'Certification Course in Cyber Defence', short_title: null, is_active: false, display_order: 20 })];
const FAQS: CmsFaq[] = [
  { id: 'f1', question: 'Which courses are available?', answer: 'Training is available in:', answer_kind: 'COURSES', display_order: 10, is_active: true, updated_at: '' },
  { id: 'f2', question: 'Is the programme free?', answer: 'Yes.', answer_kind: 'TEXT', display_order: 20, is_active: true, updated_at: '' },
];

const HEADER_TEXTS = { title: '3 MONTH INTERNSHIP PLACEMENT PROGRAM', byline_en: 'by Sumago Infotech Pvt. Ltd.', byline_mr: 'सुमागो इन्फोटेक प्रा. लि. द्वारे' };
const APP_HEADER = { ...HEADER_TEXTS, defaults: HEADER_TEXTS, logos: { left: null, right: null }, updated_at: null, updated_by: null };

const PORTAL_LINKS = { register_url: 'https://testipp.example.test/register', login_url: 'https://testipp.example.test/login' };

interface Opts {
  role?: TestRole;
  write?: (method: string, path: string, body: unknown) => Response | undefined;
}
function mockApi(opts: Opts = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://x');
    const path = url.pathname.replace(/^.*\/edp/, '');
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access(opts.role ?? 'ADMIN') } });
    if (method !== 'GET') {
      const answer = opts.write?.(method, path, body);
      if (answer) return answer;
      if (path === '/manage/cms/landing')
        return json(200, { message: 'Landing page saved', data: { content: (body as { content: Doc }).content, defaults: CONTENT, logo: null, updated_at: '2026-11-27T11:00:00Z', updated_by: 'Program Auditor' } });
      if (path.startsWith('/manage/cms/courses/')) return json(200, { data: { ...COURSES.find((c) => path.endsWith(c.id)), ...(body as object) } });
      if (path === '/manage/cms/app-header')
        return json(200, { data: { ...APP_HEADER, ...(body as object), updated_at: '2026-12-10T10:00:00Z', updated_by: 'Program Auditor' } });
      const slot = /^\/manage\/cms\/logos\/(\w+)$/.exec(path)?.[1];
      if (slot && method === 'PUT')
        return json(200, { data: { mime_type: 'image/png', size_bytes: 2048, version: `v-${slot}`, updated_at: '', path: `/cms/logos/${slot}` } });
      return json(method === 'POST' ? 201 : 200, { data: {} });
    }
    if (path === '/manage/cms/landing')
      return json(200, { data: { content: CONTENT, defaults: CONTENT, portal_links: PORTAL_LINKS, logo: null, updated_at: null, updated_by: null } });
    if (path === '/manage/cms/courses') return json(200, { data: COURSES });
    if (path === '/manage/cms/app-header') return json(200, { data: APP_HEADER });
    if (path === '/app-header') return json(200, { data: { title: APP_HEADER.title, byline_en: APP_HEADER.byline_en, byline_mr: '', logos: { left: null, right: null } } });
    if (path === '/manage/cms/faqs') return json(200, { data: FAQS });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}
const writes = (calls: ReturnType<typeof mockApi>) => calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.path, c.body]);
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetAppHeader();
});

describe('Manage → CMS → Signed-in header', () => {
  it('saves the title and the line under it; the panel header shows them at once', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/app-header');
    const banner = await screen.findByRole('banner');
    const title = await screen.findByLabelText(/^Title/);
    expect(title).toHaveValue('3 MONTH INTERNSHIP PLACEMENT PROGRAM');
    expect(screen.getByRole('button', { name: 'Save header' })).toBeDisabled();
    await userEvent.clear(title);
    await userEvent.type(title, 'IPP PORTAL');
    const byline = screen.getByLabelText('Line under the title (English)');
    await userEvent.clear(byline);
    await userEvent.type(byline, 'by Sarthi');
    await userEvent.click(screen.getByRole('button', { name: 'Save header' }));
    expect(await screen.findByText('Header saved: every page shows it at once.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      ['PUT', '/manage/cms/app-header', { title: 'IPP PORTAL', byline_en: 'by Sarthi', byline_mr: 'सुमागो इन्फोटेक प्रा. लि. द्वारे' }],
    ]);
    expect(within(banner).getByRole('heading', { name: 'IPP PORTAL' })).toBeInTheDocument();
    expect(within(banner).getByText('by Sarthi')).toBeInTheDocument();
  });

  it('uploads a logo on the right of the title: the header shows it beside the title', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/app-header');
    const banner = await screen.findByRole('banner');
    expect(await screen.findByText('No logo: nothing is shown on the right of the title.')).toBeInTheDocument();
    /* Only the built-in logo on the left. */
    expect(banner.querySelectorAll('.brand-mark img')).toHaveLength(1);
    await userEvent.upload(screen.getByLabelText('Logo on the right image'), new File(['png'], 'right.png', { type: 'image/png' }));
    await userEvent.click(within(screen.getByRole('group', { name: 'Logo on the right' })).getByRole('button', { name: 'Upload logo' }));
    expect(await screen.findByText('Logo on the right saved: every page shows it at once.')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.path)).toEqual(['/manage/cms/logos/app_right']);
    const logos = [...banner.querySelectorAll('.brand-mark img')].map((i) => i.getAttribute('src'));
    expect(logos).toEqual(['/sumago-logo.svg', expect.stringMatching(/\/cms\/logos\/app_right\?v=v-app_right$/)]);
  });

  it('a favicon for the whole application: uploaded in either tab, the browser tab shows it at once', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/app-header');
    const card = await screen.findByRole('group', { name: 'Favicon' });
    expect(within(card).getByText('No favicon of its own: the built-in icons are shown.')).toBeInTheDocument();
    await userEvent.upload(within(card).getByLabelText('Favicon image'), new File(['ico'], 'favicon.ico', { type: 'image/x-icon' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Upload logo' }));
    expect(await screen.findByText('Favicon saved: the website, the panel and the portal show it in the browser tab.')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.path)).toEqual(['/manage/cms/logos/favicon']);
    const icon = document.head.querySelector('link[data-cms-favicon]');
    expect(icon?.getAttribute('href')).toMatch(/\/cms\/logos\/favicon\?v=v-favicon$/);

    /* The same favicon is offered under Site & links. */
    await userEvent.click(screen.getByRole('link', { name: 'Site & links' }));
    expect(await screen.findByRole('group', { name: 'Favicon' })).toBeInTheDocument();
  });

  it('the website has a logo on the left and one on the right (Site & links)', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/site');
    expect(await screen.findByRole('group', { name: 'Logo on the left' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Logo on the right' })).toBeInTheDocument();
    await userEvent.upload(screen.getByLabelText('Logo on the right image'), new File(['png'], 'right.png', { type: 'image/png' }));
    const right = screen.getByRole('group', { name: 'Logo on the right' });
    await userEvent.click(within(right).getByRole('button', { name: 'Upload logo' }));
    expect(await screen.findByText('Logo on the right saved. The landing page shows it within a minute.')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.path)).toEqual(['/manage/cms/logos/website_right']);
  });
});

describe('Manage → CMS', () => {
  it('is in the panel menu and saves the texts of every tab together', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/hero');
    expect(await screen.findByRole('link', { name: 'CMS' })).toHaveAttribute('href', '/manage/cms');
    const title = await screen.findByLabelText('Title, first line');
    expect(title).toHaveValue('3 MONTH INTERNSHIP');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(screen.getByText('Not saved yet: the page uses its default texts')).toBeInTheDocument();

    await userEvent.clear(title);
    await userEvent.type(title, 'NEW TITLE');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hero (unsaved changes)' })).toBeInTheDocument();

    /* Another tab keeps the change; both are sent together. */
    await userEvent.click(screen.getByRole('link', { name: 'Site & links' }));
    const second = await screen.findByLabelText('Second line');
    await userEvent.clear(second);
    await userEvent.type(second, 'PROGRAMME');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Landing page saved. The page shows the changes within a minute.')).toBeInTheDocument();
    const [put] = writes(calls);
    expect(put?.[0]).toBe('PUT');
    expect(put?.[1]).toBe('/manage/cms/landing');
    const sent = (put?.[2] as { content: Doc }).content as { hero: Doc; branding: Doc };
    expect(sent.hero.title_line1).toBe('NEW TITLE');
    expect(sent.branding.title_line2).toBe('PROGRAMME');
    expect(screen.getByRole('link', { name: 'Preview the page ↗' })).toHaveAttribute('href', 'https://landing.example.test/');
  });

  it('has no portal addresses to edit; saving keeps the ones stored', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/site');
    expect(await screen.findByLabelText('First line')).toBeInTheDocument();
    expect(screen.queryByText('Portal addresses')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Registration page')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Login page')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Address of the landing page')).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Second line'), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Landing page saved. The page shows the changes within a minute.');
    const sent = (writes(calls)[0]?.[2] as { content: Doc }).content;
    expect(sent.links).toEqual(CONTENT.links);
  });

  it('shows what the API refuses at its box and marks the tab', async () => {
    mockApi({
      write: (_method, path) =>
        path === '/manage/cms/landing'
          ? json(422, {
              message: 'Validation failed',
              error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.content.hero.primary.label', message: 'Button text is required' }] },
            })
          : undefined,
    });
    renderAt('/manage/cms/hero');
    const label = (await screen.findAllByLabelText('Button text'))[0]!;
    await userEvent.clear(label);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Not saved: please correct the highlighted boxes on Hero.')).toBeInTheDocument();
    expect(screen.getByText('Button text is required')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hero (needs a correction)' })).toBeInTheDocument();
  });

  it('lists the courses with view, edit, active / inactive, registration and delete', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/courses');
    const cyber = await screen.findByRole('row', { name: /Certification Course in Cyber Security/ });
    expect(within(cyber).getByText('Open')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Cyber Defence/ })).getByText('Inactive')).toBeInTheDocument();

    await userEvent.click(within(cyber).getByRole('button', { name: 'Make Certification Course in Cyber Security inactive' }));
    expect(await screen.findByText('Course Certification Course in Cyber Security set to Inactive.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close registration for Certification Course in Cyber Security' }));
    await waitFor(() =>
      expect(writes(calls)).toEqual([
        ['PATCH', '/manage/cms/courses/c1', { is_active: false }],
        ['PATCH', '/manage/cms/courses/c1', { registration_open: false }],
      ]),
    );

    await userEvent.click(screen.getByRole('button', { name: 'View Certification Course in Cyber Defence' }));
    const view = screen.getByRole('dialog', { name: 'Certification Course in Cyber Defence' });
    expect(within(view).getByText('Shown in lists as')).toBeInTheDocument();
    await userEvent.click(within(view).getByText('Close', { selector: 'button' }));

    await userEvent.click(screen.getByRole('button', { name: 'Edit Certification Course in Cyber Defence' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit Certification Course in Cyber Defence' });
    const tags = within(dialog).getByLabelText('Technologies (chips)');
    await userEvent.clear(tags);
    await userEvent.type(tags, 'Firewalls, firewalls,  SOC ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes(calls)[2]).toEqual(['PATCH', '/manage/cms/courses/c2', { tags: ['Firewalls', 'SOC'] }]));

    await userEvent.click(screen.getByRole('button', { name: 'Delete Certification Course in Cyber Defence' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Delete Certification Course in Cyber Defence?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(writes(calls)[3]).toEqual(['DELETE', '/manage/cms/courses/c2', undefined]));
  });

  it('lists the FAQs; a written answer is required, the list of courses needs none', async () => {
    const calls = mockApi();
    renderAt('/manage/cms/faqs');
    const listing = await screen.findByRole('row', { name: /Which courses are available\?/ });
    expect(within(listing).getByText('List of active courses')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '+ Add question' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a question' });
    await userEvent.type(within(dialog).getByLabelText(/^Question/), 'Who teaches?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Answer is required')).toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: /^Answer/ }), 'COURSES');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(writes(calls)).toEqual([['POST', '/manage/cms/faqs', { question: 'Who teaches?', answer_kind: 'COURSES', answer: '', is_active: true }]]),
    );
  });

  it('is read-only for a VIEWER', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage/cms/courses');
    expect(await screen.findByText('View only: your account can see the landing page content but not change it.')).toBeInTheDocument();
    expect(await screen.findByRole('row', { name: /Cyber Security/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Add course' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete / })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toBeDisabled();
  });
});
