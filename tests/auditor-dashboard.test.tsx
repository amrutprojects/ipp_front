import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import DashboardPage from '../src/pages/manage/DashboardPage';
import { filtersFromAddress, NO_FILTERS } from '../src/pages/manage/StudentFilters';
import { SessionProvider } from '../src/session';
import { access, type TestRole } from './admins';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const NASHIK = '11111111-1111-4111-8111-111111111111';
const PUNE = '22222222-2222-4222-8222-222222222222';
const MARATHA = '33333333-3333-4333-8333-333333333333';
const T01 = '44444444-4444-4444-8444-444444444444';
const CENTRE = '55555555-5555-4555-8555-555555555555';

const FIGURES = {
  districts: [
    { id: NASHIK, name: 'Nashik', count: 5 },
    { id: PUNE, name: 'Pune', count: 2 },
    { id: null, name: null, count: 2 },
  ],
  categories: [
    { id: MARATHA, name: 'मराठा', count: 7 },
    { id: null, name: null, count: 2 },
  ],
  technologies: [{ id: T01, name: 'Data Analytics & Business Intelligence', count: 7 }],
  centres: [{ id: CENTRE, name: 'Nashik Center', count: 7 }],
  documents: { VERIFIED: 4, NOT_VERIFIED: 5 },
  final: { VERIFIED: 3, NOT_VERIFIED: 6 },
};
const SUMMARY = {
  total: 9,
  counts: { VERIFIED: 1, CENTRE_ADDED: 0, BASIC_DONE: 0, MAIN_DONE: 1, SUBMITTED: 7 },
  stages: [
    { code: 'BASIC_DONE', label: 'Step 1 filled (Basic Details)', count: 0 },
    { code: 'MAIN_DONE', label: 'Step 2 filled (Main Form)', count: 1 },
    { code: 'SUBMITTED', label: 'Form submitted', count: 7 },
  ],
  follow_ups: {},
  approvals: { AWAITING: 0, RETURNED: 0, WITH_CANDIDATE: 1, BATCH: 1, DIVISION: 1, COEP: 0, HEAD_OFFICE: 1, ADMIN: 0, APPROVED: 3 },
};
const OPTIONS = {
  districts: [],
  categories: [],
  centres: [],
  technologies: [],
  stages: [
    { code: 'AUDITOR', label: 'Submitted: with the Auditor' },
    { code: 'WITH_CANDIDATE', label: 'Sent back to the candidate' },
    { code: 'BATCH', label: 'Approved: waiting for a batch' },
    { code: 'APPROVED', label: 'Final approved' },
  ],
};

function mockApi(dashboard: () => Response = () => json(200, { data: FIGURES })) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/manage/me'))
      return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'auditor@example.com', ...access('ADMIN') } });
    if (url.endsWith('/manage/dashboard')) return dashboard();
    if (url.endsWith('/manage/summary')) return json(200, { data: SUMMARY });
    if (url.endsWith('/manage/filters')) return json(200, { data: OPTIONS });
    return json(404, { message: 'not mocked' });
  });
}

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}
const renderPage = () =>
  render(
    <SessionProvider>
      <MemoryRouter initialEntries={['/manage/dashboard']}>
        <Routes>
          <Route path="/manage/dashboard" element={<DashboardPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </SessionProvider>,
  );

/* The rows of a card: "label count" each. */
const rowsOf = (card: string) =>
  within(screen.getByRole('region', { name: card }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Auditor dashboard (/manage/dashboard)', () => {
  it('shows the stage tiles of Student tracking', async () => {
    mockApi();
    renderPage();
    const stages = await screen.findByRole('navigation', { name: 'Students by stage' });
    expect(
      within(stages)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual([
      '9All students',
      '0Step 1 filled (Basic Details)',
      '1Step 2 filled (Main Form)',
      '7Form submitted',
      '3Final Approved Students',
    ]);
  });

  it('without "Final approved candidates: View" (final: null) shows no final approved tile and no Final verification', async () => {
    mockApi(() => json(200, { data: { ...FIGURES, final: null } }));
    renderPage();
    const stages = await screen.findByRole('navigation', { name: 'Students by stage' });
    await screen.findByRole('region', { name: 'Documents' });
    expect(within(stages).queryByRole('link', { name: /Final Approved Students/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Final verification' })).not.toBeInTheDocument();
  });

  it('shows the students by District, Category, Technology, Centre, Stage of application, Documents and Final verification', async () => {
    mockApi();
    renderPage();
    await screen.findByRole('region', { name: 'District' });
    expect(rowsOf('District')).toEqual(['Nashik5', 'Pune2', 'Not filled in yet2']);
    expect(rowsOf('Category')).toEqual(['मराठा7', 'Not filled in yet2']);
    expect(rowsOf('Technology')).toEqual(['Data Analytics & Business Intelligence7']);
    expect(rowsOf('Centre')).toEqual(['Nashik Center7']);
    expect(rowsOf('Stage of application')).toEqual([
      'Submitted: with the Auditor0',
      'Sent back to the candidate1',
      'Approved: waiting for a batch1',
      'Final approved3',
    ]);
    expect(rowsOf('Documents')).toEqual(['Approved (verified)4', 'Not approved5']);
    expect(rowsOf('Final verification')).toEqual(['Verified3', 'Not verified6']);
    /* "Not filled in yet" is no value of the filter: not a link. */
    expect(within(screen.getByRole('region', { name: 'District' })).getAllByRole('link')).toHaveLength(2);
  });

  it.each([
    ['District', 'Pune', `/manage?district_id=${PUNE}`],
    ['Category', 'मराठा', `/manage?caste_id=${MARATHA}`],
    ['Technology', 'Data Analytics & Business Intelligence', `/manage?technology_id=${T01}`],
    ['Centre', 'Nashik Center', `/manage?centre_id=${CENTRE}`],
    ['Stage of application', 'Approved: waiting for a batch', '/manage?application_stage=BATCH'],
    ['Documents', 'Not approved', '/manage?documents=NOT_VERIFIED'],
    ['Final verification', 'Verified', '/manage?final=VERIFIED'],
  ])('%s: %s opens Student tracking at %s', async (card, row, path) => {
    mockApi();
    renderPage();
    const region = await screen.findByRole('region', { name: card });
    await userEvent.click(within(region).getByRole('link', { name: new RegExp(`^${row}`) }));
    expect(screen.getByTestId('where')).toHaveTextContent(path);
  });

  it('a stage tile opens Student tracking on that stage', async () => {
    mockApi();
    renderPage();
    await userEvent.click(await screen.findByRole('link', { name: /Form submitted$/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/manage?application_stage=SUBMITTED');
  });

  it('says when the dashboard cannot be loaded, and loads it again', async () => {
    let fail = true;
    mockApi(() => (fail ? json(500, { message: 'Something went wrong' }) : json(200, { data: FIGURES })));
    renderPage();
    expect(await screen.findByText(/Something went wrong/)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('region', { name: 'District' })).toBeInTheDocument();
  });

  it('is the first section of the panel, after the Super Admin’s Overview', async () => {
    mockApi();
    renderPage();
    const nav = await screen.findByRole('navigation', { name: 'Tracking panel sections' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent).slice(0, 2)).toEqual(['Overview', 'Dashboard']);
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/manage/dashboard');
  });
});

describe('Student tracking opened from a link', () => {
  it('takes the filters from the address, and leaves out what the list does not offer', () => {
    const from = (q: string) => filtersFromAddress(new URLSearchParams(q));
    expect(from('')).toEqual(NO_FILTERS);
    expect(
      from(`district_id=${PUNE}&caste_id=${MARATHA}&technology_id=${T01}&gender_id=${T01}&centre_id=${CENTRE}&documents=VERIFIED&final=NOT_VERIFIED`),
    ).toEqual({
      ...NO_FILTERS,
      district_id: PUNE,
      caste_id: MARATHA,
      technology_id: T01,
      gender_id: T01,
      centre_id: CENTRE,
      documents: 'VERIFIED',
      final: 'NOT_VERIFIED',
    });
    expect(from('application_stage=BATCH').stage).toBe('BATCH');
    expect(from('application_stage=SUBMITTED').stage).toBe('SUBMITTED');
    expect(from('application_stage=NOPE&district_id=not-an-id&documents=MAYBE')).toEqual(NO_FILTERS);
    /* The date filters are not shown, but a link's dates still filter. */
    expect(from('created_from=2026-12-01&created_to=2026-12-31')).toEqual({ ...NO_FILTERS, created_from: '2026-12-01', created_to: '2026-12-31' });
    expect(from('created_from=1-12-2026&created_to=yesterday')).toEqual(NO_FILTERS);
    expect(from('sort=NAME_ASC').sort).toBe('NAME_ASC');
    expect(from('sort=OLDEST').sort).toBe('OLDEST');
    expect(from('sort=name')).toEqual(NO_FILTERS);
  });
});

/* ---------- The Centre Auditor's cards and educational status; the dashboard's exports ---------- */

/* The Centre Auditor (approves forms, not the Super Admin), the Documentation Team (verifies documents, approves nothing). */
const CENTRE_AUDITOR: TestRole = ['dashboard.view', 'students.view', 'students.export', 'documents.verify', 'approval.approve', 'batches.create'];
const DOCUMENTATION_TEAM: TestRole = ['dashboard.view', 'students.view', 'documents.view', 'documents.verify'];
/* 12 forms with the Auditor, 9 approved ones waiting for a batch. */
const WORK = { ...SUMMARY, approvals: { ...SUMMARY.approvals, AWAITING: 12, BATCH: 9 } };

interface Call {
  path: string;
  query: Record<string, string>;
}
/* The dashboard's answers for a login; every request is recorded (path and query). Exports answer a file without a name, or `exportAnswer`. */
function mockAs(role: TestRole, exportAnswer?: () => Response) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(String(input), 'http://x');
    const path = url.pathname.replace(/^.*\/edp/, '');
    calls.push({ path, query: Object.fromEntries(url.searchParams) });
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Centre User', email: 'centre@example.com', ...access(role) } });
    if (path === '/manage/dashboard') return json(200, { data: FIGURES });
    if (path === '/manage/summary') return json(200, { data: WORK });
    if (path === '/manage/filters') return json(200, { data: OPTIONS });
    if (/\/export\.(xlsx|pdf)$/.test(path)) return exportAnswer?.() ?? new Response(new Blob(['file']), { status: 200 });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}
const callsTo = (calls: Call[], path: string) => calls.filter((c) => c.path === path);
const last = (calls: Call[], path: string) => callsTo(calls, path).slice(-1)[0];

/* The page's own address (the dashboard's), beside it; another page's when a link is followed. */
function Here() {
  const l = useLocation();
  return <output data-testid="here">{l.pathname + l.search}</output>;
}
const renderAt = (path: string) =>
  render(
    <SessionProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/manage/dashboard" element={<DashboardPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
        <Here />
      </MemoryRouter>
    </SessionProvider>,
  );
const here = () => screen.getByTestId('here').textContent;
/* Every link of the dashboard's figures: the two cards, the stage tiles and each card's rows. */
const figureLinks = () => [
  ...within(screen.getByRole('navigation', { name: 'Your work' })).getAllByRole('link'),
  ...within(screen.getByRole('navigation', { name: 'Students by stage' })).getAllByRole('link'),
  ...['District', 'Category', 'Technology', 'Centre', 'Stage of application', 'Documents', 'Final verification'].flatMap((card) =>
    within(screen.getByRole('region', { name: card })).getAllByRole('link'),
  ),
];

describe('The Centre Auditor’s two cards', () => {
  it('shows "Submitted: with the Auditor" and "Approved: waiting for a batch" on top, each opening Student tracking on that stage', async () => {
    mockAs(CENTRE_AUDITOR);
    renderAt('/manage/dashboard');
    const cards = await screen.findByRole('navigation', { name: 'Your work' });
    const links = within(cards).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['12Submitted: with the Auditor', '9Approved: waiting for a batch']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/manage?application_stage=AUDITOR', '/manage?application_stage=BATCH']);
    /* Above the stage tiles. */
    expect(cards.compareDocumentPosition(screen.getByRole('navigation', { name: 'Students by stage' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    /* The breakdown of every stage is still there, as it was. */
    expect(rowsOf('Stage of application')).toEqual([
      'Submitted: with the Auditor12',
      'Sent back to the candidate1',
      'Approved: waiting for a batch9',
      'Final approved3',
    ]);
    await userEvent.click(within(cards).getByRole('link', { name: /Approved: waiting for a batch/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/manage?application_stage=BATCH');
  });

  it.each([
    ['the Documentation Team (no approval.approve)', DOCUMENTATION_TEAM],
    ['the Super Admin', 'ADMIN' as TestRole],
  ])('are not shown to %s, nor is the educational status', async (_who, role) => {
    mockAs(role);
    renderAt('/manage/dashboard?educational_status=Final%20Year');
    await screen.findByRole('region', { name: 'District' });
    expect(screen.queryByRole('navigation', { name: 'Your work' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Select Educational Status')).not.toBeInTheDocument();
    expect(screen.queryByText('Submitted: with the Auditor', { selector: '.stat span' })).not.toBeInTheDocument();
  });

  it('a status in the address does not narrow the figures of anyone else', async () => {
    const calls = mockAs(DOCUMENTATION_TEAM);
    renderAt('/manage/dashboard?educational_status=Final%20Year');
    await screen.findByRole('region', { name: 'District' });
    expect(calls.filter((c) => 'educational_status' in c.query)).toEqual([]);
    expect(within(screen.getByRole('navigation', { name: 'Students by stage' })).getByRole('link', { name: /All students/ })).toHaveAttribute('href', '/manage');
  });
});

describe('Select Educational Status (Centre Auditor)', () => {
  it('offers All, Third Year, Final Year and Completed', async () => {
    mockAs(CENTRE_AUDITOR);
    renderAt('/manage/dashboard');
    const select = await screen.findByLabelText('Select Educational Status');
    expect([...(select as HTMLSelectElement).options].map((o) => [o.value, o.text])).toEqual([
      ['', 'All'],
      ['Third Year', 'Third Year'],
      ['Final Year', 'Final Year'],
      ['Completed', 'Completed'],
    ]);
    expect(select).toHaveValue('');
  });

  it('narrows every figure to that status, keeps it in the address, and every link opens Student tracking with it', async () => {
    const calls = mockAs(CENTRE_AUDITOR);
    renderAt('/manage/dashboard');
    await screen.findByRole('navigation', { name: 'Your work' });
    expect(figureLinks().every((l) => !l.getAttribute('href')!.includes('educational_status'))).toBe(true);

    await userEvent.selectOptions(screen.getByLabelText('Select Educational Status'), 'Final Year');
    await waitFor(() => expect(last(calls, '/manage/dashboard')?.query).toEqual({ educational_status: 'Final Year' }));
    expect(last(calls, '/manage/summary')?.query).toEqual({ educational_status: 'Final Year' });
    /* The choices of the filters are not narrowed. */
    expect(callsTo(calls, '/manage/filters').every((c) => !('educational_status' in c.query))).toBe(true);
    expect(here()).toBe('/manage/dashboard?educational_status=Final%20Year');
    expect(screen.getByLabelText('Select Educational Status')).toHaveValue('Final Year');

    const links = figureLinks();
    expect(links.length).toBeGreaterThan(10);
    for (const l of links) expect(l.getAttribute('href')).toMatch(/^\/manage\?(.+&)?educational_status=Final%20Year$/);
    const stages = screen.getByRole('navigation', { name: 'Students by stage' });
    expect(within(stages).getByRole('link', { name: /All students/ })).toHaveAttribute('href', '/manage?educational_status=Final%20Year');
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Your work' })).getByRole('link', { name: /waiting for a batch/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/manage?application_stage=BATCH&educational_status=Final%20Year');
  });

  it('back to All: the figures of every student, and nothing in the address or the links', async () => {
    const calls = mockAs(CENTRE_AUDITOR);
    renderAt('/manage/dashboard?educational_status=Completed');
    const select = await screen.findByLabelText('Select Educational Status');
    expect(select).toHaveValue('Completed');
    await waitFor(() => expect(last(calls, '/manage/summary')?.query).toEqual({ educational_status: 'Completed' }));
    await screen.findByRole('navigation', { name: 'Your work' });
    await userEvent.selectOptions(select, '');
    await waitFor(() => expect(last(calls, '/manage/dashboard')?.query).toEqual({}));
    expect(last(calls, '/manage/summary')?.query).toEqual({});
    expect(here()).toBe('/manage/dashboard');
    expect(figureLinks().every((l) => !l.getAttribute('href')!.includes('educational_status'))).toBe(true);
  });

  it('opens with the status of the address (a refresh keeps it); an unknown one is All', async () => {
    let calls = mockAs(CENTRE_AUDITOR);
    const { unmount } = renderAt('/manage/dashboard?educational_status=Third%20Year');
    expect(await screen.findByLabelText('Select Educational Status')).toHaveValue('Third Year');
    await waitFor(() => expect(last(calls, '/manage/dashboard')?.query).toEqual({ educational_status: 'Third Year' }));
    unmount();
    vi.restoreAllMocks();

    calls = mockAs(CENTRE_AUDITOR);
    renderAt('/manage/dashboard?educational_status=Second%20Year');
    expect(await screen.findByLabelText('Select Educational Status')).toHaveValue('');
    await screen.findByRole('navigation', { name: 'Your work' });
    expect(calls.filter((c) => 'educational_status' in c.query)).toEqual([]);
  });
});

describe('Dashboard exports', () => {
  function saving() {
    URL.createObjectURL = vi.fn(() => 'blob:file');
    URL.revokeObjectURL = vi.fn();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    return saved;
  }
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const exportButtons = (row: HTMLElement) =>
    within(row)
      .getAllByRole('button')
      .map((b) => b.textContent);

  it.each([
    ['the Super Admin', 'ADMIN' as TestRole],
    ['the Documentation Team', DOCUMENTATION_TEAM],
  ])('%s gets Excel and PDF (list) of the figures, beside the title', async (_who, role) => {
    const calls = mockAs(role);
    const saved = saving();
    renderAt('/manage/dashboard');
    await screen.findByRole('region', { name: 'District' });
    const row = screen.getByRole('heading', { name: 'Dashboard' }).parentElement!;
    expect(exportButtons(row)).toEqual(['Export to Excel', 'Export PDF (list)']);
    await userEvent.click(within(row).getByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await userEvent.click(within(row).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved).toEqual([`IPP_Dashboard_${today}.xlsx`, `IPP_Dashboard_${today}.pdf`]);
    expect(calls.filter((c) => /export/.test(c.path))).toEqual([
      { path: '/manage/dashboard/export.xlsx', query: {} },
      { path: '/manage/dashboard/export.pdf', query: { layout: 'list' } },
    ]);
  });

  it('of the Centre Auditor carry the chosen educational status', async () => {
    const calls = mockAs(CENTRE_AUDITOR);
    const saved = saving();
    renderAt('/manage/dashboard?educational_status=Final%20Year');
    await screen.findByRole('navigation', { name: 'Your work' });
    const row = screen.getByRole('heading', { name: 'Dashboard' }).parentElement!;
    await userEvent.click(within(row).getByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await userEvent.click(within(row).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(calls.filter((c) => /export/.test(c.path))).toEqual([
      { path: '/manage/dashboard/export.xlsx', query: { educational_status: 'Final Year' } },
      { path: '/manage/dashboard/export.pdf', query: { educational_status: 'Final Year', layout: 'list' } },
    ]);
  });

  it('says why an export failed', async () => {
    mockAs(DOCUMENTATION_TEAM, () => json(409, { message: 'Nothing to export yet.' }));
    const saved = saving();
    renderAt('/manage/dashboard');
    await screen.findByRole('region', { name: 'District' });
    await userEvent.click(screen.getByRole('button', { name: 'Export PDF (list)' }));
    expect(await screen.findByText('Nothing to export yet.')).toBeInTheDocument();
    expect(saved).toEqual([]);
    expect(screen.getByRole('button', { name: 'Export PDF (list)' })).toBeEnabled();
  });
});
