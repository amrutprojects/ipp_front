import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { Applicant, Application, CentreRef, Form, Options, Permission } from '../src/types';
import { access, type TestRole } from './admins';

/*
 * Registration at the centre: the panel's New student (account, then the student's own form on the panel's endpoints), the
 * portal's Register page while self-registration is closed, and the Super Admin's switch in Settings.
 */

const ID = '22222222-2222-4222-8222-222222222222';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const OPTIONS: Options = {
  regions: [{ id: 'r1', code: 'PUN', name: 'Pune' }],
  castes: [{ id: 'c1', code: 'C1', name: 'मराठी' }],
  educations: [{ id: 'e1', code: 'E1', name: 'B.Com' }],
  religions: ['हिंदू'],
  tracks: [
    { code: 'T03', name: 'Web Design & Development' },
    { code: 'T05', name: 'Cyber Security' },
  ],
  document_types: [{ id: 'd1', code: 'PHOTO', name: 'Photo', is_mandatory: true, barcode: null }],
  genders: ['Male', 'Female', 'Transgender'],
  marital_statuses: ['Unmarried', 'Married'],
  districts: [{ id: 'dist1', code: 'PUN', name: 'Pune' }],
  centres: [
    { id: 'cen1', code: 'PUN-01', name: 'Baramati Centre', district_name: 'Pune' },
    { id: 'cen2', code: 'NSK-01', name: 'Nashik Centre', district_name: 'Nashik' },
  ],
  grading_types: [
    { code: 'PERCENTAGE', name: 'Percentage' },
    { code: 'CGPA', name: 'CGPA' },
  ],
  cgpa_scales: [4, 5, 10],
  qualification_classes: ['Distinction', 'First Class', 'Higher Second Class', 'Second Class', 'Pass Class'],
  /* Baramati offers Web Design only. */
  centre_technologies: { cen1: ['T03'] },
};
const FORM: Form = {
  first_name: 'Kavya',
  last_name: 'Jadhav',
  father_name: 'Suresh Jadhav',
  mother_name: 'Meena Jadhav',
  email: 'kavya@example.com',
  date_of_birth: '2002-06-01',
  current_address: 'Kothrud, Pune',
  aadhaar_number: '482135792463',
  mobile_number: '9765412345',
  religion: 'हिंदू',
  caste_id: 'c1',
  gender: 'Female',
  marital_status: 'Unmarried',
  permanent_address: 'Kothrud, Pune',
  landmark: '',
  district_id: 'dist1',
  taluka: 'Haveli',
  pin_code: '411038',
  alternate_mobile_number: '',
  alternate_email: '',
  disability_status: 'No',
  disability_type: '',
  disability_certificate_number: '',
  region_id: 'r1',
  centre_id: 'cen1',
  technology: '',
  education_id: 'e1',
  educational_status: '',
  qualification_name: 'B.Com',
  qualification_stream: 'Accountancy',
  qualification_board: 'Savitribai Phule Pune University',
  qualification_completed_on: '2023-05-31',
  grading_type: 'PERCENTAGE',
  cgpa_scale: '',
  score: '72.50',
  qualification_class: 'First Class',
};
const draft = (over: Partial<Application> = {}): Application => ({
  status: 'DRAFT',
  current_step: 1,
  steps: { basic_completed: false, main_completed: false },
  editable: true,
  submitted_at: null,
  form: FORM,
  draft_files: [],
  submitted_files: [],
  registration: null,
  ...over,
});

const BARAMATI: CentreRef = { id: 'cen1', name: 'Baramati Centre', code: 'PUN-01' };
const NASHIK: CentreRef = { id: 'cen2', name: 'Nashik Centre', code: 'NSK-01' };

const row = (over: Partial<Applicant>): Applicant => ({
  id: 's1',
  name: 'Student',
  email: 's@example.com',
  mobile_number: '9000000000',
  stage: 'VERIFIED',
  stage_label: 'OTP verified',
  account_created_at: '2026-12-01T10:00:00Z',
  otp_verified_at: '2026-12-01T10:05:00Z',
  last_login_at: null,
  basic_completed_at: null,
  main_completed_at: null,
  submitted_at: null,
  registration_id: null,
  registration_number: null,
  district_id: null,
  district: null,
  category: null,
  centre: null,
  documents: { uploaded: 0, verified: 0 },
  documents_verified: false,
  final_verified: false,
  last_activity_at: '2026-12-01T10:05:00Z',
  follow_up: null,
  can_approve: false,
  can_batch: false,
  approval: null,
  ...over,
});
const ROWS: Applicant[] = [
  row({ id: 'd1', name: 'Asha Pawar', stage: 'BASIC_DONE', stage_label: 'Step 1 done', basic_completed_at: '2026-12-01T10:10:00Z' }),
  row({ id: 's2', name: 'Ravi Kale', stage: 'SUBMITTED', stage_label: 'Form submitted', submitted_at: '2026-12-02T10:00:00Z', registration_id: 'IPP-000002' }),
];

interface Mock {
  role?: TestRole;
  centres?: CentreRef[] | null;
  options?: Partial<Options>;
  app?: Application;
  create?: (body: unknown) => Response;
  register?: () => Response;
  registration?: { open: boolean };
}
type Call = { method: string; url: string; body: unknown };
function mockApi(m: Mock = {}) {
  let app = m.app ?? draft();
  let registration = m.registration ?? { open: true };
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    const me = { id: 'm1', name: 'Centre Auditor', email: 'auditor@example.com', ...access(m.role ?? 'ADMIN', m.centres === undefined ? null : m.centres) };
    if (url.endsWith('/manage/me')) return json(200, { data: me });
    if (url.endsWith('/edp/options')) return json(200, { data: { ...OPTIONS, ...m.options } });
    if (url.endsWith('/manage/applicants/new') && method === 'POST') return m.create ? m.create(body) : json(201, { data: { id: ID, centre_id: 'cen1' } });
    if (url.endsWith(`/manage/applicants/${ID}/draft`) && method === 'GET') return json(200, { data: app });
    if (url.includes(`/manage/applicants/${ID}/draft/steps/`) && method === 'PUT') {
      const step = Number(url.split('/').pop());
      if ((body as { complete: boolean }).complete) app = { ...app, current_step: step + 1 };
      return json(200, { data: app });
    }
    if (url.endsWith('/auth/register')) return m.register ? m.register() : json(201, { data: {} });
    if (url.endsWith('/manage/settings/registration')) {
      if (method === 'PUT') registration = body as { open: boolean };
      return json(200, { data: registration });
    }
    if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [] } });
    if (url.endsWith('/manage/summary')) return json(200, { data: { total: 2, counts: {}, stages: [], follow_ups: { NONE: 2 } } });
    if (url.includes('/manage/applicants?')) return json(200, { data: ROWS, meta: { page: 1, limit: 25, total: 2, totalPages: 1 } });
    if (url.endsWith('/manage/filters')) return json(200, { data: { follow_ups: [] } });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}

/* A new page load: the options are fetched again. */
async function renderAt(path: string) {
  vi.resetModules();
  const { default: App } = await import('../src/App');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const STUDENTS_VIEW: Permission[] = ['students.view'];
const AUDITOR: Permission[] = ['students.view', 'students.create'];

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  sessionStorage.setItem('edp.casteConfirmed', '1');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Student tracking: New student', () => {
  it('is offered only with "Fill a new form (at the centre)", with Continue form for a form not submitted yet', async () => {
    mockApi({ role: STUDENTS_VIEW, centres: [BARAMATI] });
    const view = await renderAt('/manage');
    await screen.findByText('Asha Pawar');
    expect(screen.queryByRole('link', { name: /New student/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Continue the form/ })).not.toBeInTheDocument();
    view.unmount();
    vi.restoreAllMocks();

    mockApi({ role: AUDITOR, centres: [BARAMATI] });
    await renderAt('/manage');
    await screen.findByText('Asha Pawar');
    expect(screen.getByRole('link', { name: /New student/ })).toHaveAttribute('href', '/manage/students/new');
    /* The draft can be continued; the submitted form cannot. */
    expect(screen.getByRole('link', { name: 'Continue the form of Asha Pawar' })).toHaveAttribute('href', '/manage/students/d1/fill');
    expect(screen.queryByRole('link', { name: 'Continue the form of Ravi Kale' })).not.toBeInTheDocument();
  });

  it('the Super Admin adds no student: no New student, and its page sends back to Student tracking', async () => {
    mockApi({ role: 'ADMIN' });
    await renderAt('/manage/students/new');
    expect(await screen.findByRole('heading', { name: 'Student tracking' })).toBeInTheDocument();
    await screen.findByText('Asha Pawar');
    expect(screen.queryByRole('link', { name: /New student/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /account details/ })).not.toBeInTheDocument();
  });

  it('the pages are closed to a user without the permission', async () => {
    mockApi({ role: STUDENTS_VIEW, centres: [BARAMATI] });
    await renderAt('/manage/students/new');
    /* Sent to their first page (Student tracking). */
    expect(await screen.findByRole('heading', { name: 'Student tracking' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /account details/ })).not.toBeInTheDocument();
  });
});

describe('New student – account details (step 0)', () => {
  it("checks the account like the student's sign-up, asks the centre of a user of several centres, then opens the form", async () => {
    const calls = mockApi({ role: AUDITOR, centres: [BARAMATI, NASHIK], create: () => json(201, { data: { id: ID, centre_id: 'cen2' } }) });
    await renderAt('/manage/students/new');
    await screen.findByRole('heading', { name: 'New student – account details' });
    const centre = screen.getByLabelText(/^Centre/) as HTMLSelectElement;
    expect([...centre.options].map((o) => o.text)).toEqual(['Select a centre', 'Baramati Centre', 'Nashik Centre']);

    await userEvent.click(screen.getByRole('button', { name: /Create & fill the form/ }));
    expect(screen.getByText('First name is required')).toBeInTheDocument();
    expect(screen.getByText('Last name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Mobile number is required')).toBeInTheDocument();
    expect(screen.getByText('Please select the centre')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/^First Name/), 'Kavya1');
    await userEvent.type(screen.getByLabelText(/^Last Name/), 'Jadhav');
    await userEvent.type(screen.getByLabelText(/^Email ID/), 'kavya@');
    await userEvent.type(screen.getByLabelText(/^Mobile Number/), '12345');
    await userEvent.click(screen.getByRole('button', { name: /Create & fill the form/ }));
    expect(screen.getByText("First name may contain only letters, spaces and . ' -")).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Mobile number must be a 10-digit Indian number starting 6–9')).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/manage/applicants/new'))).toBe(false);

    await userEvent.clear(screen.getByLabelText(/^First Name/));
    await userEvent.type(screen.getByLabelText(/^First Name/), 'Kavya');
    await userEvent.type(screen.getByLabelText(/^Email ID/), 'example.com');
    await userEvent.clear(screen.getByLabelText(/^Mobile Number/));
    await userEvent.type(screen.getByLabelText(/^Mobile Number/), '9765412345');
    await userEvent.selectOptions(centre, 'cen2');
    await userEvent.click(screen.getByRole('button', { name: /Create & fill the form/ }));

    expect(await screen.findByRole('heading', { name: 'Fill the form – Kavya Jadhav' })).toBeInTheDocument();
    expect(calls.find((c) => c.url.endsWith('/manage/applicants/new'))!.body).toEqual({
      first_name: 'Kavya',
      last_name: 'Jadhav',
      email: 'kavya@example.com',
      mobile_number: '9765412345',
      centre_id: 'cen2',
    });
    expect(calls.some((c) => c.method === 'GET' && c.url.endsWith(`/manage/applicants/${ID}/draft`))).toBe(true);
  });

  it('shows the field errors of a 422 and the reason of a 409 (already registered)', async () => {
    let answer = json(422, { message: 'Validation failed', error: { code: 'VALIDATION', details: [{ field: 'body.email', message: 'Email is not allowed' }] } });
    mockApi({ role: AUDITOR, centres: [BARAMATI], create: () => answer });
    await renderAt('/manage/students/new');
    await screen.findByRole('heading', { name: 'New student – account details' });
    await userEvent.type(screen.getByLabelText(/^First Name/), 'Kavya');
    await userEvent.type(screen.getByLabelText(/^Last Name/), 'Jadhav');
    await userEvent.type(screen.getByLabelText(/^Email ID/), 'kavya@example.com');
    await userEvent.type(screen.getByLabelText(/^Mobile Number/), '9765412345');
    await userEvent.click(screen.getByRole('button', { name: /Create & fill the form/ }));
    expect(await screen.findByText('Email is not allowed')).toBeInTheDocument();
    expect(screen.getByText('Please correct the highlighted fields.')).toBeInTheDocument();

    answer = json(409, { message: 'This mobile number is already registered.', error: { code: 'CONFLICT' } });
    await userEvent.click(screen.getByRole('button', { name: /Create & fill the form/ }));
    expect(await screen.findByText(/This mobile number is already registered\. Search for the student/)).toBeInTheDocument();
  });

  it("a one-centre user is not asked the centre: it is the account's, read-only, here and in the form", async () => {
    const calls = mockApi({ role: AUDITOR, centres: [BARAMATI] });
    await renderAt('/manage/students/new');
    await screen.findByRole('heading', { name: 'New student – account details' });
    expect(screen.queryByRole('combobox', { name: /Centre/ })).not.toBeInTheDocument();
    const own = screen.getByLabelText(/^Centre/);
    expect(own).toBeDisabled();
    expect(own).toHaveValue('Baramati Centre');

    await userEvent.type(screen.getByLabelText(/^First Name/), 'Kavya');
    await userEvent.type(screen.getByLabelText(/^Last Name/), 'Jadhav');
    await userEvent.type(screen.getByLabelText(/^Email ID/), 'kavya@example.com');
    await userEvent.type(screen.getByLabelText(/^Mobile Number/), '9765412345');
    await userEvent.click(screen.getByRole('button', { name: /Create & fill the form/ }));
    await screen.findByRole('heading', { name: 'Fill the form – Kavya Jadhav' });
    /* No centre sent: the server uses the user's own. */
    expect(calls.find((c) => c.url.endsWith('/manage/applicants/new'))!.body).not.toHaveProperty('centre_id');
  });
});

describe('Fill the form (steps 1–3, on the panel endpoints)', () => {
  it('saves each step on the panel endpoints; the centre is read-only and the technologies are its own', async () => {
    const calls = mockApi({ role: AUDITOR, centres: [BARAMATI] });
    await renderAt(`/manage/students/${ID}/fill`);
    await screen.findByRole('heading', { name: 'Fill the form – Kavya Jadhav' });
    expect(screen.getByRole('heading', { name: /Step 1 of 3 – Basic Details/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Father Name/)).toHaveValue('Suresh Jadhav');
    /* No OTP: the centre made this account. */
    if (screen.queryByLabelText(/^Email/)) expect(screen.getByLabelText(/^Email/)).toHaveAccessibleDescription("The account's email ID; it cannot be changed.");

    await userEvent.click(screen.getByRole('button', { name: /Save & Next/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, save & next' }));
    expect(await screen.findByRole('heading', { name: /Step 2 of 3 – Main Form/ })).toBeInTheDocument();

    const step1 = calls.find((c) => c.method === 'PUT' && c.url.includes('/steps/1'))!;
    expect(step1.url).toMatch(new RegExp(`/edp/manage/applicants/${ID}/draft/steps/1$`));
    expect(step1.body).toMatchObject({ complete: true, data: { first_name: 'Kavya', father_name: 'Suresh Jadhav' } });
    /* Nothing goes to the student's own endpoints. */
    expect(calls.some((c) => c.url.includes('/edp/application'))).toBe(false);

    /* Step 2: the centre is the account's (disabled, saying why); the technologies are the centre's. */
    const centre = screen.getByLabelText(/^Center Name/);
    expect(centre).toBeDisabled();
    expect(centre).toHaveValue('cen1');
    expect(centre).toHaveAccessibleDescription("The centre of the student's account: it cannot be changed here.");
    const technology = screen.getByLabelText(/^Technology/) as HTMLSelectElement;
    expect([...technology.options].map((o) => o.value)).toEqual(['', 'T03']);
    await userEvent.selectOptions(technology, 'T03');
    await userEvent.click(screen.getByRole('button', { name: /Save & Next/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, save & next' }));
    await screen.findByRole('heading', { name: 'Upload Documents' });
    const step2 = calls.filter((c) => c.method === 'PUT' && c.url.endsWith(`/manage/applicants/${ID}/draft/steps/2`)).pop()!;
    expect(step2.body).toMatchObject({ complete: true, data: { centre_id: 'cen1', technology: 'T03' } });
    /* Step 3: the documents and the declaration, as the student has them. */
    expect(screen.getByRole('checkbox', { name: 'I accept the declaration' })).toBeInTheDocument();
  });

  it('a submitted form opens the student\'s panel page instead', async () => {
    const calls = mockApi({ role: AUDITOR, centres: [BARAMATI], app: draft({ status: 'SUBMITTED', editable: false, submitted_at: '2026-12-02T10:00:00Z' }) });
    await renderAt(`/manage/students/${ID}/fill`);
    /* The student's page asks for the student (GET /manage/applicants/:id). */
    await waitFor(() => expect(calls.some((c) => c.method === 'GET' && c.url.endsWith(`/manage/applicants/${ID}`))).toBe(true));
    expect(screen.queryByRole('heading', { name: /Fill the form/ })).not.toBeInTheDocument();
  });
});

describe('Student portal while self-registration is closed', () => {
  it('the Register page asks students, in Marathi and English, to visit their centre; no form is shown', async () => {
    const calls = mockApi({ options: { registration_open: false } });
    await renderAt('/register');
    expect(await screen.findByText('Online registration is closed')).toBeInTheDocument();
    expect(screen.getByText('ऑनलाइन नोंदणी बंद आहे')).toBeInTheDocument();
    expect(screen.getByText('To register, please visit your centre.')).toBeInTheDocument();
    expect(screen.getByText('नोंदणीसाठी कृपया आपल्या केंद्राला भेट द्या.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument();
    /* Students do not log in either: no link to the login page. */
    expect(screen.queryByRole('link', { name: /Login/ })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/auth/register'))).toBe(false);
  });

  it.each(['/login', '/forgot-password', '/reset-password?token=abc'])(
    '%s says, in Marathi and English, that students do not log in: the centre fills and follows the form',
    async (path) => {
      const calls = mockApi({ options: { registration_open: false } });
      await renderAt(path);
      expect(await screen.findByText('Student login is closed')).toBeInTheDocument();
      expect(screen.getByText('विद्यार्थी लॉगिन बंद आहे')).toBeInTheDocument();
      expect(screen.getByText('For anything about your form, please contact your centre.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Login' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Forgot password?' })).not.toBeInTheDocument();
      /* Nothing is sent (the reset page may ask about its link while the page loads: the API refuses that too). */
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('/auth/') && !c.url.endsWith('/check'))).toBe(false);
    },
  );

  it('open, the login page links to Register; a sign-up refused as closed shows the message', async () => {
    mockApi({ options: { registration_open: true }, register: () => json(403, { message: 'Registration is closed', error: { code: 'REGISTRATION_CLOSED' } }) });
    const view = await renderAt('/login');
    expect(await screen.findByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/register');
    view.unmount();

    await renderAt('/register');
    await screen.findByRole('button', { name: 'Create account' });
    await waitFor(() => expect(screen.getByRole('option', { name: /Baramati Centre/ })).toBeInTheDocument());
    await userEvent.type(screen.getByLabelText(/^First Name/), 'Kavya');
    await userEvent.type(screen.getByLabelText(/^Last Name/), 'Jadhav');
    await userEvent.type(screen.getByLabelText(/^Email ID/), 'kavya@example.com');
    await userEvent.type(screen.getByLabelText(/^Mobile Number/), '9765412345');
    await userEvent.selectOptions(screen.getByLabelText(/^Center/), 'cen1');
    await userEvent.type(screen.getByLabelText(/^Password/), 'abcdefg1');
    await userEvent.type(screen.getByLabelText(/Re-enter Password/), 'abcdefg1');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Online registration is closed')).toBeInTheDocument();
  });

  it('the sign-in panel follows the setting: register at the centre while closed, the online sign-up while open', async () => {
    mockApi({ options: { registration_open: false } });
    const closed = await renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Register at your training centre.' })).toBeInTheDocument();
    expect(screen.getByText('FORM FILLED AT THE CENTRE')).toBeInTheDocument();
    expect(screen.queryByText('MOBILE OTP VERIFIED')).not.toBeInTheDocument();
    closed.unmount();

    mockApi({ options: { registration_open: true } });
    await renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Create your account, fill in your form — one portal.' })).toBeInTheDocument();
    expect(screen.getByText('MOBILE OTP VERIFIED')).toBeInTheDocument();
  });

  it('when the API does not say it is open, it counts as closed: no Register link', async () => {
    mockApi({ options: { registration_open: undefined } });
    await renderAt('/login');
    expect(await screen.findByText(/Please visit your centre to register/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Create an account' })).not.toBeInTheDocument();
  });
});

describe('Settings: Student self-registration', () => {
  it('is not in Settings, not even for the Super Admin', async () => {
    const calls = mockApi({ role: 'ADMIN', registration: { open: true } });
    await renderAt('/manage/settings');
    await screen.findByRole('heading', { name: 'Settings of a centre' });
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/manage/settings/batch-sizes'))).toBe(true));
    expect(screen.queryByRole('heading', { name: 'Student self-registration' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/manage/settings/registration'))).toBe(false);
  });

  it('is not shown to anyone else, even with the settings permissions', async () => {
    const calls = mockApi({ role: ['settings.view', 'settings.edit'], centres: [BARAMATI] });
    await renderAt('/manage/settings');
    await screen.findByRole('heading', { name: 'Settings of a centre' });
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/manage/settings/batch-sizes'))).toBe(true));
    expect(screen.queryByRole('heading', { name: 'Student self-registration' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/manage/settings/registration'))).toBe(false);
  });
});
