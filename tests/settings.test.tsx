import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { DEFAULT_SUPPORT_MESSAGE, SupportMessage } from '../src/components/SupportMessage';
import type { BatchSettings, HelpSettings, SupportSettings, WelcomeSettings } from '../src/types';
import { helpIssues, supportIssues, welcomeIssues } from '../src/validation';
import { access, type TestRole } from './admins';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const VIEW_ONLY = 'Your account can only view. Ask an administrator to make this change.';

const SETTINGS: SupportSettings = {
  message: 'For help write to {email} or call {mobile}.',
  email: 'help@example.com',
  mobile: '+91 90000 00000',
  updated_at: '2026-10-27T09:00:00Z',
  updated_by: 'Program Admin',
};
const WELCOME: WelcomeSettings = {
  enabled: true,
  title: 'Congratulations, your account is created',
  message: 'Your mobile number is verified. Fill in the form in three steps.',
  button_label: 'Start my form',
  updated_at: null,
  updated_by: null,
};
const HELP: HelpSettings = {
  enabled: true,
  title: 'Need help?',
  intro: 'The programme office answers between 10 am and 6 pm.',
  fields: [
    { label: 'Contact Number', value: '9000000001' },
    { label: 'Email ID', value: 'help@example.com' },
  ],
  updated_at: null,
  updated_by: null,
};
const BATCH: BatchSettings = { size: 30, updated_at: '2026-11-25T09:00:00Z', updated_by: 'Program Admin' };
/* The settings rows the page loads, one per section. */
const SAVED: Record<string, unknown> = { batch: BATCH, support: SETTINGS, welcome: WELCOME, help: HELP };
/* The user's centres (GET /manage/settings/batch-sizes); the second has a batch size and support line of its own. */
const CENTRES = [
  { centre_id: 'c1', name: 'Baramati Centre', size: 30 },
  { centre_id: 'c2', name: 'Nashik Centre', size: 25 },
];
const OTHER: Record<string, unknown> = {
  batch: { size: 25, updated_at: null, updated_by: null },
  support: { message: 'Nashik office: write to {email}.', email: 'nashik@example.com', mobile: null, updated_at: null, updated_by: null },
};

function mockApi(opts: { role?: TestRole; put?: (body: unknown) => Response; putRow?: keyof typeof SAVED } = {}) {
  const role = opts.role ?? 'ADMIN';
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Program Admin', email: 'admin@example.com', ...access(role) } });
    if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: CENTRES } });
    const [, centre, row] = /\/manage\/centres\/([^/]+)\/settings\/(batch|support|welcome|help)$/.exec(url) ?? [];
    if (row && method === 'GET') return json(200, { data: centre === 'c2' ? (OTHER[row] ?? SAVED[row]) : SAVED[row] });
    if (row && method === 'PUT') {
      if (opts.put && row === (opts.putRow ?? 'support')) return opts.put(body);
      if (role !== 'ADMIN') return json(403, { message: VIEW_ONLY });
      return json(200, { data: { ...(body as object), updated_at: '2026-10-28T10:00:00Z', updated_by: 'Program Admin' } });
    }
    return json(404, { message: 'not mocked' });
  });
  return calls;
}

/* Each setting is its own section on the page (loaded on its own), so every query says which one it is about. */
async function section(name: string) {
  const region = await screen.findByRole('region', { name });
  await waitFor(() => expect(within(region).queryByText('Loading…')).not.toBeInTheDocument());
  return region;
}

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
  sessionStorage.clear();
});

describe('SupportMessage', () => {
  it('turns {email} and {mobile} into mailto: and tel: links', () => {
    const { container } = render(<SupportMessage support={{ message: DEFAULT_SUPPORT_MESSAGE, email: 'a@b.in', mobile: '+91 (90) 000-00000' }} />);
    expect(container).toHaveTextContent(
      'If you have any query related to your registration, you can contact us on email ID a@b.in or mobile number +91 (90) 000-00000.',
    );
    expect(screen.getByRole('link', { name: 'a@b.in' })).toHaveAttribute('href', 'mailto:a@b.in');
    expect(screen.getByRole('link', { name: '+91 (90) 000-00000' })).toHaveAttribute('href', 'tel:+919000000000');
  });

  it('shows a message without placeholders, then the contacts that are set', () => {
    const { container } = render(<SupportMessage support={{ message: 'Ask the office.', email: 'a@b.in', mobile: '9876543210' }} />);
    expect(container).toHaveTextContent('Ask the office. Email: a@b.in, Mobile: 9876543210');
    expect(screen.getByRole('link', { name: 'a@b.in' })).toHaveAttribute('href', 'mailto:a@b.in');
    expect(screen.getByRole('link', { name: '9876543210' })).toHaveAttribute('href', 'tel:9876543210');
  });

  it('shows the message alone when no contact is set, and nothing for an empty message', () => {
    const a = render(<SupportMessage support={{ message: 'Ask the office.', email: null, mobile: null }} />);
    expect(a.container).toHaveTextContent(/^Ask the office\.$/);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    a.unmount();
    const b = render(<SupportMessage support={{ message: '   ', email: 'a@b.in', mobile: '9876543210' }} />);
    expect(b.container).toBeEmptyDOMElement();
  });

  it('never renders the message as HTML', () => {
    const { container } = render(<SupportMessage support={{ message: '<b>bold</b> {email}', email: 'a@b.in', mobile: null }} />);
    expect(container.querySelector('b')).toBeNull();
    expect(container).toHaveTextContent('<b>bold</b> a@b.in');
  });
});

describe('supportIssues', () => {
  it('mirrors the API rules', () => {
    expect(supportIssues({ message: 'short', email: '', mobile: '' })).toEqual({ message: 'Message must be 10–500 characters' });
    expect(supportIssues({ message: '', email: '', mobile: '' })).toEqual({ message: 'Message is required' });
    expect(supportIssues({ message: 'Write to {email} or call {mobile}', email: '', mobile: '' })).toEqual({
      email: 'Email is required because the message uses {email}',
      mobile: 'Mobile is required because the message uses {mobile}',
    });
    expect(supportIssues({ message: 'Ask the office please.', email: 'nope@', mobile: '12' })).toEqual({
      email: 'Enter a valid email address',
      mobile: 'Enter a valid mobile number',
    });
    expect(supportIssues({ message: 'Ask the office please.', email: '', mobile: '+91 (90) 000-00000' })).toEqual({});
  });
});

describe('welcomeIssues and helpIssues', () => {
  it('mirror the API rules for the welcome message', () => {
    expect(welcomeIssues({ enabled: true, title: '', message: '', button_label: '' })).toEqual({
      title: 'Title is required',
      message: 'Message is required',
    });
    expect(welcomeIssues({ enabled: true, title: 'Hi', message: 'too short', button_label: 'x'.repeat(61) })).toEqual({
      title: 'Title must be 3–120 characters',
      message: 'Message must be 10–1000 characters',
      button_label: 'Button label must be at most 60 characters',
    });
    expect(welcomeIssues({ enabled: true, title: 'Congratulations!', message: 'Your account is ready.', button_label: '' })).toEqual({});
  });

  it('mirror the API rules for the Help button, naming the line that is wrong', () => {
    const rows = (...f: { label: string; value: string }[]) => ({ enabled: true, title: 'Need help?', intro: '', fields: f });
    expect(helpIssues(rows())).toEqual({ fields: 'Add at least one contact detail to show in the Help panel' });
    expect(helpIssues(rows({ label: 'Contact Number', value: '' }, { label: '', value: 'a@b.in' }))).toEqual({
      'fields.0.value': 'Value is required when a field name is given',
      'fields.1.label': 'Field name is required when a value is given',
      fields: 'Add at least one contact detail to show in the Help panel',
    });
    /* Switched off: the lines may be left blank, the content is simply not shown. */
    expect(helpIssues({ ...rows(), enabled: false })).toEqual({});
    expect(helpIssues(rows({ label: 'Email ID', value: 'a@b.in' }, { label: '', value: '' }))).toEqual({});
  });
});

describe('Settings (tracking panel)', () => {
  it('is linked from the nav and shows only the batch size: the other centre settings are not edited here', async () => {
    const calls = mockApi();
    renderAt('/manage/settings');
    const batch = await section('Batch size');
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/manage/settings');
    expect(within(batch).getByLabelText(/^Number of students in one batch/)).toHaveValue(30);
    for (const gone of ['Support contact', 'Welcome message', 'Help button', 'Enable Rejection Email Notification and Resubmission', 'Student self-registration'])
      expect(screen.queryByRole('region', { name: gone })).not.toBeInTheDocument();
    /* Their saved rows are not loaded or changed from this page. */
    expect(calls.some((c) => /\/settings\/(support|welcome|help|rejection)$/.test(c.url))).toBe(false);
  });

  it('saves the batch size, an exact whole number from 1 to 100', async () => {
    const calls = mockApi();
    renderAt('/manage/settings');
    const batch = await section('Batch size');
    const size = within(batch).getByLabelText(/^Number of students in one batch \(exact, 1–100\)/);
    expect(size).toHaveValue(30);
    expect(within(batch).getByText('Last updated by Program Admin')).toBeInTheDocument();

    for (const bad of ['0', '101', '2.5']) {
      await userEvent.clear(size);
      await userEvent.type(size, bad);
      await userEvent.click(within(batch).getByRole('button', { name: 'Save' }));
      expect(within(batch).getByText('Enter a whole number from 1 to 100')).toBeInTheDocument();
    }
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await userEvent.clear(size);
    await userEvent.type(size, '25');
    await userEvent.click(within(batch).getByRole('button', { name: 'Save' }));
    expect(await within(batch).findByText('Batch size saved.')).toBeInTheDocument();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toMatch(/\/edp\/manage\/centres\/c1\/settings\/batch$/);
    expect(put.body).toEqual({ size: 25 });
    expect(size).toHaveValue(25);
  });

  it('shows one centre at a time: the chosen centre’s batch size loads from its own endpoint and saves there', async () => {
    const calls = mockApi();
    renderAt('/manage/settings');
    const picker = await screen.findByRole('combobox', { name: /^Centre/ });
    await waitFor(() => expect(within(picker).getAllByRole('option').map((o) => o.textContent)).toEqual(['Baramati Centre', 'Nashik Centre']));
    expect(picker).toHaveValue('c1');
    expect(within(await section('Batch size')).getByLabelText(/^Number of students in one batch/)).toHaveValue(30);
    expect(calls.some((c) => c.method === 'GET' && c.url.endsWith('/manage/centres/c1/settings/batch'))).toBe(true);

    await userEvent.selectOptions(picker, 'c2');
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/manage/centres/c2/settings/batch'))).toBe(true));
    const batch = await section('Batch size');
    await waitFor(() => expect(within(batch).getByLabelText(/^Number of students in one batch/)).toHaveValue(25));
    /* The choice is kept for the visit. */
    expect(sessionStorage.getItem('ipp.settings.centre')).toBe('c2');

    await userEvent.click(within(batch).getByRole('button', { name: 'Save' }));
    expect(await within(batch).findByText('Batch size saved.')).toBeInTheDocument();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toMatch(/\/edp\/manage\/centres\/c2\/settings\/batch$/);
    expect(put.body).toEqual({ size: 25 });
  });

  it('a login of one centre sees its name, no centre to choose', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/manage/me'))
        return json(200, { data: { id: 'm1', name: 'Centre Auditor', email: 'centre@example.com', ...access(['batches.size']) } });
      if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [CENTRES[0]] } });
      if (url.endsWith('/manage/centres/c1/settings/batch'))
        return json(200, { data: { size: 30, updated_at: null, updated_by: null, district_required: true } });
      return json(404, { message: 'not mocked' });
    });
    renderAt('/manage/settings');
    expect(await screen.findByText('Baramati Centre')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^Centre/ })).not.toBeInTheDocument();
    /* "Batches: Set the batch size" alone: the batch size, editable, and none of the other settings. */
    expect(within(await section('Batch size')).getByLabelText(/^Number of students in one batch/)).toBeEnabled();
    expect(screen.queryByRole('region', { name: 'Support contact' })).not.toBeInTheDocument();
  });

  it('says so when the user has no centre', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/manage/me'))
        return json(200, { data: { id: 'm1', name: 'Program Admin', email: 'admin@example.com', ...access(['settings.view']) } });
      if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [] } });
      return json(404, { message: 'not mocked' });
    });
    renderAt('/manage/settings');
    expect(await screen.findByText('You have no centre: there are no settings to show.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Batch size' })).not.toBeInTheDocument();
  });

  it('a viewer sees the batch size read-only, with no Save', async () => {
    const calls = mockApi({ role: 'VIEWER' });
    renderAt('/manage/settings');
    const batch = await section('Batch size');
    expect(within(batch).getByLabelText(/^Number of students in one batch/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });
});
