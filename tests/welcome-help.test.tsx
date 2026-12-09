import { StrictMode } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BASIC_FIELDS, MAIN_FIELDS, type Application, type Form, type HelpContent, type Options, type WelcomeContent } from '../src/types';

const blankForm = () => Object.fromEntries([...BASIC_FIELDS, ...MAIN_FIELDS].map((k) => [k, ''])) as Form;
const DRAFT: Application = {
  status: 'DRAFT',
  current_step: 1,
  steps: { basic_completed: false, main_completed: false },
  editable: true,
  submitted_at: null,
  form: blankForm(),
  barcodes: {},
  draft_files: [],
  submitted_files: [],
  registration: null,
};

const WELCOME: WelcomeContent = {
  enabled: true,
  title: 'Congratulations, Kavya!',
  message: 'Your account is ready. Fill in the form in three steps.',
  button_label: 'Start my form',
};
const HELP: HelpContent = {
  enabled: true,
  title: 'Need any help?',
  intro: 'The programme office answers between 10 am and 6 pm.',
  fields: [
    { label: 'Contact Number', value: '+91 90000 00000' },
    { label: 'Email ID', value: 'help@example.com' },
    { label: 'WhatsApp', value: '9876543210' },
    { label: 'Office hours', value: 'Monday to Friday' },
  ],
};
const OPTIONS: Options = {
  regions: [],
  castes: [],
  educations: [],
  document_types: [],
  religions: [],
  tracks: [],
  genders: [],
  marital_statuses: [],
  districts: [],
  centres: [],
  grading_types: [],
  cgpa_scales: [],
  qualification_classes: [],
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/* `centreId`: the centre the student chose at registration (GET /me); `app`: the application instead of a blank draft. */
function mockApi(options: Options, { centreId = null, app = DRAFT }: { centreId?: string | null; app?: Application } = {}) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/edp/me'))
      return json(200, { data: { id: 'a1', first_name: 'Kavya', last_name: 'Jadhav', email: 'kavya@example.com', centre_id: centreId } });
    if (url.endsWith('/edp/options')) return json(200, { data: options });
    if (url.endsWith('/edp/application')) return json(200, { data: app });
    if (url.endsWith('/auth/otp-status'))
      return json(200, { data: { email: 'kavya@example.com', otp_expires_in: 300, resend_after: 300, mobile_masked: '+91XXXXXX5147' } });
    return json(404, { message: 'not mocked' });
  });
}

/*
 * A fresh page load: the options cache in ui.tsx starts empty, so each test gets its own settings, and nothing is owed
 * until the OTP page says so. `justVerified` is the hand-over the OTP page makes (welcome.ts).
 */
async function renderApplication(justVerified: boolean) {
  vi.resetModules();
  const { default: Page } = await import('../src/pages/ApplicationPage');
  const { SessionProvider } = await import('../src/session');
  const { oweWelcome } = await import('../src/welcome');
  if (justVerified) oweWelcome();
  localStorage.setItem('edp.token', 'test-token');
  return render(
    <MemoryRouter initialEntries={['/application']}>
      <SessionProvider>
        <Page />
      </SessionProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('The congratulations dialog', () => {
  /* The student's own path: the OTP is verified, the account exists, and the dialog is the first thing they see. */
  it('opens right after Verify & create account', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/otp-status'))
        return json(200, { data: { email: 'kavya@example.com', otp_expires_in: 300, resend_after: 300, mobile_masked: '+91XXXXXX5147' } });
      if (url.endsWith('/auth/verify-otp'))
        return json(200, {
          data: {
            token: 'student-token',
            expires_at: '2026-12-01T00:00:00Z',
            account: { id: 'a1', first_name: 'Kavya', last_name: 'Jadhav', email: 'kavya@example.com' },
          },
        });
      if (url.endsWith('/edp/me')) return json(200, { data: { id: 'a1', first_name: 'Kavya', last_name: 'Jadhav', email: 'kavya@example.com' } });
      if (url.endsWith('/edp/options')) return json(200, { data: { ...OPTIONS, welcome: WELCOME } });
      if (url.endsWith('/edp/application')) return json(200, { data: DRAFT });
      return json(404, { message: 'not mocked' });
    });
    vi.resetModules();
    const { default: App } = await import('../src/App');
    const { rememberSignupPassword } = await import('../src/signup');
    rememberSignupPassword('kavya@example.com', 'abcdefg1');
    /* StrictMode and the router flags exactly as main.tsx renders them: effects run twice and navigation is a transition. */
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/verify?email=kavya%40example.com']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <App />
        </MemoryRouter>
      </StrictMode>,
    );
    await userEvent.type(await screen.findByLabelText(/^OTP/), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verify & create account' }));

    const dialog = await screen.findByRole('dialog', { name: 'Congratulations, Kavya!' });
    expect(within(dialog).getByText('Your account is ready. Fill in the form in three steps.')).toBeInTheDocument();
    /* It waits for the student: the form loading behind it must not take it away. */
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 – Basic Details' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Congratulations, Kavya!' })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Step 1 of 3 – Basic Details' })).toBeInTheDocument();
    /* The whole App, loaded afresh and rendered twice (StrictMode): slower than the default 5 s on a busy machine. */
  }, 20_000);

  it('greets a student arriving from the OTP screen, in the wording set in the tracking panel', async () => {
    mockApi({ ...OPTIONS, welcome: WELCOME });
    await renderApplication(true);
    const dialog = await screen.findByRole('dialog', { name: 'Congratulations, Kavya!' });
    expect(within(dialog).getByText('Your account is ready. Fill in the form in three steps.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Start my form' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('falls back to the portal wording when no message has been saved, and keeps the form behind it', async () => {
    mockApi(OPTIONS);
    await renderApplication(true);
    const dialog = await screen.findByRole('dialog', { name: 'Congratulations! Your account is created' });
    expect(within(dialog).getByRole('button', { name: 'Start filling my form' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 – Basic Details' })).toBeInTheDocument();
  });

  it('is not shown on an ordinary visit, nor when an admin has switched it off', async () => {
    mockApi({ ...OPTIONS, welcome: WELCOME });
    const plain = await renderApplication(false);
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 – Basic Details' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    plain.unmount();

    mockApi({ ...OPTIONS, welcome: { ...WELCOME, enabled: false } });
    await renderApplication(true);
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 – Basic Details' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('The Help button', () => {
  it('opens the contact details set in the tracking panel, with dialable and mailable values', async () => {
    mockApi({ ...OPTIONS, help: HELP });
    await renderApplication(false);
    const button = await screen.findByRole('button', { name: 'Help' });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(button);
    const panel = screen.getByRole('dialog', { name: 'Need any help?' });
    expect(within(panel).getByText('The programme office answers between 10 am and 6 pm.')).toBeInTheDocument();
    /* Every line is a name and its value, as the admins named them. */
    expect(within(panel).getAllByRole('term').map((t) => t.textContent)).toEqual(['Contact Number', 'Email ID', 'WhatsApp', 'Office hours']);
    expect(within(panel).getByRole('link', { name: '+91 90000 00000' })).toHaveAttribute('href', 'tel:+919000000000');
    expect(within(panel).getByRole('link', { name: 'help@example.com' })).toHaveAttribute('href', 'mailto:help@example.com');
    expect(within(panel).getByRole('link', { name: '9876543210' })).toHaveAttribute('href', 'tel:9876543210');
    /* Not a number and not an address: shown as written. */
    expect(within(panel).getByText('Monday to Friday').closest('a')).toBeNull();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Need any help?' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('is there before a student has an account, on the OTP screen', async () => {
    mockApi({ ...OPTIONS, help: HELP });
    vi.resetModules();
    const { default: VerifyPage } = await import('../src/pages/VerifyPage');
    const { SessionProvider } = await import('../src/session');
    const { LangProvider } = await import('../src/i18n');
    render(
      <MemoryRouter initialEntries={['/verify?email=kavya@example.com']}>
        <LangProvider>
          <SessionProvider>
            <Routes>
              <Route path="/verify" element={<VerifyPage />} />
            </Routes>
          </SessionProvider>
        </LangProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Verify your mobile number' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Help' }));
    expect(within(screen.getByRole('dialog', { name: 'Need any help?' })).getByRole('link', { name: 'help@example.com' })).toBeInTheDocument();
  });

  it('is not shown when it is switched off, or when no contact detail has been set', async () => {
    mockApi({ ...OPTIONS, help: { ...HELP, enabled: false } });
    const off = await renderApplication(false);
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 – Basic Details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Help' })).not.toBeInTheDocument();
    off.unmount();

    mockApi({ ...OPTIONS, help: { ...HELP, fields: [{ label: 'Contact Number', value: '   ' }] } });
    await renderApplication(false);
    expect(await screen.findByRole('heading', { name: 'Step 1 of 3 – Basic Details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Help' })).not.toBeInTheDocument();
  });
});

describe("Each centre's own Welcome, Support and Help", () => {
  const help = (title: string, ...fields: [string, string][]): HelpContent => ({
    enabled: true,
    title,
    intro: '',
    fields: fields.map(([label, value]) => ({ label, value })),
  });
  const support = (email: string) => ({ message: 'Write to {email}.', email, mobile: null });
  const PUNE_HELP = help('Pune office', ['Contact Number', '9000000011'], ['Email ID', 'pune@example.com']);
  const CENTRED: Options = {
    ...OPTIONS,
    support: support('help@example.com'),
    welcome: WELCOME,
    help: HELP,
    centres: [
      { id: 'cen1', code: 'PUN-01', name: 'Pune Centre', district_name: 'Pune' },
      { id: 'cen2', code: 'BAR-01', name: 'Baramati Centre', district_name: 'Pune' },
      { id: 'cen3', code: 'NSK-01', name: 'Nashik Centre', district_name: 'Nashik' },
      { id: 'cen4', code: 'SAT-01', name: 'Satara Centre', district_name: 'Satara' },
    ],
    centre_settings: {
      /* Pune and Baramati share an office; Nashik saved the defaults; Satara saved nothing. */
      cen1: { support: support('pune@example.com'), welcome: { ...WELCOME, title: 'Welcome to the Pune Centre' }, help: PUNE_HELP },
      cen2: { support: support('pune@example.com'), welcome: WELCOME, help: PUNE_HELP },
      cen3: { support: support('help@example.com'), welcome: WELCOME, help: HELP },
    },
  };

  it('textsOf: the centre’s own when it saved them, else the defaults', async () => {
    const { textsOf } = await import('../src/centreTexts');
    expect(textsOf(CENTRED, 'cen1').help).toBe(PUNE_HELP);
    expect(textsOf(CENTRED, 'cen1').support?.email).toBe('pune@example.com');
    expect(textsOf(CENTRED, 'cen4')).toEqual({ support: CENTRED.support, welcome: WELCOME, help: HELP });
    expect(textsOf(CENTRED, null)).toEqual({ support: CENTRED.support, welcome: WELCOME, help: HELP });
    expect(textsOf({ ...CENTRED, centre_settings: undefined }, 'cen1').help).toBe(HELP);
  });

  it('on the login page, before a centre is known: the defaults, then every centre’s own details under its names', async () => {
    mockApi(CENTRED);
    sessionStorage.setItem('edp.casteConfirmed', '1');
    vi.resetModules();
    const { default: LoginPage } = await import('../src/pages/LoginPage');
    const { SessionProvider } = await import('../src/session');
    render(
      <MemoryRouter initialEntries={['/login']}>
        <SessionProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Help' }));
    const panel = screen.getByRole('dialog', { name: 'Need any help?' });
    /* Identical details are listed once under both names; the ones equal to the defaults, and no details, are not. */
    expect(within(panel).getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Pune Centre, Baramati Centre']);
    const [defaults, pune] = [...panel.querySelectorAll('dl')].map((dl) => within(dl).getAllByRole('definition').map((d) => d.textContent));
    expect(defaults).toEqual(['+91 90000 00000', 'help@example.com', '9876543210', 'Monday to Friday']);
    expect(pune).toEqual(['9000000011', 'pune@example.com']);
    expect(within(panel).getByRole('link', { name: 'pune@example.com' })).toHaveAttribute('href', 'mailto:pune@example.com');
    sessionStorage.clear();
  });

  it('on the login page, the centres’ details alone when the defaults have none', async () => {
    mockApi({ ...CENTRED, help: { ...HELP, fields: [] } });
    sessionStorage.setItem('edp.casteConfirmed', '1');
    vi.resetModules();
    const { default: LoginPage } = await import('../src/pages/LoginPage');
    const { SessionProvider } = await import('../src/session');
    render(
      <MemoryRouter initialEntries={['/login']}>
        <SessionProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Help' }));
    const panel = screen.getByRole('dialog', { name: 'Need any help?' });
    /* Nashik's details are the defaults' no longer: it is listed too. */
    expect(within(panel).getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual(['Pune Centre, Baramati Centre', 'Nashik Centre']);
    sessionStorage.clear();
  });

  it('a student sees the Welcome and Help of the centre chosen at registration', async () => {
    mockApi(CENTRED, { centreId: 'cen1' });
    await renderApplication(true);
    const dialog = await screen.findByRole('dialog', { name: 'Welcome to the Pune Centre' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Start my form' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Help' }));
    const panel = screen.getByRole('dialog', { name: 'Pune office' });
    expect(within(panel).getAllByRole('definition').map((d) => d.textContent)).toEqual(['9000000011', 'pune@example.com']);
    /* Only the student's own centre: no list of centres. */
    expect(within(panel).queryByRole('heading', { level: 4 })).not.toBeInTheDocument();
  });

  it('the centre of the form wins over the one of the account; a centre without its own texts gives the defaults', async () => {
    mockApi(CENTRED, { centreId: 'cen1', app: { ...DRAFT, form: { ...blankForm(), centre_id: 'cen4' } } });
    await renderApplication(true);
    expect(await screen.findByRole('dialog', { name: 'Congratulations, Kavya!' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Start my form' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Help' }));
    expect(screen.getByRole('dialog', { name: 'Need any help?' })).toBeInTheDocument();
  });

  it('after the submission, the support line is the centre’s', async () => {
    const app: Application = {
      ...DRAFT,
      status: 'SUBMITTED',
      editable: false,
      submitted_at: '2026-11-01T10:00:00Z',
      form: { ...blankForm(), centre_id: 'cen2' },
      registration: { registration_id: 'IPP-000009', registration_number: '1024170019401327', status: 'SUBMITTED', aadhaar_masked: null, display: {} },
    } as Application;
    mockApi(CENTRED, { app });
    await renderApplication(false);
    const link = await screen.findByRole('link', { name: 'pune@example.com' });
    expect(link).toHaveAttribute('href', 'mailto:pune@example.com');
    expect(screen.queryByRole('link', { name: 'help@example.com' })).not.toBeInTheDocument();
  });
});
