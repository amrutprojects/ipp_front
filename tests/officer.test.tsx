import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../src/App';
import { resetAppHeader, showAppHeader } from '../src/appHeader';
import { homeOf } from '../src/pages/manage/ManageLayout';
import { TO_DECIDE_POLL_MS } from '../src/pages/manage/officer/SarthiFrame';
import type {
  ApplicationDetail,
  ApplicationRow,
  ApprovalEvent,
  ApprovalSummary,
  BatchRow,
  ChainState,
  DashboardFigures,
  Stage,
} from '../src/pages/manage/officer/types';
import type { Admin, ManageUser, Role } from '../src/types';
import { adminOf, type TestRole } from './admins';

/*
 * The officers' approval chain in the panel (/manage/officer, Sarthi's IPP Approvals): who sees the menu, the list's tabs, the
 * approve and reject dialogs and their reasons, read-only for officer.view alone, the Super Admin deciding only at SUPER_ADMIN,
 * the documents' preview, the approval chain, and a Divisional Officer's districts on the Users page.
 */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const PUNE = { id: '11111111-1111-4111-8111-111111111111', name: 'Pune' };
const BATCH_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NO_ONE: Record<Stage, number> = { AUDITOR: 0, DIVISION: 0, COEP: 0, HEAD_OFFICE: 0, SUPER_ADMIN: 0, APPROVED: 0 };
const counts = (over: Partial<Record<Stage, number>> = {}) => ({ ...NO_ONE, ...over });

const summary = (over: Partial<ApprovalSummary> = {}): ApprovalSummary => ({
  stages: ['DIVISION'],
  districts: [PUNE],
  headOfficeEnabled: true,
  toDecide: 12,
  sentBack: 2,
  counts: counts({ DIVISION: 12, COEP: 20, APPROVED: 3 }),
  views: { TO_DECIDE: 12, SENT_ON: 23, SENT_BACK: 4, ALL: 39 },
  chain: { division: true, coep: true, headOffice: true },
  ...over,
});
const readOnlySummary = (over: Partial<ApprovalSummary> = {}) => summary({ stages: [], districts: null, toDecide: 0, sentBack: 0, ...over });

const event = (over: Partial<ApprovalEvent> = {}): ApprovalEvent => ({
  event: 'RECEIVED',
  from: null,
  to: 'DIVISION',
  reason: null,
  by: 'IPP',
  role: null,
  at: '2026-11-20T05:00:00.000Z',
  ...over,
});
const row = (over: Partial<ApplicationRow> = {}): ApplicationRow => ({
  id: 'app-1',
  registrationId: 'IPP-000001',
  registrationNumber: '202611200001',
  name: 'Asha Patil',
  mobile: '9876543210',
  email: 'asha@example.invalid',
  district: PUNE,
  category: 'OBC',
  centre: 'Shivajinagar Centre',
  technology: 'Data Analytics',
  stage: 'DIVISION',
  stageLabel: 'With Divisional Officer',
  stageUpdatedAt: '2026-11-20T05:00:00.000Z',
  batch: { id: BATCH_ID, code: 'IPP-B-0001', name: 'Pune 1', centre: { code: 'SHV', name: 'Shivajinagar Centre' } },
  documents: { uploaded: 4, verified: 3 },
  lastEvent: event(),
  canDecide: true,
  reasonRequired: false,
  ...over,
});
const detail = (over: Partial<ApplicationDetail> = {}): ApplicationDetail => ({
  ...row(),
  aadhaar: '234567891234',
  formDistrict: 'Pune',
  submittedAt: '2026-11-18T05:00:00.000Z',
  auditor: { approvedAt: '2026-11-19T05:00:00.000Z', by: 'Auditor One', reason: 'Every document verified' },
  fields: [
    { key: 'father', step: 1, labelEn: 'Father name', labelMr: 'वडिलांचे नाव', type: 'TEXT', text: 'Suresh' },
    { key: 'qualification', step: 2, labelEn: 'Qualification', labelMr: 'शैक्षणिक पात्रता', type: 'SELECT', text: 'B.Sc' },
  ],
  documentList: [
    {
      code: 'PHOTO',
      name: 'Photo',
      nameMr: null,
      required: true,
      kind: 'DOCUMENT',
      file: { name: 'photo.png', mime: 'image/png', size: 2048, uploadedAt: '2026-11-18T05:00:00.000Z' },
      verified: true,
      verifiedAt: '2026-11-19T05:00:00.000Z',
      verifiedBy: 'Auditor One',
    },
    {
      code: 'CASTE CERT',
      name: 'Caste certificate',
      nameMr: null,
      required: true,
      kind: 'DOCUMENT',
      file: { name: 'caste.pdf', mime: 'application/pdf', size: 3 * 1024 * 1024, uploadedAt: '2026-11-18T05:00:00.000Z' },
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
    },
    { code: 'PAN', name: 'PAN card', nameMr: null, required: false, kind: 'DOCUMENT', file: null, verified: false, verifiedAt: null, verifiedBy: null },
  ],
  edits: [],
  history: [event()],
  approveTo: { stage: 'COEP', label: 'With COEP' },
  rejectTo: { stage: 'AUDITOR', label: 'With TP Auditor' },
  ...over,
});
const batch = (over: Partial<BatchRow> = {}): BatchRow => ({
  id: BATCH_ID,
  code: 'IPP-B-0001',
  name: 'Pune 1',
  district: PUNE,
  centre: { code: 'SHV', name: 'Shivajinagar Centre' },
  size: 30,
  startDate: '2026-12-01',
  endDate: '2027-02-28',
  deliveryMode: 'OFFLINE',
  technology: 'Data Analytics',
  sentBy: 'Auditor One',
  receivedAt: '2026-11-20T05:00:00.000Z',
  status: 'NOT_STARTED',
  students: 2,
  stages: counts({ DIVISION: 2 }),
  toDecide: 2,
  ...over,
});
const FIGURES: DashboardFigures = {
  districts: null,
  pipeline: { received: 40, auditorApproved: 35, divisionApproved: 20, coepApproved: 5, finalApproved: 3 },
  batches: { total: 2, ongoing: 1, ended: 0 },
  inTraining: 2,
  courses: [{ name: 'Data Analytics', applications: 10, enrolled: 3 }],
  centres: [{ code: 'SHV', name: 'Shivajinagar Centre', applications: 10, enrolled: 3, batches: 1 }],
};
const CHAIN: ChainState = { division: true, coep: true, headOffice: true, updatedAt: null, updatedBy: null };
const page = (items: unknown[]) => ({ data: items, meta: { page: 1, limit: 25, total: items.length, totalPages: 1 } });

interface Opts {
  role?: TestRole;
  admin?: Admin;
  summary?: ApprovalSummary;
  rows?: ApplicationRow[];
  detail?: ApplicationDetail;
  /* GET /batches/:id. */
  batchRow?: BatchRow;
  /* GET /batches. */
  batches?: BatchRow[];
  /* GET …/export.xlsx: this answer instead of the workbook (an error, or one still on its way). */
  exportAnswer?: () => Response | Promise<Response>;
  /* The answer of a write: the detail after it, or an error. */
  approve?: () => Response;
  reject?: () => Response;
}
type Call = { method: string; path: string; query: URLSearchParams; body: unknown };

/* GET /manage/officer/genders: Masters → Dropdown lists → GENDER ("Transgender" is named "Others" there). */
const GENDERS = [
  { id: 'a0000000-0000-4000-8000-000000000000', name: 'Male' },
  { id: 'a1111111-1111-4111-8111-111111111111', name: 'Female' },
  { id: 'a2222222-2222-4222-8222-222222222222', name: 'Others' },
];

function mockApi(opts: Opts = {}) {
  const calls: Call[] = [];
  const me = opts.admin ?? adminOf(opts.role ?? 'ADMIN');
  let chain = { ...CHAIN };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://x');
    const path = decodeURIComponent(url.pathname.replace(/^.*\/edp/, ''));
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, query: url.searchParams, body });
    const O = '/manage/officer';
    if (path === '/manage/me') return json(200, { data: me });
    if (path === '/manage/notifications') return json(200, { ...page([]), meta: { page: 1, limit: 20, total: 0, totalPages: 1, unread: 0 } });
    if (path === `${O}/summary`) return json(200, { data: opts.summary ?? summary() });
    if (path === `${O}/dashboard`) return json(200, { data: FIGURES });
    if (path === `${O}/districts`) return json(200, { data: [{ ...PUNE, code: 'PN' }, { id: '22222222-2222-4222-8222-222222222222', name: 'Satara', code: 'ST' }] });
    if (path === `${O}/centres`) return json(200, { data: [{ code: 'SHV', name: 'Shivajinagar Centre' }] });
    if (path === `${O}/genders`) return json(200, { data: GENDERS });
    if (path === `${O}/applications` && method === 'GET') return json(200, page(opts.rows ?? [row()]));
    if (path === `${O}/applications/export.xlsx` || path === `${O}/batches/export.xlsx`) {
      if (opts.exportAnswer) return opts.exportAnswer();
      const list = path.includes('batches') ? 'Batches' : 'Applications';
      return new Response(new Blob(['xlsx']), {
        status: 200,
        headers: { 'Content-Disposition': `attachment; filename="IPP_Officer_${list}_2026-12-13.xlsx"` },
      });
    }
    /* The PDFs: without a name (the page names them). */
    if ([`${O}/applications/export.pdf`, `${O}/batches/export.pdf`].includes(path))
      return opts.exportAnswer ? opts.exportAnswer() : new Response(new Blob(['%PDF']), { status: 200 });
    if (path === `${O}/applications/app-1`) return json(200, { data: opts.detail ?? detail() });
    if (path.startsWith(`${O}/applications/app-1/documents/`)) return new Response(new Blob(['file'], { type: 'application/octet-stream' }), { status: 200 });
    if (path === `${O}/applications/app-1/approve` || path === `${O}/applications/app-2/approve`)
      return opts.approve?.() ?? json(200, { data: detail({ stage: 'COEP', stageLabel: 'With COEP', canDecide: false }) });
    if (path === `${O}/applications/app-1/reject`) return opts.reject?.() ?? json(200, { data: detail({ stage: 'AUDITOR', stageLabel: 'With TP Auditor', canDecide: false }) });
    if (path === `${O}/approve`) return json(200, { data: { approved: 1, skipped: 0, applications: [] } });
    if (path === `${O}/batches` && method === 'GET') return json(200, page(opts.batches ?? [batch()]));
    if (path === `${O}/batches/${BATCH_ID}`) return json(200, { data: opts.batchRow ?? batch() });
    if (path === `${O}/officers`) return json(200, { data: { officers: [{ id: 'u-do', name: 'Divya Officer', email: 'do@example.invalid', isActive: true, districts: [PUNE] }], withoutOfficer: [] } });
    if (path === `${O}/chain` && method === 'PUT') {
      chain = { ...chain, ...(body as Partial<ChainState>) };
      return json(200, { data: { ...chain, moved: 3 } });
    }
    if (path === `${O}/chain`) return json(200, { data: chain });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}
const writes = (calls: Call[]) => calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.path, c.body]);
const lastQuery = (calls: Call[], path: string) => [...calls].reverse().find((c) => c.path === path && c.method === 'GET')?.query;

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Where />
    </MemoryRouter>,
  );
const where = () => screen.getByTestId('where').textContent;
const links = (name: string) => within(screen.getByRole('navigation', { name })).getAllByRole('link').map((a) => a.textContent);

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  localStorage.setItem('edp.manage.token', 'manage-token');
  URL.createObjectURL = vi.fn(() => 'blob:doc');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetAppHeader();
});

describe('Approvals in the menu', () => {
  it('"Final approved candidates: View" keeps an officer in the frame; the badge is the letters without a CMS logo', async () => {
    mockApi({ role: ['officer.view', 'officer.division', 'final_approved.view'] });
    renderAt('/manage/officer');
    const menu = await screen.findByRole('complementary', { name: 'Menu' });
    const badge = menu.querySelector('.sa-sb-logo')!;
    expect(badge).toHaveTextContent('IPP');
    expect(badge.querySelector('img')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Tracking panel sections' })).not.toBeInTheDocument();
  });

  it('the badge shows the CMS right-hand logo (else the left one), decorative', async () => {
    const logo = (side: string) => ({ path: `/app-header/logos/${side}`, version: '7' });
    showAppHeader({ logos: { left: logo('left'), right: logo('right') } });
    mockApi({ role: ['officer.view', 'officer.coep'] });
    const { unmount } = renderAt('/manage/officer');
    let badge = (await screen.findByRole('complementary', { name: 'Menu' })).querySelector('.sa-sb-logo')!;
    expect(badge).toHaveAttribute('aria-hidden', 'true');
    expect(badge.querySelector('img')).toHaveAttribute('alt', '');
    expect(badge.querySelector('img')!.getAttribute('src')).toMatch(/\/app-header\/logos\/right\?v=7$/);
    unmount();

    showAppHeader({ logos: { left: logo('left'), right: null } });
    renderAt('/manage/officer');
    badge = (await screen.findByRole('complementary', { name: 'Menu' })).querySelector('.sa-sb-logo')!;
    expect(badge.querySelector('img')!.getAttribute('src')).toMatch(/\/app-header\/logos\/left\?v=7$/);
  });

  it("an officer whose permissions are only officer.* sees Sarthi's frame: its menu, top bar and breadcrumbs, without Officers", async () => {
    mockApi({ role: ['officer.view', 'officer.coep'] });
    renderAt('/manage/officer');
    expect(await screen.findByRole('heading', { name: 'COEP Dashboard' })).toBeInTheDocument();
    /* Sarthi's sidebar: IPP Approvals → IPP Dashboard and Applications; not the panel's sections. */
    const menu = within(screen.getByRole('complementary', { name: 'Menu' }));
    expect(menu.getByText('Internship & Placement')).toBeInTheDocument();
    expect(menu.queryByText(/Sarthi/i)).not.toBeInTheDocument();
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual(['IPP Dashboard', 'Applications', 'Collapse']);
    expect(menu.getByRole('button', { name: 'IPP Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('navigation', { name: 'Tracking panel sections' })).not.toBeInTheDocument();
    /* Sarthi's pills under the title, and its breadcrumbs. */
    expect(links('IPP approvals')).toEqual(['Dashboard', 'Applications', 'Batches']);
    expect(screen.getByRole('link', { name: 'IPP Approvals' })).toHaveAttribute('href', '/manage/officer');
    await waitFor(() => expect(document.title).toBe('COEP Dashboard — IPP Approvals'));

    /* The top bar's user menu: who is signed in, the role, and Sign out. */
    await userEvent.click(screen.getByRole('button', { name: /Program Admin/ }));
    const account = within(screen.getByRole('dialog', { name: 'Account' }));
    expect(account.getByText('Custom', { selector: '.sa-badge' })).toBeInTheDocument();
    expect(account.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it("in Sarthi's frame the list has Sarthi's pager and a Batch filter with a search box", async () => {
    const calls = mockApi({ role: ['officer.view', 'officer.division'] });
    renderAt('/manage/officer/applications');
    await waitFor(() => expect(document.title).toBe('IPP applications — IPP Approvals'));
    const pager = await screen.findByRole('navigation', { name: 'Pagination' });
    expect(within(pager).getAllByRole('button').map((b) => b.textContent)).toEqual(['‹', '1 / 1', '›']);
    expect(within(pager).getByRole('button', { name: '1 / 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText(/^Showing/).textContent).toBe('Showing 1–1 of 1');

    await userEvent.click(screen.getByRole('button', { name: 'Batch' }));
    const search = screen.getByRole('combobox', { name: 'Search batch' });
    expect(search).toHaveFocus();
    await waitFor(() =>
      expect(within(screen.getByRole('listbox', { name: 'batch' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['All batches', 'IPP-B-0001 · Pune 1']),
    );
    await userEvent.type(search, 'zzz');
    expect(screen.getByRole('status')).toHaveTextContent('Nothing matches “zzz”.');
    await userEvent.clear(search);
    await userEvent.type(search, 'pune');
    await userEvent.click(screen.getByRole('option', { name: 'IPP-B-0001 · Pune 1' }));
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.get('batchId')).toBe(BATCH_ID));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Batch' })).toHaveTextContent('IPP-B-0001 · Pune 1');
  });

  it.each<[TestRole, string]>([
    [['officer.view'], '/manage/officer'],
    [['officer.division'], '/manage/officer'],
    [['officer.coep'], '/manage/officer'],
    [['officer.head_office'], '/manage/officer'],
    [['batches.view', 'officer.view'], '/manage/batches'],
  ])('the first page of %j is %s', (role, home) => {
    expect(homeOf(adminOf(role))).toBe(home);
  });

  it('the Super Admin sees Approvals, with Officers', async () => {
    mockApi();
    renderAt('/manage/officer/batches');
    expect(await screen.findByRole('heading', { name: 'IPP Batches' })).toBeInTheDocument();
    await waitFor(() => expect(links('Tracking panel sections')).toContain('Approvals'));
    expect(links('Approvals')).toEqual(['Dashboard', 'Applications', 'Batches', 'Officers']);
  });

  it('a user without an officer permission has no Approvals and is sent away from it', async () => {
    mockApi({ role: ['batches.view'] });
    renderAt('/manage/officer/applications');
    await waitFor(() => expect(where()).toBe('/manage/batches'));
    expect(links('Tracking panel sections')).not.toContain('Approvals');
  });

  it('an officer is sent away from the Super Admin’s Officers page', async () => {
    mockApi({ role: ['officer.view', 'officer.division'] });
    renderAt('/manage/officer/officers');
    await waitFor(() => expect(where()).toBe('/manage/officer'));
  });
});

describe('"To decide" in the top bar', () => {
  const OFFICER: TestRole = ['officer.view', 'officer.coep'];
  const summaryCalls = (calls: Call[]) => calls.filter((c) => c.path === '/manage/officer/summary').length;
  afterEach(() => vi.useRealTimers());

  it('shows how many forms wait for the officer, and opens the To decide list', async () => {
    const calls = mockApi({ role: OFFICER });
    renderAt('/manage/officer');
    const decide = await screen.findByRole('link', { name: 'To decide: 12 forms wait for your decision (2 sent back to you)' });
    expect(decide).toHaveAttribute('href', '/manage/officer/applications?view=TO_DECIDE');
    expect(decide).toHaveTextContent('To decide12');
    /* Read only: it asks, never writes. */
    expect(writes(calls)).toEqual([]);
    await userEvent.click(decide);
    await waitFor(() => expect(where()).toBe('/manage/officer/applications?view=TO_DECIDE'));
  });

  it('says when no form waits, and asks again every minute', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const opts: Opts = { role: OFFICER, summary: summary({ toDecide: 0, sentBack: 0 }) };
    const calls = mockApi(opts);
    renderAt('/manage/officer/applications');
    const decide = await screen.findByRole('link', { name: 'To decide: no form waits for your decision' });
    expect(decide).toHaveTextContent(/^To decide$/);
    /* A batch reaches the officer: the count shows within a minute, without reloading the page. */
    opts.summary = summary({ toDecide: 1, sentBack: 0 });
    const before = summaryCalls(calls);
    act(() => vi.advanceTimersByTime(TO_DECIDE_POLL_MS));
    expect(await screen.findByRole('link', { name: 'To decide: 1 form waits for your decision' })).toHaveTextContent('To decide1');
    expect(summaryCalls(calls)).toBe(before + 1);
  });

  it('is not shown to a login that only reads', async () => {
    mockApi({ role: ['officer.view'], summary: readOnlySummary(), rows: [row({ canDecide: false })] });
    renderAt('/manage/officer/applications');
    await screen.findByRole('link', { name: 'Asha Patil' });
    expect(screen.queryByRole('link', { name: /^To decide:/ })).not.toBeInTheDocument();
  });
});

describe('The applications list', () => {
  it('shows the four tabs with their counts, opens To decide, and asks the API for the tab chosen', async () => {
    const calls = mockApi({ role: ['officer.view', 'officer.division'] });
    renderAt('/manage/officer/applications');
    const tabs = await screen.findByRole('group', { name: 'Applications' });
    expect(within(tabs).getAllByRole('button').map((b) => b.textContent)).toEqual(['To decide 12', 'Sent on 23', 'Sent back 4', 'All 39']);
    expect(within(tabs).getByRole('button', { name: /To decide/ })).toHaveAttribute('aria-pressed', 'true');
    await screen.findByRole('link', { name: 'Asha Patil' });
    expect(lastQuery(calls, '/manage/officer/applications')?.get('view')).toBe('TO_DECIDE');
    expect(screen.getByText('Applications that wait for your decision now.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Asha Patil, IPP-000001' })).toBeInTheDocument();
    /* No 'You decide as …' line: the page's own text only. */
    expect(screen.queryByText(/You decide as/)).not.toBeInTheDocument();
    expect(screen.getByText('Student forms of the 3 Month Internship Placement Program (IPP).')).toBeInTheDocument();

    await userEvent.click(within(tabs).getByRole('button', { name: /Sent back/ }));
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.get('view')).toBe('SENT_BACK'));
    expect(where()).toContain('view=SENT_BACK');
    expect(screen.getByText('Applications that a rejection has sent back below your level.')).toBeInTheDocument();
    /* Nothing to choose in Sent back. */
    expect(screen.queryByRole('button', { name: 'Approve selected' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Select Asha Patil/ })).not.toBeInTheDocument();
  });

  it('offers Approve and Reject only on the rows the API says are the user’s to decide', async () => {
    mockApi({ role: ['officer.division'], rows: [row(), row({ id: 'app-2', name: 'Ravi More', registrationId: 'IPP-000002', canDecide: false, stage: 'COEP', stageLabel: 'With COEP' })] });
    renderAt('/manage/officer/applications?view=ALL');
    await screen.findByRole('link', { name: 'Ravi More' });
    expect(screen.getAllByRole('button', { name: /^Approve Asha Patil/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Approve Ravi More/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Reject Ravi More/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Ravi More, IPP-000002' })).toBeDisabled();
  });
});

describe('Approve and reject', () => {
  it('a first approval asks for no reason, names the next authority and sends no reason', async () => {
    const calls = mockApi({ role: ['officer.division'] });
    renderAt('/manage/officer/applications');
    await userEvent.click(await screen.findByRole('button', { name: /^Approve Asha Patil/ }));
    const dialog = screen.getByRole('dialog', { name: 'Approve — Asha Patil (IPP-000001)' });
    expect(dialog).toHaveTextContent(
      'Are you sure you want to approve this application? Once approved, the application will be forwarded to the COEP for further review and approval.',
    );
    expect(within(dialog).queryByLabelText(/Approval reason/)).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve application' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes(calls)).toEqual([['POST', '/manage/officer/applications/app-1/approve', {}]]);
    expect(await screen.findByText('Asha Patil (IPP-000001) approved. Now: With COEP.')).toBeInTheDocument();
  });

  it('a second approval (reasonRequired) needs a reason of 3–500 characters', async () => {
    const calls = mockApi({ role: ['officer.division'], rows: [row({ reasonRequired: true })] });
    renderAt('/manage/officer/applications');
    await userEvent.click(await screen.findByRole('button', { name: /^Approve Asha Patil/ }));
    const dialog = screen.getByRole('dialog');
    const box = within(dialog).getByLabelText(/Approval reason/);
    const ok = within(dialog).getByRole('button', { name: 'Approve application' });
    expect(ok).toBeDisabled();
    await userEvent.type(box, 'ok');
    expect(within(dialog).getByText('Enter an approval reason of at least 3 characters')).toBeInTheDocument();
    expect(ok).toBeDisabled();
    await userEvent.type(box, ' now');
    expect(ok).toBeEnabled();
    await userEvent.click(ok);
    await waitFor(() => expect(writes(calls)).toEqual([['POST', '/manage/officer/applications/app-1/approve', { reason: 'ok now' }]]));
  });

  it('asks for the reason when the API refuses an approval without one (422), and keeps the dialog open', async () => {
    const calls = mockApi({
      role: ['officer.division'],
      approve: () => json(422, { message: 'This application was approved at your level before: give the reason.' }),
    });
    renderAt('/manage/officer/applications');
    await userEvent.click(await screen.findByRole('button', { name: /^Approve Asha Patil/ }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve application' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('This application was approved at your level before: give the reason.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Approval reason/)).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(1);
  });

  it('a rejection needs a reason of 3–500 characters and says where the application goes', async () => {
    const calls = mockApi({ role: ['officer.division'] });
    renderAt('/manage/officer/applications');
    await userEvent.click(await screen.findByRole('button', { name: /^Reject Asha Patil/ }));
    const dialog = screen.getByRole('dialog', { name: 'Reject — Asha Patil' });
    expect(dialog).toHaveTextContent('Application IPP-000001. After the rejection: With TP Auditor. The other students of the batch go on.');
    const box = within(dialog).getByLabelText(/^Reason/);
    const reject = within(dialog).getByRole('button', { name: 'Reject application' });
    expect(reject).toBeDisabled();
    await userEvent.type(box, '  ab  ');
    expect(within(dialog).getByText('Enter a reason of at least 3 characters')).toBeInTheDocument();
    expect(reject).toBeDisabled();
    await userEvent.clear(box);
    await userEvent.click(box);
    await userEvent.paste('x'.repeat(501));
    expect(within(dialog).getByText('The reason can have at most 500 characters')).toBeInTheDocument();
    expect(within(dialog).getByText('501 / 500')).toBeInTheDocument();
    expect(reject).toBeDisabled();
    await userEvent.clear(box);
    await userEvent.type(box, '  Caste certificate unreadable ');
    expect(reject).toBeEnabled();
    await userEvent.click(reject);
    await waitFor(() => expect(writes(calls)).toEqual([['POST', '/manage/officer/applications/app-1/reject', { reason: 'Caste certificate unreadable' }]]));
    expect(await screen.findByText('Asha Patil (IPP-000001) rejected. Now: With TP Auditor.')).toBeInTheDocument();
  });

  it('approves the chosen applications together', async () => {
    const calls = mockApi({ role: ['officer.division'] });
    renderAt('/manage/officer/applications');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select Asha Patil, IPP-000001' }));
    await userEvent.click(screen.getByRole('button', { name: 'Approve selected' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve applications' });
    expect(dialog).toHaveTextContent('Are you sure you want to approve this application?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve 1' }));
    await waitFor(() => expect(writes(calls)).toEqual([['POST', '/manage/officer/approve', { ids: ['app-1'] }]]));
    expect(await screen.findByText('1 application approved.')).toBeInTheDocument();
  });
});

describe('Read only: officer.view alone', () => {
  it('the list has no tabs, no choosing and no decisions', async () => {
    const calls = mockApi({ role: ['officer.view'], summary: readOnlySummary(), rows: [row({ canDecide: false })] });
    renderAt('/manage/officer/applications');
    await screen.findByRole('link', { name: 'Asha Patil' });
    expect(screen.getByText('Read only.')).toBeInTheDocument();
    expect(screen.getByText('Your role sees the applications but does not decide on them.')).toBeInTheDocument();
    expect(screen.queryByText(/You see these applications|You decide as/)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Applications' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Reject/ })).not.toBeInTheDocument();
    expect(lastQuery(calls, '/manage/officer/applications')?.get('view')).toBe('ALL');
  });

  it('the application has no Approve or Reject, and says it is not waiting for the user', async () => {
    mockApi({ role: ['officer.view'], summary: readOnlySummary(), detail: detail({ canDecide: false, approveTo: null, rejectTo: null }) });
    renderAt('/manage/officer/applications/app-1');
    expect(await screen.findByRole('heading', { name: /Asha Patil/ })).toBeInTheDocument();
    expect(screen.getByText('This application is not waiting for your decision. Now: With Divisional Officer.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
    /* An officer sees the role, not the name, of who decided. */
    expect(screen.getByRole('region', { name: 'Application' })).not.toHaveTextContent('Auditor One');
    /* No dates or times on a student's page: who, not when (the fixture has them on submission, approval, verification and history). */
    const page = document.querySelector('main')!;
    expect(page).not.toHaveTextContent(/\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2} (Nov|Dec)[a-z]* 2026/);
    expect(page).not.toHaveTextContent(/\d{1,2}:\d{2}/);
    expect(screen.getByRole('region', { name: 'Application' })).toHaveTextContent('Approved by the TP AuditorTP Auditor');
    expect(screen.getByRole('region', { name: 'Application' })).not.toHaveTextContent(/^Submitted/m);
    /* The mobile number, the e-mail and the Aadhaar number in full, as on every login's screens. */
    const summary = screen.getByRole('region', { name: 'Application' });
    for (const text of ['9876543210', 'asha@example.invalid', '234567891234']) expect(summary).toHaveTextContent(text);
  });

  it('an officer login sees no approval history and no names, also with "Final approved candidates: View"', async () => {
    /* The approval history is on nobody's Approvals page, the Super Admin's neither. */
    const history = [event({ event: 'APPROVED', from: 'DIVISION', to: 'COEP', by: 'Prasad Pawar', role: 'Divisional Officer' }), event()];
    mockApi({ role: ['officer.view', 'officer.coep', 'final_approved.view'], detail: detail({ history }) });
    renderAt('/manage/officer/applications/app-1');
    expect(await screen.findByRole('heading', { name: /Asha Patil/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'History' })).not.toBeInTheDocument();
    expect(document.querySelector('main')).not.toHaveTextContent('Prasad Pawar');
    expect(screen.getByRole('region', { name: 'Application' })).not.toHaveTextContent('Auditor One');
  });

  it('lists no corrections by the TP Auditor; the form shows the corrected values', async () => {
    const edits = [{ at: '2026-11-19T06:00:00.000Z', by: 'Auditor One', changes: [{ key: 'taluka', label: 'Taluka', from: 'Nashik', to: 'Nashikk' }] }];
    mockApi({ detail: detail({ edits }) });
    renderAt('/manage/officer/applications/app-1');
    expect(await screen.findByRole('heading', { name: /Asha Patil/ })).toBeInTheDocument();
    expect(screen.queryByText('Corrections by the TP Auditor')).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Corrected by' })).not.toBeInTheDocument();
    expect(screen.queryByText('The Auditor has corrected nothing in this form.')).not.toBeInTheDocument();
  });

  it("shows the form's dates as DD/MM/YYYY and its months as MM/YYYY", async () => {
    const fields: ApplicationDetail['fields'] = [
      { key: 'date_of_birth', step: 1, labelEn: 'Date of Birth', labelMr: 'जन्मतारीख', type: 'DATE', text: '2002-06-01' },
      { key: 'passing_month', step: 2, labelEn: 'Month of passing', labelMr: 'उत्तीर्ण महिना', type: 'MONTH', text: '2024-06' },
    ];
    mockApi({ detail: detail({ fields }) });
    renderAt('/manage/officer/applications/app-1');
    const value = async (label: string) => (await screen.findByText(label, { selector: 'dt' })).nextElementSibling;
    expect(await value('Date of Birth')).toHaveTextContent(/^01\/06\/2002$/);
    expect(await value('Month of passing')).toHaveTextContent(/^06\/2024$/);
  });

  it('the Super Admin sees no approval history there either', async () => {
    const history = [event({ event: 'APPROVED', from: 'DIVISION', to: 'COEP', by: 'Prasad Pawar', role: 'Divisional Officer' }), event()];
    mockApi({ detail: detail({ history }) });
    renderAt('/manage/officer/applications/app-1');
    expect(await screen.findByRole('heading', { name: /Asha Patil/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'History' })).not.toBeInTheDocument();
  });
});

describe('The Super Admin decides only at SUPER_ADMIN', () => {
  it('approves the forms waiting for the Super Admin only, as the final approval', async () => {
    const calls = mockApi({
      summary: summary({ stages: ['SUPER_ADMIN'], districts: null, headOfficeEnabled: false, chain: { division: true, coep: true, headOffice: false } }),
      rows: [
        row({ id: 'app-2', name: 'Meera Shinde', registrationId: 'IPP-000002', stage: 'SUPER_ADMIN', stageLabel: 'With Super Admin' }),
        row({ stage: 'DIVISION', canDecide: false }),
        row({ id: 'app-3', name: 'Kiran Jadhav', registrationId: 'IPP-000003', stage: 'COEP', stageLabel: 'With COEP', canDecide: false }),
      ],
    });
    renderAt('/manage/officer/applications?view=ALL');
    await screen.findByRole('link', { name: 'Meera Shinde' });
    expect(screen.queryByText(/You decide as/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Approve (Meera|Asha|Kiran)/ }).map((b) => b.textContent)).toEqual(['Approve Meera Shinde']);
    await userEvent.click(screen.getByRole('button', { name: /^Approve Meera Shinde/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Once approved, this will be its final approval.');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve application' }));
    await waitFor(() => expect(writes(calls)).toEqual([['POST', '/manage/officer/applications/app-2/approve', {}]]));
  });

  it('with Head Office approval on, the Super Admin only reads', async () => {
    mockApi({ summary: readOnlySummary(), rows: [row({ canDecide: false })] });
    renderAt('/manage/officer/applications');
    await screen.findByRole('link', { name: 'Asha Patil' });
    expect(screen.getByText('Head Office approval is on: the Head Officer gives the final approval.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();
  });
});

describe('The application’s documents', () => {
  it('previews each uploaded document from the officer’s endpoint, with Previous and Next', async () => {
    const calls = mockApi({ role: ['officer.division'] });
    renderAt('/manage/officer/applications/app-1');
    const docs = await screen.findByRole('region', { name: 'Documents' });
    expect(docs).toHaveTextContent('1 of 2 uploaded verified');
    await userEvent.click(within(docs).getByRole('button', { name: 'Preview Photo' }));
    const dialog = screen.getByRole('dialog', { name: 'Photo — 1 of 2' });
    expect(await within(dialog).findByRole('img', { name: 'photo.png' })).toHaveAttribute('src', 'blob:doc');
    expect(calls.some((c) => c.path === '/manage/officer/applications/app-1/documents/PHOTO')).toBe(true);
    expect(within(dialog).getByRole('button', { name: 'Previous document' })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next document' }));
    expect(await screen.findByRole('dialog', { name: 'Caste certificate — 2 of 2' })).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/officer/applications/app-1/documents/CASTE CERT')).toBe(true));
    expect(screen.getByRole('button', { name: 'Next document' })).toBeDisabled();
  });

  it('zooms the document in and out (buttons, or the keys + − 0), from 50% to 300%; the next document opens at 100%', async () => {
    mockApi({ role: ['officer.division'] });
    renderAt('/manage/officer/applications/app-1');
    const docs = await screen.findByRole('region', { name: 'Documents' });
    await userEvent.click(within(docs).getByRole('button', { name: 'Preview Photo' }));
    const dialog = screen.getByRole('dialog', { name: 'Photo — 1 of 2' });
    const img = await within(dialog).findByRole('img', { name: 'photo.png' });
    const zoom = within(dialog).getByRole('group', { name: 'Zoom' });
    const zoomIn = within(zoom).getByRole('button', { name: 'Zoom in' });
    const zoomOut = within(zoom).getByRole('button', { name: 'Zoom out' });
    /* Opens fitted in the box. */
    expect(within(zoom).getByRole('button', { name: 'Zoom 100%: back to 100%' })).toBeDisabled();
    expect(img.style.width).toBe('');
    await userEvent.click(zoomIn);
    await userEvent.click(zoomIn);
    expect(within(zoom).getByRole('button', { name: 'Zoom 150%: back to 100%' })).toHaveTextContent('150%');
    /* Not measured in a test page: a share of the box's width; the box scrolls. */
    expect(img).toHaveStyle({ width: '150%', maxWidth: 'none' });
    expect(img.parentElement).toHaveClass('oa-doc-body', 'zoomed');
    for (let i = 0; i < 6; i++) await userEvent.click(zoomIn);
    expect(within(zoom).getByRole('button', { name: 'Zoom 300%: back to 100%' })).toBeInTheDocument();
    expect(zoomIn).toBeDisabled();
    await userEvent.click(within(zoom).getByRole('button', { name: 'Zoom 300%: back to 100%' }));
    expect(img.style.width).toBe('');
    await userEvent.click(zoomOut);
    await userEvent.click(zoomOut);
    expect(within(zoom).getByRole('button', { name: 'Zoom 50%: back to 100%' })).toBeInTheDocument();
    expect(zoomOut).toBeDisabled();
    /* The keys. */
    await userEvent.keyboard('+');
    expect(within(zoom).getByRole('button', { name: 'Zoom 75%: back to 100%' })).toBeInTheDocument();
    await userEvent.keyboard('0');
    expect(within(zoom).getByRole('button', { name: 'Zoom 100%: back to 100%' })).toBeInTheDocument();
    await userEvent.keyboard('=');
    await userEvent.keyboard('-');
    await userEvent.keyboard('+');
    expect(within(zoom).getByRole('button', { name: 'Zoom 125%: back to 100%' })).toBeInTheDocument();
    /* The next document (a PDF) opens at 100%, and zooms by the size of its frame. */
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next document' }));
    const next = await screen.findByRole('dialog', { name: 'Caste certificate — 2 of 2' });
    const frame = await within(next).findByTitle('caste.pdf');
    expect(within(next).getByRole('button', { name: 'Zoom 100%: back to 100%' })).toBeInTheDocument();
    expect(frame.style.width).toBe('');
    await userEvent.click(within(next).getByRole('button', { name: 'Zoom in' }));
    expect(frame).toHaveStyle({ width: '125%' });
  });
});

describe('The approval chain (Super Admin)', () => {
  it('shows the chain and switches a level off after saying where its forms go', async () => {
    const calls = mockApi();
    renderAt('/manage/officer/officers');
    expect(await screen.findByRole('heading', { name: 'Divisional Officer Mapping' })).toBeInTheDocument();
    expect(await screen.findByText('Auditor → Divisional Officer → COEP → Head Office')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: 'COEP approval' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Switch COEP approval off' });
    expect(dialog).toHaveTextContent('Forms waiting with the COEP will move to Head Office.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(writes(calls)).toEqual([['PUT', '/manage/officer/chain', { coep: false }]]));
    expect(await screen.findByText(/Approval chain saved: Auditor → Divisional Officer → Head Office\. 3 waiting applications moved\./)).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: 'COEP approval' })).toHaveAttribute('aria-checked', 'false');
  });

  it('Head Office off: the COEP gives the final approval and the forms waiting with Head Office are final approved', async () => {
    const calls = mockApi();
    renderAt('/manage/officer/officers');
    await userEvent.click(await screen.findByRole('switch', { name: 'Head Office approval' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Switch Head Office approval off' });
    expect(dialog).toHaveTextContent(
      'Off: the COEP gives the final approval. Forms waiting with Head Office are final approved now, and their batches go back to their Auditor to be started.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(writes(calls)).toEqual([['PUT', '/manage/officer/chain', { headOffice: false }]]));
    expect(await screen.findByText(/Approval chain saved: Auditor → Divisional Officer → COEP. 3 waiting applications moved./)).toBeInTheDocument();
  });

  it('any two levels can be off, never all three: the only level on cannot be switched off', async () => {
    mockApi();
    renderAt('/manage/officer/officers');
    for (const name of ['Divisional Officer approval', 'Head Office approval']) {
      await userEvent.click(await screen.findByRole('switch', { name }));
      await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Switch off' }));
      await waitFor(() => expect(screen.getByRole('switch', { name })).toHaveAttribute('aria-checked', 'false'));
    }
    expect(await screen.findByText(/Approval chain saved: Auditor → COEP./)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'COEP approval' })).toBeDisabled();
    expect(screen.getByText('The only level that is on: it cannot be switched off.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Head Office approval' })).toBeEnabled();
  });

  it('the dashboard leaves out a level that is off', async () => {
    mockApi({ role: ['officer.view', 'officer.head_office'], summary: summary({ stages: ['HEAD_OFFICE'], counts: counts({ COEP: 20, APPROVED: 3 }), chain: { division: false, coep: true, headOffice: true } }) });
    renderAt('/manage/officer');
    const where = await screen.findByRole('region', { name: 'Where the applications are' });
    expect(within(where).queryByText('With Divisional Officer')).not.toBeInTheDocument();
    expect(within(where).getByText('With COEP')).toBeInTheDocument();
    const pipeline = await screen.findByRole('list', { name: 'Approval pipeline' });
    expect(within(pipeline).queryByText('Division approved')).not.toBeInTheDocument();
    expect(within(pipeline).getByText('COEP approved')).toBeInTheDocument();
  });
});

describe('The Stage filter of Applications', () => {
  const choices = async () => {
    const select = await screen.findByRole('combobox', { name: 'Stage' });
    return within(select).getAllByRole('option').map((o) => o.textContent);
  };

  it('never offers With Super Admin; every level that is on is offered', async () => {
    mockApi();
    renderAt('/manage/officer/applications');
    expect(await choices()).toEqual([
      'All stages',
      'With TP Auditor',
      'With Divisional Officer',
      'With COEP',
      'With Head Office',
      'Final approved',
      'Auditor approved',
      'Division approved',
      'COEP approved',
    ]);
  });

  it('leaves out a level switched off in the approval chain: its "With …" and its "… approved"', async () => {
    mockApi({ summary: summary({ stages: ['COEP'], districts: null, chain: { division: false, coep: true, headOffice: false } }) });
    renderAt('/manage/officer/applications');
    expect(await choices()).toEqual(['All stages', 'With TP Auditor', 'With COEP', 'Final approved', 'Auditor approved', 'COEP approved']);
  });

  it('COEP switched off: no With COEP, no COEP approved', async () => {
    mockApi({ summary: summary({ chain: { division: true, coep: false, headOffice: true } }) });
    renderAt('/manage/officer/applications');
    const offered = await choices();
    expect(offered).not.toContain('With COEP');
    expect(offered).not.toContain('COEP approved');
    expect(offered).toContain('With Divisional Officer');
  });

  it('a link to a stage that is not offered keeps it chosen and listed, so the filter shows what is applied', async () => {
    mockApi({ summary: summary({ stages: ['COEP'], districts: null, chain: { division: false, coep: true, headOffice: true } }) });
    renderAt('/manage/officer/applications?view=ALL&stage=DIVISION');
    const select = await screen.findByRole('combobox', { name: 'Stage' });
    expect(select).toHaveValue('DIVISION');
    expect(await choices()).toContain('With Divisional Officer');
    expect(await choices()).not.toContain('With Super Admin');
  });
});

describe('The Gender filter of Applications', () => {
  it('offers the genders of the master and sends the one chosen; Reset drops it', async () => {
    const calls = mockApi();
    renderAt('/manage/officer/applications?view=ALL');
    const gender = await screen.findByRole('combobox', { name: 'Gender' });
    await waitFor(() => expect(within(gender).getAllByRole('option').map((o) => o.textContent)).toEqual(['All genders', 'Male', 'Female', 'Others']));
    expect(lastQuery(calls, '/manage/officer/applications')?.has('genderId')).toBe(false);
    await userEvent.selectOptions(gender, 'Female');
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.get('genderId')).toBe(GENDERS[1]!.id));
    expect(where()).toContain(`gender=${GENDERS[1]!.id}`);
    expect(writes(calls)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.has('genderId')).toBe(false));
    expect(gender).toHaveValue('');
  });

  it('is on a batch\'s page too, within that batch', async () => {
    const calls = mockApi();
    renderAt(`/manage/officer/batches/${BATCH_ID}?gender=${GENDERS[0]!.id}`);
    const gender = await screen.findByRole('combobox', { name: 'Gender' });
    await waitFor(() => expect(gender).toHaveValue(GENDERS[0]!.id));
    await waitFor(() => {
      const q = lastQuery(calls, '/manage/officer/applications');
      expect(q?.get('genderId')).toBe(GENDERS[0]!.id);
      expect(q?.get('batchId')).toBe(BATCH_ID);
    });
  });
});

describe('The "Disability Above 40%" filter of Applications', () => {
  it('offers All, Yes and No, sends the one chosen (also to Export to Excel); Reset drops it', async () => {
    const calls = mockApi();
    renderAt('/manage/officer/applications?view=ALL');
    const disability = await screen.findByRole('combobox', { name: 'Disability Above 40%' });
    expect(within(disability).getAllByRole('option').map((o) => o.textContent)).toEqual(['All', 'Yes', 'No']);
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')).toBeTruthy());
    expect(lastQuery(calls, '/manage/officer/applications')?.has('disability')).toBe(false);
    await userEvent.selectOptions(disability, 'No');
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.get('disability')).toBe('No'));
    expect(where()).toContain('disability=No');
    expect(writes(calls)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.has('disability')).toBe(false));
    expect(disability).toHaveValue('');
  });

  it('is on a batch\'s page too, within that batch; a value that is not Yes or No is not sent', async () => {
    const calls = mockApi();
    renderAt(`/manage/officer/batches/${BATCH_ID}?disability=Yes`);
    const disability = await screen.findByRole('combobox', { name: 'Disability Above 40%' });
    await waitFor(() => expect(disability).toHaveValue('Yes'));
    await waitFor(() => {
      const q = lastQuery(calls, '/manage/officer/applications');
      expect(q?.get('disability')).toBe('Yes');
      expect(q?.get('batchId')).toBe(BATCH_ID);
    });
  });

  it('ignores a value in the address that is not Yes or No', async () => {
    const calls = mockApi();
    renderAt('/manage/officer/applications?view=ALL&disability=maybe');
    const disability = await screen.findByRole('combobox', { name: 'Disability Above 40%' });
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')).toBeTruthy());
    expect(lastQuery(calls, '/manage/officer/applications')?.has('disability')).toBe(false);
    expect(disability).toHaveValue('');
  });
});

describe('Export to Excel of the officers\' lists', () => {
  /* The files saved by the browser, by name. */
  function saving() {
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    return saved;
  }
  const exportsOf = (calls: Call[], list: string) => calls.filter((c) => c.path === `/manage/officer/${list}/export.xlsx`);

  it('Applications: beside Reset, every page of the list as filtered, searched and sorted; writes nothing', async () => {
    const calls = mockApi({ role: ['officer.view', 'officer.coep'] });
    const saved = saving();
    renderAt(`/manage/officer/applications?view=ALL&gender=${GENDERS[1]!.id}&q=Asha&sort=name&dir=DESC&page=2`);
    const button = await screen.findByRole('button', { name: 'Export to Excel' });
    expect(button.previousElementSibling).toHaveTextContent('Reset');
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.get('genderId')).toBe(GENDERS[1]!.id));
    await userEvent.click(button);
    await waitFor(() => expect(saved).toEqual(['IPP_Officer_Applications_2026-12-13.xlsx']));
    const [sent] = exportsOf(calls, 'applications');
    expect(Object.fromEntries(sent!.query)).toEqual({ view: 'ALL', genderId: GENDERS[1]!.id, search: 'Asha', sortBy: 'name', sortOrder: 'DESC' });
    expect(writes(calls)).toEqual([]);
  });

  it('Batches: with its filters, without the page', async () => {
    const calls = mockApi({ role: ['officer.view', 'officer.head_office'] });
    const saved = saving();
    renderAt('/manage/officer/batches?status=ONGOING&page=3');
    await userEvent.click(await screen.findByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toEqual(['IPP_Officer_Batches_2026-12-13.xlsx']));
    expect(Object.fromEntries(exportsOf(calls, 'batches')[0]!.query)).toEqual({ status: 'ONGOING' });
  });

  it('a batch\'s page exports the applications of that batch', async () => {
    const calls = mockApi();
    saving();
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(exportsOf(calls, 'applications')).toHaveLength(1));
    expect(exportsOf(calls, 'applications')[0]!.query.get('batchId')).toBe(BATCH_ID);
  });

  it('says it is preparing the file, sends one request for two clicks, and gives the server\'s reason when it fails', async () => {
    let answer: (r: Response) => void = () => undefined;
    const calls = mockApi({ exportAnswer: () => new Promise<Response>((resolve) => (answer = resolve)) });
    renderAt('/manage/officer/batches');
    const button = await screen.findByRole('button', { name: 'Export to Excel' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Preparing Excel…' })).toBeDisabled();
    expect(exportsOf(calls, 'batches')).toHaveLength(1);
    answer(json(409, { message: 'There are more rows than one Excel sheet can hold. Narrow the filters and export again.', error: { code: 'EXPORT_TOO_LARGE' } }));
    expect(await screen.findByText('There are more rows than one Excel sheet can hold. Narrow the filters and export again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeEnabled();
  });
});

describe('Export PDF of the officers\' lists', () => {
  function saving() {
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    return saved;
  }
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sentTo = (calls: Call[], path: string) => calls.filter((c) => c.path === path).map((c) => Object.fromEntries(c.query));

  it('Applications: PDF (list) and PDF (details) after Excel, with the same query as the Excel and the layout', async () => {
    const calls = mockApi({ role: ['officer.view', 'officer.coep'] });
    const saved = saving();
    renderAt(`/manage/officer/applications?view=ALL&gender=${GENDERS[1]!.id}&q=Asha&sort=name&dir=DESC&page=2`);
    const excel = await screen.findByRole('button', { name: 'Export to Excel' });
    expect(excel.nextElementSibling).toHaveTextContent('Export PDF (list)');
    expect(excel.nextElementSibling!.nextElementSibling).toHaveTextContent('Export PDF (details)');
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.get('genderId')).toBe(GENDERS[1]!.id));
    await userEvent.click(screen.getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await userEvent.click(screen.getByRole('button', { name: 'Export PDF (details)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved).toEqual([`IPP_Officer_Applications_${today}.pdf`, `IPP_Officer_Applications_Details_${today}.pdf`]);
    const query = { view: 'ALL', genderId: GENDERS[1]!.id, search: 'Asha', sortBy: 'name', sortOrder: 'DESC' };
    expect(sentTo(calls, '/manage/officer/applications/export.pdf')).toEqual([
      { ...query, layout: 'list' },
      { ...query, layout: 'details' },
    ]);
    expect(writes(calls)).toEqual([]);
  });

  it('a batch\'s page: the PDFs are of the applications of that batch', async () => {
    const calls = mockApi();
    saving();
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Export PDF (details)' }));
    await waitFor(() => expect(sentTo(calls, '/manage/officer/applications/export.pdf')).toHaveLength(1));
    expect(sentTo(calls, '/manage/officer/applications/export.pdf')[0]).toMatchObject({ batchId: BATCH_ID, layout: 'details' });
  });

  it('Batches: PDF (list) only, with the list\'s filters, without the page', async () => {
    const calls = mockApi({ role: ['officer.view', 'officer.head_office'] });
    const saved = saving();
    renderAt('/manage/officer/batches?status=ONGOING&page=3');
    await screen.findByRole('button', { name: 'Export to Excel' });
    expect(screen.queryByRole('button', { name: 'Export PDF (details)' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toEqual([`IPP_Officer_Batches_${today}.pdf`]));
    expect(sentTo(calls, '/manage/officer/batches/export.pdf')).toEqual([{ status: 'ONGOING', layout: 'list' }]);
  });

  it('the dashboard\'s "By centre" has no export, for every officer', async () => {
    const officers: TestRole[] = [['officer.view', 'officer.head_office'], ['officer.view', 'officer.coep'], ['officer.view', 'officer.division']];
    for (const role of officers) {
      const calls = mockApi({ role });
      const { unmount } = renderAt('/manage/officer?centre=SHV');
      const card = await screen.findByRole('region', { name: 'By centre' });
      expect(within(card).queryAllByRole('button')).toEqual([]);
      expect(calls.filter((c) => /export/.test(c.path))).toEqual([]);
      unmount();
      vi.restoreAllMocks();
    }
  });
});

describe('Batch Approval Status on the officers\' Batches', () => {
  it('comes before Batch status: a line per level that has approved, with its day and 24-hour time; a level partly done as n/m', async () => {
    const line = (level: 'AUDITOR' | 'DIVISION' | 'COEP' | 'HEAD_OFFICE', name: string, at: string | null, approved = 2) => ({ level, name, approved, students: 2, at });
    mockApi({
      role: ['officer.view', 'officer.coep'],
      batches: [
        batch({
          approvalStatus: {
            lines: [
              line('AUDITOR', 'TP Auditor', '2027-01-10T06:00:00.000Z'),
              line('DIVISION', 'Divisional Officer', '2027-01-15T06:00:00.000Z'),
              line('COEP', 'COEP', null, 1),
            ],
          },
        }),
        batch({
          id: 'b-2',
          code: 'IPP-B-0002',
          name: 'Pune 2',
          approvalStatus: {
            lines: [
              line('AUDITOR', 'TP Auditor', '2027-01-10T06:00:00.000Z'),
              line('DIVISION', 'Divisional Officer', '2027-01-15T06:00:00.000Z'),
              line('COEP', 'COEP', '2027-01-20T06:00:00.000Z'),
              /* 10:45 UTC is 16:15 in India. */
              line('HEAD_OFFICE', 'Sarthi / Head Office', '2027-01-25T10:45:00.000Z'),
            ],
          },
        }),
        /* An older API. */
        batch({ id: 'b-3', code: 'IPP-B-0003', name: 'Pune 3' }),
      ],
    });
    renderAt('/manage/officer/batches');
    const table = await screen.findByRole('table', { name: 'Batches' });
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Batch', 'District', 'Centre', 'Students', 'Batch Approval Status', 'Batch status', 'Where they are now', 'To decide', 'Actions']);
    const cell = (name: string) => within(within(table).getByRole('row', { name: new RegExp(name) })).getAllByRole('cell')[4]!;
    expect(cell('Pune 1')).toHaveTextContent(/^TP Auditor Approved – 10\/01\/2027, 11:30Divisional Officer Approved – 15\/01\/2027, 11:30COEP: 1\/2$/);
    expect(within(cell('Pune 1')).getByText('COEP: 1/2')).toHaveAttribute('title', 'COEP has approved 1 of the 2 students');
    expect(cell('Pune 2')).toHaveTextContent(
      /^TP Auditor Approved – 10\/01\/2027, 11:30Divisional Officer Approved – 15\/01\/2027, 11:30COEP Approved – 20\/01\/2027, 11:30Sarthi \/ Head Office Approved – 25\/01\/2027, 16:15$/,
    );
    expect(cell('Pune 3')).toHaveTextContent(/^—$/);
  });
});

describe('No "Approved by COEP" on a batch', () => {
  it('shows none, even when COEP has approved every student of the batch', async () => {
    mockApi({ role: ['officer.view', 'officer.head_office'], batchRow: batch({ students: 30, stages: counts({ HEAD_OFFICE: 30 }), toDecide: 30, coepApproved: 30 }) });
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await screen.findByRole('heading', { name: 'Pune 1' })).toBeInTheDocument();
    expect(screen.queryByText(/Approved by COEP/)).not.toBeInTheDocument();
  });
});

describe('The batch status on a batch', () => {
  const status = async () => {
    await screen.findByRole('heading', { name: /Pune 1/ });
    return screen.getByText('Batch status').nextElementSibling;
  };

  it('says the batch is not started yet, with its planned dates', async () => {
    mockApi({ batchRow: batch({ status: 'NOT_STARTED' }) });
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await status()).toHaveTextContent('Not started · planned 01/12/2026 to 28/02/2027');
  });

  it('says the batch is ongoing, with its dates', async () => {
    mockApi({ batchRow: batch({ status: 'ONGOING', startedAt: '2026-12-01T04:30:00.000Z' }) });
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await status()).toHaveTextContent('Ongoing · 01/12/2026 to 28/02/2027');
    expect(screen.getByText('Ongoing')).toHaveClass('badge', 'tone-green');
  });

  it('says the day the batch ended, without the time', async () => {
    mockApi({ batchRow: batch({ status: 'ENDED', startedAt: '2026-12-01T04:30:00.000Z', endedAt: '2027-02-28T10:00:00.000Z' }) });
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await status()).toHaveTextContent(/^Ended · on 28\/02\/2027$/);
  });

  it('takes the day where the program is run (Asia/Kolkata), not UTC', async () => {
    /* 20:00 UTC on 28/02 is 01:30 on 01/03 in India. */
    mockApi({ batchRow: batch({ status: 'ENDED', startedAt: '2026-12-01T04:30:00.000Z', endedAt: '2027-02-28T20:00:00.000Z' }) });
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await status()).toHaveTextContent(/^Ended · on 01\/03\/2027$/);
  });

  it('shows a dash with an older API that does not say', async () => {
    mockApi({ batchRow: batch({ status: undefined }) });
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await status()).toHaveTextContent(/^—$/);
  });

  it('shows the status alone when the user may not see the dates (the API sends none)', async () => {
    const none = { startDate: null, endDate: null, startedAt: null, endedAt: null };
    mockApi({ role: ['officer.view', 'officer.head_office'], batchRow: batch({ status: 'ONGOING', ...none }) });
    const view = renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await status()).toHaveTextContent(/^Ongoing$/);
    view.unmount();
    vi.restoreAllMocks();
    mockApi({ role: ['officer.view', 'officer.head_office'], batchRow: batch({ status: 'ENDED', ...none }) });
    renderAt(`/manage/officer/batches/${BATCH_ID}`);
    expect(await status()).toHaveTextContent(/^Ended$/);
  });
});

describe('The officer dashboard has no TP Auditor figure', () => {
  it('leaves out With TP Auditor, even when forms are there', async () => {
    mockApi({ role: ['officer.view', 'officer.division'], summary: summary({ counts: counts({ AUDITOR: 5, DIVISION: 12, APPROVED: 3 }) }) });
    renderAt('/manage/officer');
    const where = await screen.findByRole('region', { name: 'Where the applications are' });
    expect(within(where).queryByText('With TP Auditor')).not.toBeInTheDocument();
    expect(within(where).getByText('With Divisional Officer')).toBeInTheDocument();
  });
});

describe('Where the applications are and the Stage filter, by login and Divisional Officer on or off', () => {
  const ON = { division: true, coep: true, headOffice: true };
  const DO_OFF = { division: false, coep: true, headOffice: true };
  const CASES = [
    { who: 'COEP', role: ['officer.view', 'officer.coep'], stages: ['COEP'], chain: ON, shown: ['With Divisional Officer', 'With COEP'] },
    { who: 'COEP', role: ['officer.view', 'officer.coep'], stages: ['COEP'], chain: DO_OFF, shown: ['With COEP'] },
    { who: 'HO', role: ['officer.view', 'officer.head_office'], stages: ['HEAD_OFFICE'], chain: ON, shown: ['With Divisional Officer', 'With COEP', 'With Head Office', 'Final approved'] },
    { who: 'HO', role: ['officer.view', 'officer.head_office'], stages: ['HEAD_OFFICE'], chain: DO_OFF, shown: ['With COEP', 'With Head Office', 'Final approved'] },
  ] as const;
  /* Forms at every stage, the Auditor's and the old Super Admin's included: what is shown does not follow the counts. */
  const EVERYWHERE = counts({ AUDITOR: 4, DIVISION: 6, COEP: 8, HEAD_OFFICE: 11, SUPER_ADMIN: 1, APPROVED: 3 });

  for (const c of CASES) {
    const config = `${c.who} (DO ${c.chain.division ? 'ON' : 'OFF'})`;
    const setup = () =>
      mockApi({ role: [...c.role], summary: summary({ stages: [...c.stages], districts: null, counts: EVERYWHERE, chain: c.chain }) });

    it(`${config}: the dashboard counts ${c.shown.join(', ')}`, async () => {
      setup();
      renderAt('/manage/officer');
      const where = await screen.findByRole('region', { name: 'Where the applications are' });
      expect(within(where).getAllByRole('link').map((a) => a.querySelector('.kpi-t')?.textContent)).toEqual([...c.shown]);
    });

    it(`${config}: the Stage filter offers ${c.shown.join(', ')}`, async () => {
      setup();
      renderAt('/manage/officer/applications?view=ALL');
      const select = await screen.findByRole('combobox', { name: 'Stage' });
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All stages', ...c.shown]);
    });
  }

  it('a stage chosen in the Stage filter asks the API for it', async () => {
    const calls = setupCoep();
    renderAt('/manage/officer/applications?view=ALL');
    const select = await screen.findByRole('combobox', { name: 'Stage' });
    await userEvent.selectOptions(select, 'With COEP');
    await waitFor(() => expect(lastQuery(calls, '/manage/officer/applications')?.get('stage')).toBe('COEP'));
    expect(select).toHaveValue('COEP');
  });

  it('a link of the dashboard (Final approved, Auditor approved) stays chosen in the filter', async () => {
    setupCoep();
    renderAt('/manage/officer/applications?view=ALL&past=AUDITOR');
    const select = await screen.findByRole('combobox', { name: 'Stage' });
    expect(select).toHaveValue('past:AUDITOR');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All stages', 'With Divisional Officer', 'With COEP', 'Auditor approved']);
  });

  it('a Divisional Officer has no With TP Auditor either', async () => {
    mockApi({ role: ['officer.view', 'officer.division'], summary: summary({ counts: EVERYWHERE }) });
    renderAt('/manage/officer/applications?view=ALL');
    const select = await screen.findByRole('combobox', { name: 'Stage' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'All stages',
      'With Divisional Officer',
      'With COEP',
      'With Head Office',
      'Final approved',
    ]);
  });

  it('the Super Admin still sees every stage, With TP Auditor included', async () => {
    mockApi({ summary: summary({ stages: ['SUPER_ADMIN'], districts: null, counts: EVERYWHERE }) });
    renderAt('/manage/officer');
    const where = await screen.findByRole('region', { name: 'Where the applications are' });
    expect(within(where).getByText('With TP Auditor')).toBeInTheDocument();
  });

  function setupCoep() {
    return mockApi({ role: ['officer.view', 'officer.coep'], summary: summary({ stages: ['COEP'], districts: null, counts: EVERYWHERE, chain: ON }) });
  }
});

describe('An officer whose level is switched off', () => {
  const OFF = { division: false, coep: true, headOffice: true };

  it('a Divisional Officer sees their own dashboard, not the Head Office’s, and is told the level is off', async () => {
    mockApi({ role: ['officer.view', 'officer.division'], summary: readOnlySummary({ districts: [PUNE], chain: OFF }) });
    renderAt('/manage/officer');
    expect(await screen.findByRole('heading', { name: 'Divisional Officer Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Head Office Dashboard' })).not.toBeInTheDocument();
    expect(screen.getByText('Divisional Officer approval is switched off.')).toBeInTheDocument();
    expect(
      screen.getByText(/The Super Admin switched it off in the approval chain, so you decide no applications now: new batches go straight to COEP\. You still see the applications of your districts\./),
    ).toBeInTheDocument();
    expect(screen.queryByText('Your role sees the applications but does not decide on them.')).not.toBeInTheDocument();
  });

  it('the note is on the Applications list too', async () => {
    mockApi({ role: ['officer.view', 'officer.division'], summary: readOnlySummary({ districts: [PUNE], chain: OFF }), rows: [row({ canDecide: false })] });
    renderAt('/manage/officer/applications');
    expect(await screen.findByText('Divisional Officer approval is switched off.')).toBeInTheDocument();
  });

  it('a user who also holds a level that is on sees only that one’s dashboard', async () => {
    mockApi({ role: ['officer.view', 'officer.division', 'officer.head_office'], summary: summary({ stages: ['HEAD_OFFICE'], districts: null, chain: OFF }) });
    renderAt('/manage/officer');
    expect(await screen.findByRole('heading', { name: 'Head Office Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Dashboard of' })).not.toBeInTheDocument();
    expect(screen.queryByText(/approval is switched off/)).not.toBeInTheDocument();
  });

  it('officer.view alone still gets the Head Office dashboard', async () => {
    mockApi({ role: ['officer.view'], summary: readOnlySummary({ chain: OFF }) });
    renderAt('/manage/officer');
    expect(await screen.findByRole('heading', { name: 'Head Office Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Your role sees the applications but does not decide on them.')).toBeInTheDocument();
  });
});

describe('The dashboards show only what IPP records', () => {
  const NOT_RECORDED = /Certified|Placed|Placement|Assessments|Avg\. score|Certification|In final assessment|certified/;
  /* What names them on the page, other than the menu's brand and the note under the charts. */
  const notRecorded = () =>
    screen.queryAllByText(NOT_RECORDED).map((e) => e.textContent).filter((t) => t !== 'Internship & Placement' && !t?.startsWith('Click a figure'));

  it('COEP: batches, candidates in training and the courses (applications vs enrolled); no certification or assessment', async () => {
    mockApi({ role: ['officer.view', 'officer.coep'], summary: summary({ stages: ['COEP'] }) });
    renderAt('/manage/officer');
    expect(await screen.findByText('Candidates in training')).toBeInTheDocument();
    expect(screen.getByText('Batches ongoing')).toBeInTheDocument();
    expect(screen.getByText('Course-wise: applications vs enrolled')).toBeInTheDocument();
    expect(screen.getAllByText('Data Analytics').length).toBeGreaterThan(0);
    expect(notRecorded()).toEqual([]);
    expect(screen.getByText(/certification and placement are not recorded in IPP yet, so they are not shown/)).toBeInTheDocument();
  });

  it('Head Office: applications, approved, batches and the pipeline; no placement or certification', async () => {
    mockApi({ role: ['officer.view', 'officer.head_office'], summary: summary({ stages: ['HEAD_OFFICE'] }) });
    renderAt('/manage/officer');
    expect(await screen.findByRole('list', { name: 'Approval pipeline' })).toBeInTheDocument();
    expect(screen.getByText('Received from IPP')).toBeInTheDocument();
    expect(notRecorded()).toEqual([]);
  });
});

describe('Users: a Divisional Officer’s districts', () => {
  const ROLES: Role[] = [
    { id: 'r-do', name: 'Divisional Officer', description: null, is_super: false, is_active: true, permissions: ['officer.view', 'officer.division'], users: 0, active_users: 0, created_at: '', updated_at: '' },
    { id: 'r-coep', name: 'COEP', description: null, is_super: false, is_active: true, permissions: ['officer.view', 'officer.coep'], users: 0, active_users: 0, created_at: '', updated_at: '' },
  ];
  const USER: ManageUser = {
    id: 'u-do',
    name: 'Divya Officer',
    username: 'divya',
    email: 'do@example.invalid',
    mobile: null,
    role: { id: 'r-do', name: 'Divisional Officer', is_super: false },
    all_centres: true,
    centres: [],
    permissions: [],
    districts: [PUNE],
    is_active: true,
    last_login_at: null,
    created_at: '2026-11-01T00:00:00Z',
  };
  function mockUsers() {
    const calls = mockApi();
    const officer = vi.mocked(globalThis.fetch).getMockImplementation()!;
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const path = new URL(String(input), 'http://x').pathname.replace(/^.*\/edp/, '');
      if (path === '/manage/roles') return json(200, { data: ROLES });
      if (path === '/manage/centres') return json(200, page([]));
      if (path === '/manage/permissions') return json(200, { data: [] });
      if (path === '/manage/users/u-do' && (init?.method ?? 'GET') === 'GET') return json(200, { data: USER });
      if (path === '/manage/users/u-do') {
        calls.push({ method: init!.method!, path, query: new URLSearchParams(), body: JSON.parse(String(init!.body)) });
        return json(200, { data: USER });
      }
      return officer(input, init);
    });
    return calls;
  }

  it('shows the districts for a role with officer.division and sends district_ids', async () => {
    const calls = mockUsers();
    renderAt('/manage/users/u-do/edit');
    const pune = await screen.findByRole('checkbox', { name: /Pune/ });
    expect(screen.getByRole('heading', { name: 'Districts' })).toBeInTheDocument();
    expect(pune).toBeChecked();
    await userEvent.click(screen.getByRole('checkbox', { name: /Satara/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ district_ids: [PUNE.id, '22222222-2222-4222-8222-222222222222'] }));
  });

  it('has no districts for a role without officer.division', async () => {
    const calls = mockUsers();
    renderAt('/manage/users/u-do/edit');
    const role = await screen.findByLabelText(/^Role/);
    await screen.findByRole('checkbox', { name: /Pune/ });
    await userEvent.selectOptions(role, 'r-coep');
    expect(screen.queryByRole('heading', { name: 'Districts' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toBeDefined());
    expect(calls.find((c) => c.method === 'PATCH')?.body).not.toHaveProperty('district_ids');
  });
});
