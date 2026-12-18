import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import ApproveDialog from '../src/pages/manage/ApproveDialog';
import { capacityText } from '../src/pages/manage/BatchCapacity';
import type {
  ActionState,
  Applicant,
  ApplicantDetail,
  Approval,
  Batch,
  BatchDetail,
  BatchMember,
  BatchOptions,
  BatchTransfer,
  Form,
} from '../src/types';
import { access, CENTRE_ALL, type TestRole } from './admins';

/*
 * Clear history, Change batch, the batch transfer history, a batch's saved capacity and Add candidates (plan: Clear History,
 * Change Batch; Appendix A2). The API decides when each action is on: the panel shows it, with the reason when it is off.
 */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const PUNE = 'd1111111-1111-4111-8111-111111111111';
const SATARA = 'd2222222-2222-4222-8222-222222222222';
type Call = { method: string; url: string; body: unknown };

/* The API's reasons (Appendix A2). */
const WHY = {
  DIVISION: 'This application is currently under Divisional Officer approval.',
  COEP: 'This application is currently under COEP approval.',
  HEAD_OFFICE: 'This application is currently under Head Officer approval.',
  ADMIN: 'This application is currently under Super Admin approval.',
  APPROVED: 'This application has final approval and is locked.',
  WITH_CANDIDATE: 'This application is with the candidate for correction.',
  NOTHING: 'There is no approval or rejection history to clear.',
  NO_BATCH: 'This application is not in a batch.',
};
const on: ActionState = { allowed: true, reason: null };
const off = (reason: string): ActionState => ({ allowed: false, reason });

const approval = (over: Partial<Approval> = {}): Approval => ({
  stage: null,
  stage_label: null,
  stage_updated_at: null,
  approved_at: null,
  approved_by: null,
  last_event: null,
  register_id: null,
  batch: { id: 'b1', name: 'Pune Batch 1', district_id: PUNE, district: 'Pune' },
  actions: { clear_history: on, change_batch: on },
  ...over,
});
const member = (id: string, name: string, over: Partial<Approval> = {}): BatchMember => ({
  id,
  name,
  email: `${id}@example.com`,
  mobile_number: '9000000000',
  registration_id: `IPP-0000${id.slice(1)}`,
  register_id: null,
  district: 'Pune',
  category: null,
  centre: 'Pune Centre',
  documents_verified: true,
  final_verified: false,
  approval: approval(over),
});
const at = (stage: Approval['stage'], label: string, reason: string) =>
  ({ stage, stage_label: label, actions: { clear_history: off(reason), change_batch: off(reason) } }) satisfies Partial<Approval>;

/* One student per case of the plan's section 2. */
const MEMBERS: BatchMember[] = [
  member('s1', 'Div Student', at('DIVISION', 'With Divisional Officer', WHY.DIVISION)),
  member('s2', 'Coep Student', at('COEP', 'With COEP', WHY.COEP)),
  member('s3', 'Head Student', at('HEAD_OFFICE', 'With Head Office', WHY.HEAD_OFFICE)),
  member('s4', 'Super Student', at('ADMIN', 'With Super Admin', WHY.ADMIN)),
  member('s5', 'Final Student', at('APPROVED', 'Final approved', WHY.APPROVED)),
  member('s6', 'Candidate Student', { actions: { clear_history: off(WHY.WITH_CANDIDATE), change_batch: on } }),
  member('s7', 'Cleared Student', { actions: { clear_history: off(WHY.NOTHING), change_batch: on } }),
  member('s8', 'Returned Student'),
];
const BATCH: Batch = {
  id: 'b1',
  code: 'IPP-B-0001',
  name: 'Pune Batch 1',
  centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
  district: { id: PUNE, name: 'Pune' },
  students: 8,
  size: 8,
  stages: { AUDITOR: 3, DIVISION: 1, COEP: 1, HEAD_OFFICE: 1, ADMIN: 1, APPROVED: 1 },
  rejected: 0,
  created_at: '2026-11-25T10:00:00Z',
  created_by: 'Program Auditor',
  updated_at: '2026-11-25T10:00:00Z',
  updated_by: 'Program Auditor',
  run: {
    status: 'NOT_STARTED',
    ready: false,
    ready_reason: 'Starts once all 8 students are final approved (1 now).',
    started_at: null,
    started_by: null,
    ended_at: null,
    ended_by: null,
  },
  capacity: { size: 8, students: 8, remaining: 0, complete: true },
};
const DETAIL: BatchDetail = { ...BATCH, members: MEMBERS, runs: [] };

const OPTIONS: BatchOptions = {
  current: {
    id: 'b1',
    code: 'IPP-B-0001',
    name: 'Pune Batch 1',
    district: { id: PUNE, name: 'Pune' },
    centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
    size: 30,
    students: 30,
    remaining: 0,
    final_approved: 12,
    status: 'NOT_STARTED',
  },
  options: [
    {
      id: 'b5',
      code: 'IPP-B-0005',
      name: 'Batch 005',
      district: { id: PUNE, name: 'Pune' },
      centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
      size: 30,
      students: 29,
      remaining: 1,
      final_approved: 28,
      status: 'NOT_STARTED',
    },
    {
      id: 'b8',
      code: 'IPP-B-0008',
      name: 'Batch 008',
      district: { id: PUNE, name: 'Pune' },
      centre: { id: 'c2', name: 'Baramati Centre', code: null },
      size: 30,
      students: 27,
      remaining: 3,
      final_approved: 27,
      status: 'NOT_STARTED',
    },
  ],
};

/* A student waiting for a batch (Add candidates). */
const waiting = (id: string, name: string, over: Partial<Applicant> = {}): Applicant => ({
  id,
  name,
  email: `${id}@example.com`,
  mobile_number: '9000000000',
  stage: 'SUBMITTED',
  stage_label: 'Submitted',
  account_created_at: '2026-10-24T11:30:00Z',
  otp_verified_at: '2026-10-24T11:55:00Z',
  last_login_at: null,
  basic_completed_at: '2026-10-24T11:57:00Z',
  main_completed_at: '2026-10-24T12:00:00Z',
  submitted_at: '2026-10-24T12:10:00Z',
  registration_id: `IPP-1000${id.slice(1)}`,
  registration_number: null,
  district_id: PUNE,
  district: 'Pune',
  category: null,
  centre: 'Pune Centre',
  centre_id: 'c1',
  documents: { uploaded: 3, verified: 3 },
  documents_verified: true,
  final_verified: false,
  last_activity_at: '2026-10-24T12:10:00Z',
  follow_up: null,
  can_approve: false,
  can_batch: true,
  approval: approval({ stage: 'BATCH', stage_label: 'Approved: waiting for a batch', batch: null }),
  ...over,
});

/* The student page of s8 (Returned Student): back with the Auditor after a Divisional Officer rejection, in Pune Batch 1. */
const STUDENT = 's8';
const studentDetail = (over: Partial<ApplicantDetail> = {}): ApplicantDetail => ({
  account: {
    id: STUDENT,
    name: 'Returned Student',
    email: 's8@example.com',
    mobile_number: '9000000000',
    created_at: '2026-10-24T11:30:00Z',
    email_verified_at: '2026-10-24T11:55:00Z',
    last_login_at: null,
  },
  status: 'SUBMITTED',
  steps: { basic_completed_at: '2026-10-24T11:57:00Z', main_completed_at: '2026-10-24T12:00:00Z', submitted_at: '2026-10-24T12:10:00Z' },
  registration: { registration_id: 'IPP-00008', registration_number: null },
  aadhaar: null,
  form: { first_name: 'Returned', last_name: 'Student', district_id: PUNE } as unknown as Form,
  display: { district: 'Pune' },
  view_fields: [],
  documents: [],
  edits: [],
  can_edit: true,
  locked_fields: [],
  approval: approval(),
  history: [],
  active_rejection: {
    reason: 'Aadhaar copy is not readable',
    from: { stage: 'DIVISION', name: 'Divisional Officer' },
    by: 'DO Pune',
    role: 'Divisional Officer',
    at: '2026-11-28T10:00:00Z',
  },
  history_clears: [
    { at: '2026-11-29T09:00:00Z', by: 'First Auditor' },
    { at: '2026-12-01T09:00:00Z', by: 'Program Auditor' },
  ],
  ...over,
});
const ref = (id: string, code: string, name: string) => ({ id, code, name });
const TRANSFERS: BatchTransfer[] = [
  {
    id: 't1',
    original_batch: ref('b1', 'IPP-B-0001', 'Batch 001'),
    from_batch: ref('b1', 'IPP-B-0001', 'Batch 001'),
    to_batch: ref('b5', 'IPP-B-0005', 'Batch 005'),
    by: 'Program Auditor',
    at: '2026-11-30T10:00:00Z',
  },
  {
    id: 't2',
    original_batch: ref('b1', 'IPP-B-0001', 'Batch 001'),
    from_batch: ref('b5', 'IPP-B-0005', 'Batch 005'),
    to_batch: ref('b8', 'IPP-B-0008', 'Batch 008'),
    by: null,
    at: '2026-12-01T10:00:00Z',
  },
];

interface Opts {
  role?: TestRole;
  /* GET /manage/batches/b1 (called again after each change). */
  batch?: () => BatchDetail;
  batches?: Batch[];
  student?: () => ApplicantDetail;
  transfers?: () => Response;
  options?: () => Response;
  clear?: () => Response;
  move?: (body: unknown) => Response;
  waiting?: Applicant[];
  add?: (body: unknown) => Response;
}
function mockApi(opts: Opts = {}) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access(opts.role ?? 'ADMIN') } });
    if (url.includes('/manage/centres?'))
      return json(200, {
        data: [{ id: 'c1', name: 'Pune Centre', code: 'PUN', districtId: PUNE, districtName: 'Pune', isActive: true }],
        meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
      });
    if (url.includes('/manage/masters/TECHNOLOGY?')) return json(200, { data: [], meta: { page: 1, totalPages: 1 } });
    if (url.includes('/manage/batches?')) {
      const items = opts.batches ?? [BATCH];
      return json(200, { data: items, meta: { page: 1, limit: 25, total: items.length, totalPages: 1, size: 30 } });
    }
    if (url.endsWith('/manage/batches/b1/members') && method === 'POST') return opts.add ? opts.add(body) : json(404, {});
    if (url.endsWith('/manage/batches/b1')) return json(200, { data: opts.batch ? opts.batch() : DETAIL });
    if (url.includes('/manage/applicants?'))
      return json(200, { data: opts.waiting ?? [], meta: { page: 1, limit: 100, total: (opts.waiting ?? []).length, totalPages: 1 } });
    if (url.endsWith('/history/clear') && method === 'POST') return opts.clear ? opts.clear() : json(200, { data: { events: 2, returns: 0 } });
    if (url.endsWith('/batch-options')) return opts.options ? opts.options() : json(200, { data: OPTIONS });
    if (url.endsWith('/batch') && method === 'POST')
      return opts.move ? opts.move(body) : json(200, { data: { from: { id: 'b1', name: 'Pune Batch 1' }, to: { id: 'b5', name: 'Batch 005' } } });
    if (url.endsWith('/batch-transfers')) return opts.transfers ? opts.transfers() : json(200, { data: TRANSFERS });
    if (url.endsWith('/returns')) return json(200, { data: { enabled: false, open: null, can_return: false, returns: [] } });
    if (url.endsWith('/follow-ups')) return json(200, { data: [] });
    if (url.endsWith(`/manage/applicants/${STUDENT}`)) return json(200, { data: opts.student ? opts.student() : studentDetail() });
    if (/\/manage\/applicants\/[^/?]+$/.test(url)) return json(200, { data: { history: [] } });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
const clearButton = (name: string) => screen.getByRole('button', { name: `Clear history of ${name}` });
const changeButton = (name: string) => screen.getByRole('button', { name: `Change batch of ${name}` });
const posts = (calls: Call[], end: string) => calls.filter((c) => c.method === 'POST' && c.url.endsWith(end));
const gets = (calls: Call[], end: string) => calls.filter((c) => c.method === 'GET' && c.url.endsWith(end));

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/* ------------------------------------------------------------------------------------------------ the batch's students */

describe('Clear history and Change batch on a batch page', () => {
  it('shows both buttons for each student, off with the reason (tooltip and description) as the API says', async () => {
    mockApi();
    renderAt('/manage/batches/b1');
    await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' });
    const expected: [string, string | null, string | null][] = [
      ['Div Student', WHY.DIVISION, WHY.DIVISION],
      ['Coep Student', WHY.COEP, WHY.COEP],
      ['Head Student', WHY.HEAD_OFFICE, WHY.HEAD_OFFICE],
      ['Super Student', WHY.ADMIN, WHY.ADMIN],
      ['Final Student', WHY.APPROVED, WHY.APPROVED],
      ['Candidate Student', WHY.WITH_CANDIDATE, null],
      ['Cleared Student', WHY.NOTHING, null],
      ['Returned Student', null, null],
    ];
    for (const [name, clearWhy, changeWhy] of expected) {
      for (const [button, why] of [
        [clearButton(name), clearWhy],
        [changeButton(name), changeWhy],
      ] as const) {
        /* Both stay in the student's row, beside View and History. */
        expect(row(name)).toContainElement(button);
        if (why) {
          expect(button).toBeDisabled();
          expect(button).toHaveAttribute('title', why);
          expect(button).toHaveAccessibleDescription(why);
        } else {
          expect(button).toBeEnabled();
          expect(button).not.toHaveAttribute('title');
        }
      }
    }
  });

  it('a view-only account gets neither button', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage/batches/b1');
    await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' });
    expect(within(row('Returned Student')).getByRole('button', { name: 'History of Returned Student' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Clear history of/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Change batch of/ })).not.toBeInTheDocument();
    expect(screen.queryByText(WHY.DIVISION)).not.toBeInTheDocument();
  });

  it('clears the history after the confirmation; the page loads again and the button turns off', async () => {
    let cleared = false;
    const calls = mockApi({
      batch: () =>
        cleared
          ? { ...DETAIL, members: MEMBERS.map((m) => (m.id === 's8' ? member('s8', 'Returned Student', { actions: { clear_history: off(WHY.NOTHING), change_batch: on } }) : m)) }
          : DETAIL,
      clear: () => {
        cleared = true;
        return json(200, { data: { events: 3, returns: 1 } });
      },
    });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Clear history of Returned Student' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Clear the approval history of Returned Student?' });
    expect(dialog).toHaveTextContent(
      'The approval and rejection history of Returned Student will be cleared, for the officers too. The records are kept for audit and this cannot be undone here. The student keeps the same stage, batch, details and documents.',
    );
    /* Cancel sends nothing. */
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts(calls, '/history/clear')).toHaveLength(0);

    await userEvent.click(clearButton('Returned Student'));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Yes, clear history' }));
    expect(await screen.findByText('The approval history of Returned Student was cleared.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const [sent] = posts(calls, '/history/clear');
    expect(sent!.url).toMatch(/\/manage\/applicants\/s8\/history\/clear$/);
    expect(sent!.body).toEqual({});
    await waitFor(() => expect(clearButton('Returned Student')).toBeDisabled());
    expect(clearButton('Returned Student')).toHaveAttribute('title', WHY.NOTHING);
    expect(gets(calls, '/manage/batches/b1')).toHaveLength(2);
  });

  it('shows why the API refused a clear (409), and keeps the dialog open', async () => {
    mockApi({ clear: () => json(409, { message: WHY.DIVISION }) });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Clear history of Returned Student' }));
    const dialog = screen.getByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, clear history' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(WHY.DIVISION);
    expect(within(dialog).getByRole('button', { name: 'Yes, clear history' })).toBeEnabled();
  });

  it('shows why the API refused a clear (403)', async () => {
    mockApi({ clear: () => json(403, { message: 'You can only view: this account cannot change anything.' }) });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Clear history of Returned Student' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, clear history' }));
    expect(await screen.findByText('You can only view: this account cannot change anything.')).toBeInTheDocument();
  });
});

describe('Change batch', () => {
  it('shows the current batch and the batches with a free place, then asks, moves the student and loads the page again', async () => {
    const calls = mockApi();
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Change batch of Returned Student' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change the batch of Returned Student' });
    const current = await within(dialog).findByRole('group', { name: 'Current batch' });
    expect(current).toHaveTextContent('Pune Batch 1 (IPP-B-0001)');
    expect(current).toHaveTextContent('Centre: Pune Centre (PUN) · 30 / 30 students');
    expect(gets(calls, '/manage/applicants/s8/batch-options')).toHaveLength(1);

    const select = within(dialog).getByLabelText(/Move to batch/);
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choose a batch',
      'Batch 005 (IPP-B-0005) — 29 / 30 — 1 place free — 28 of 29 final approved',
      'Batch 008 (IPP-B-0008) — 27 / 30 — 3 places free — 27 of 27 final approved',
    ]);
    const next = within(dialog).getByRole('button', { name: 'Continue' });
    expect(next).toBeDisabled();
    /* A batch whose other students are all final approved: it waits for this one. */
    await userEvent.selectOptions(select, 'b8');
    expect(dialog).toHaveTextContent('Centre: Baramati Centre · 27 of 27 final approved. Its other students are all final approved');
    await userEvent.selectOptions(select, 'b5');
    expect(dialog).toHaveTextContent('Centre: Pune Centre (PUN) · 28 of 29 final approved');
    expect(dialog).not.toHaveTextContent('Its other students are all final approved');
    await userEvent.click(next);

    const confirm = screen.getByRole('alertdialog', { name: 'Move Returned Student from Pune Batch 1 to Batch 005?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Yes, move' }));
    expect(await screen.findByText('Returned Student was moved from Pune Batch 1 to Batch 005.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const [sent] = posts(calls, '/manage/applicants/s8/batch');
    expect(sent!.body).toEqual({ batch_id: 'b5' });
    expect(gets(calls, '/manage/batches/b1')).toHaveLength(2);
  });

  it('says so when no other batch of the district has a free place', async () => {
    mockApi({ options: () => json(200, { data: { ...OPTIONS, options: [] } }) });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Change batch of Returned Student' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('No other batch of this district has a free place.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Continue' })).toBeNull();
    await userEvent.click(within(dialog).getByText('Close', { selector: 'button' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows why a move was refused (409 "This batch is full."); Back offers the batches again', async () => {
    const calls = mockApi({ move: () => json(409, { message: 'This batch is full.' }) });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Change batch of Returned Student' }));
    await userEvent.selectOptions(await screen.findByLabelText(/Move to batch/), 'b5');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const confirm = screen.getByRole('alertdialog');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Yes, move' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('This batch is full.');
    expect(screen.queryByText(/was moved from/)).not.toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('dialog', { name: 'Change the batch of Returned Student' })).toBeInTheDocument();
    await waitFor(() => expect(gets(calls, '/batch-options')).toHaveLength(2));
  });

  it('shows why the batches cannot be offered (409)', async () => {
    mockApi({ options: () => json(409, { message: WHY.NO_BATCH }) });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Change batch of Returned Student' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(WHY.NO_BATCH);
  });
});

/* ------------------------------------------------------------------------------------------------- the student's page */

describe("Clear history, Change batch and the batch transfers on a student's page", () => {
  it('an admin gets both buttons by the approval history, the reason for correction, the latest clear and the transfers', async () => {
    const calls = mockApi();
    renderAt(`/manage/applicants/${STUDENT}`);
    const card = await screen.findByRole('region', { name: 'Approval history' });
    /* The buttons come once the signed-in account is known to be an admin. */
    expect(await within(card).findByRole('button', { name: 'Clear history of Returned Student' })).toBeEnabled();
    expect(within(card).getByRole('button', { name: 'Change batch of Returned Student' })).toBeEnabled();
    expect(card).toHaveTextContent('Reason for correction (Divisional Officer): Aadhaar copy is not readable');
    expect(card).toHaveTextContent('Approval history cleared by Program Auditor');
    expect(card).not.toHaveTextContent('First Auditor');

    const transfers = await screen.findByRole('region', { name: 'Batch transfer history' });
    expect(within(transfers).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Original batch', 'From', 'To', 'By']);
    const rows = within(transfers).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent))).toEqual([
      ['Batch 001IPP-B-0001', 'Batch 001IPP-B-0001', 'Batch 005IPP-B-0005', 'Program Auditor'],
      ['Batch 001IPP-B-0001', 'Batch 005IPP-B-0005', 'Batch 008IPP-B-0008', '—'],
    ]);
    expect(gets(calls, `/manage/applicants/${STUDENT}/batch-transfers`)).toHaveLength(1);
  });

  it('turns the buttons off with the reason the API gives', async () => {
    mockApi({
      student: () =>
        studentDetail({
          approval: approval({ stage: 'DIVISION', stage_label: 'With Divisional Officer', actions: { clear_history: off(WHY.DIVISION), change_batch: off(WHY.DIVISION) } }),
          active_rejection: null,
        }),
    });
    renderAt(`/manage/applicants/${STUDENT}`);
    const clear = await screen.findByRole('button', { name: 'Clear history of Returned Student' });
    expect(clear).toBeDisabled();
    expect(clear).toHaveAccessibleDescription(WHY.DIVISION);
    expect(changeButton('Returned Student')).toHaveAttribute('title', WHY.DIVISION);
    expect(screen.queryByText(/Reason for correction/)).not.toBeInTheDocument();
  });

  it('clears the history and moves the student from the student page; the page and the transfers load again', async () => {
    let moved = false;
    const calls = mockApi({
      transfers: () => json(200, { data: moved ? TRANSFERS : [] }),
      move: () => {
        moved = true;
        return json(200, { data: { from: { id: 'b1', name: 'Pune Batch 1' }, to: { id: 'b5', name: 'Batch 005' } } });
      },
    });
    renderAt(`/manage/applicants/${STUDENT}`);
    const transfers = await screen.findByRole('region', { name: 'Batch transfer history' });
    expect(await within(transfers).findByText('No batch transfers.')).toBeInTheDocument();

    await userEvent.click(clearButton('Returned Student'));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, clear history' }));
    expect(await screen.findByText('The approval history of Returned Student was cleared.')).toBeInTheDocument();
    expect(posts(calls, `/manage/applicants/${STUDENT}/history/clear`)[0]!.body).toEqual({});
    await waitFor(() => expect(gets(calls, `/manage/applicants/${STUDENT}`)).toHaveLength(2));

    await userEvent.click(changeButton('Returned Student'));
    await userEvent.selectOptions(await screen.findByLabelText(/Move to batch/), 'b5');
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, move' }));
    expect(await screen.findByText('Returned Student was moved from Pune Batch 1 to Batch 005.')).toBeInTheDocument();
    expect(await within(transfers).findByText('Batch 008')).toBeInTheDocument();
    expect(gets(calls, '/batch-transfers').length).toBeGreaterThanOrEqual(2);
  });

  it('says when the transfers cannot be loaded', async () => {
    mockApi({ transfers: () => json(500, { message: 'Server error' }) });
    renderAt(`/manage/applicants/${STUDENT}`);
    expect(await screen.findByText('Could not load the batch transfers.')).toBeInTheDocument();
  });

  it('a view-only account sees the reason for correction, but no buttons, no clear and no transfers (never asked for)', async () => {
    const calls = mockApi({ role: 'VIEWER' });
    renderAt(`/manage/applicants/${STUDENT}`);
    const card = await screen.findByRole('region', { name: 'Approval history' });
    /* Signed in as a viewer: the page is drawn again once the account is known. */
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/manage/me'))).toBe(true));
    await screen.findByText('Reason for correction (Divisional Officer): Aadhaar copy is not readable');
    expect(within(card).queryByRole('button', { name: /Clear history|Change batch/ })).toBeNull();
    expect(card).not.toHaveTextContent(/cleared/i);
    expect(screen.queryByRole('region', { name: 'Batch transfer history' })).toBeNull();
    expect(calls.some((c) => c.url.includes('/batch-transfers'))).toBe(false);
  });
});

/* --------------------------------------------------------------------------------------------------- capacity, adding */

describe("A batch's saved capacity", () => {
  it('says how many places are free (1, many), that adding is optional, or that the batch is complete', () => {
    expect(capacityText({ size: 30, students: 29, remaining: 1, complete: false })).toBe(
      'This batch contains 29 out of 30 candidates: 1 place free. Adding candidates is optional; it can start once every student in it is final approved.',
    );
    expect(capacityText({ size: 30, students: 25, remaining: 5, complete: false })).toBe(
      'This batch contains 25 out of 30 candidates: 5 places free. Adding candidates is optional; it can start once every student in it is final approved.',
    );
    expect(capacityText({ size: 30, students: 30, remaining: 0, complete: true })).toBe('Batch is complete.');
  });

  it('shows it on the batch page, from the batch (not from Settings)', async () => {
    const calls = mockApi({ batch: () => ({ ...DETAIL, capacity: { size: 30, students: 29, remaining: 1, complete: false } }) });
    renderAt('/manage/batches/b1');
    const block = await screen.findByRole('group', { name: 'Batch capacity' });
    expect(block).toHaveTextContent('This batch contains 29 out of 30 candidates: 1 place free. Adding candidates is optional; it can start once every student in it is final approved.');
    expect(within(block).getByRole('button', { name: 'Add candidates' })).toBeEnabled();
    expect(calls.some((c) => c.url.includes('/settings/batch'))).toBe(false);
  });

  it('offers Add candidates only to an admin, while the batch is not started and has a free place', async () => {
    mockApi();
    const a = renderAt('/manage/batches/b1');
    expect(await screen.findByRole('group', { name: 'Batch capacity' })).toHaveTextContent('Batch is complete.');
    expect(screen.queryByRole('button', { name: 'Add candidates' })).toBeNull();
    a.unmount();
    vi.restoreAllMocks();

    const open = { ...DETAIL, capacity: { size: 8, students: 6, remaining: 2, complete: false } };
    mockApi({ batch: () => ({ ...open, run: { ...BATCH.run!, status: 'ONGOING', started_at: '2026-12-01T10:00:00Z' } }) });
    const b = renderAt('/manage/batches/b1');
    expect(await screen.findByRole('group', { name: 'Batch capacity' })).toHaveTextContent('2 places free');
    expect(screen.queryByRole('button', { name: 'Add candidates' })).toBeNull();
    b.unmount();
    vi.restoreAllMocks();

    mockApi({ role: 'VIEWER', batch: () => open });
    renderAt('/manage/batches/b1');
    expect(await screen.findByRole('group', { name: 'Batch capacity' })).toHaveTextContent('2 places free');
    expect(screen.queryByRole('button', { name: 'Add candidates' })).toBeNull();
  });

  it("shows each student's technology, and warns without refusing of those who chose another than the batch's", async () => {
    const open: BatchDetail = {
      ...DETAIL,
      technology: { id: 't3', code: 'T03', name: 'Web Design' },
      capacity: { size: 8, students: 6, remaining: 2, complete: false },
    };
    const calls = mockApi({
      batch: () => open,
      waiting: [waiting('n1', 'New One', { technology: 'Web Design' }), waiting('n2', 'New Two', { technology: 'Data Analytics' })],
      add: () => json(200, { data: { ...open, students: 8, capacity: { size: 8, students: 8, remaining: 0, complete: true } } }),
    });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Add candidates' }));
    const dialog = screen.getByRole('dialog', { name: 'Add candidates to Pune Batch 1' });
    await within(dialog).findByRole('checkbox', { name: 'Add New One' });
    expect(within(dialog).getByRole('columnheader', { name: 'Technology' })).toBeInTheDocument();
    expect(within(dialog).getByRole('row', { name: /New Two/ })).toHaveTextContent('Data Analytics');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Add New One' }));
    expect(within(dialog).queryByText(/another technology/)).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Add New Two' }));
    expect(
      within(dialog).getByText('1 of 2 students chose another technology than Web Design: Data Analytics (1). This is allowed: check that it is meant.'),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 candidates' }));
    expect(await screen.findByText('2 candidates added to Pune Batch 1 and sent for officer approval.')).toBeInTheDocument();
    expect(posts(calls, '/manage/batches/b1/members')[0]!.body).toEqual({ ids: ['n1', 'n2'] });
  });

  it('adds at most the free places, of approved students of the district waiting for a batch, and shows the updated batch', async () => {
    const open: BatchDetail = { ...DETAIL, capacity: { size: 8, students: 6, remaining: 2, complete: false } };
    const calls = mockApi({
      batch: () => open,
      waiting: [
        waiting('n1', 'New One'),
        waiting('n2', 'New Two', { centre: 'Baramati Centre', centre_id: 'c2' }),
        waiting('n3', 'New Three'),
        /* Not offered: another district, documents not verified, no longer waiting. */
        waiting('n4', 'Other District', { district_id: SATARA, district: 'Satara' }),
        waiting('n5', 'Unverified', { documents_verified: false }),
        waiting('n6', 'Taken', { can_batch: false }),
      ],
      add: () =>
        json(200, {
          data: {
            ...open,
            students: 8,
            capacity: { size: 8, students: 8, remaining: 0, complete: true },
            members: [...MEMBERS, member('n1', 'New One', { stage: 'DIVISION' }), member('n2', 'New Two', { stage: 'DIVISION' })],
          },
        }),
    });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Add candidates' }));
    const dialog = screen.getByRole('dialog', { name: 'Add candidates to Pune Batch 1' });
    expect(dialog).toHaveTextContent('The batch has 2 free places: tick up to 2.');
    await within(dialog).findByRole('checkbox', { name: 'Add New One' });
    const asked = new URL(calls.find((c) => c.url.includes('/manage/applicants?'))!.url, 'http://x').searchParams;
    expect(asked.get('application_stage')).toBe('BATCH');
    expect(asked.get('district_id')).toBe(PUNE);
    expect(asked.get('documents')).toBe('VERIFIED');
    expect(within(dialog).getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))).toEqual(['Add New One', 'Add New Two', 'Add New Three']);
    const add = within(dialog).getByRole('button', { name: 'Add candidates' });
    expect(add).toBeDisabled();

    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Add New One' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Add New Two' }));
    expect(dialog).toHaveTextContent('2 of 2 selected');
    expect(dialog).toHaveTextContent('1 of 2 students chose another center');
    const third = within(dialog).getByRole('checkbox', { name: 'Add New Three' });
    expect(third).toBeDisabled();
    expect(third).toHaveAttribute('title', '2 of 2 are selected');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 candidates' }));

    expect(await screen.findByText('2 candidates added to Pune Batch 1 and sent for officer approval.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(posts(calls, '/manage/batches/b1/members')[0]!.body).toEqual({ ids: ['n1', 'n2'] });
    expect(screen.getByRole('group', { name: 'Batch capacity' })).toHaveTextContent('Batch is complete.');
    expect(screen.queryByRole('button', { name: 'Add candidates' })).toBeNull();
    expect(row('New Two')).toBeInTheDocument();
  });

  it('says when nobody can be added, and shows why the API refused', async () => {
    const open: BatchDetail = { ...DETAIL, capacity: { size: 8, students: 7, remaining: 1, complete: false } };
    mockApi({ batch: () => open });
    const a = renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Add candidates' }));
    expect(await screen.findByText('No approved student of this district with verified documents is waiting for a batch.')).toBeInTheDocument();
    a.unmount();
    vi.restoreAllMocks();

    mockApi({ batch: () => open, waiting: [waiting('n1', 'New One')], add: () => json(409, { message: 'The batch has only 1 free place.' }) });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Add candidates' }));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Add New One' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 candidate' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('The batch has only 1 free place.');
  });

  it('names the students refused, by the message of a 409 or of a wrong field; the ticks stay', async () => {
    const open: BatchDetail = { ...DETAIL, capacity: { size: 8, students: 6, remaining: 2, complete: false } };
    const one = { registration_id: 'IPP-10001', name: 'New One', reason: 'Not verified: Photo' };
    let answer = json(409, {
      message: '2 students of the selected cannot be added: every document must be verified first.',
      error: { code: 'CONFLICT', students: [one, { registration_id: 'IPP-10002', name: 'New Two', reason: 'Not verified: Signature' }] },
    });
    mockApi({ batch: () => open, waiting: [waiting('n1', 'New One'), waiting('n2', 'New Two')], add: () => answer });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Add candidates' }));
    const dialog = screen.getByRole('dialog');
    for (const name of ['Add New One', 'Add New Two']) await userEvent.click(await within(dialog).findByRole('checkbox', { name }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 candidates' }));
    let alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('2 students of the selected cannot be added: every document must be verified first.');
    expect(within(alert).getByRole('row', { name: 'IPP-10002 New Two Not verified: Signature' })).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Add New One' })).toBeChecked();

    answer = json(422, {
      message: 'Validation failed',
      error: {
        code: 'VALIDATION_ERROR',
        details: [{ field: 'body.ids', message: '1 student of the selected are not of Pune.' }],
        students: [{ ...one, reason: 'District: Satara' }],
      },
    });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add 2 candidates' }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('1 student of the selected are not of Pune.'));
    alert = within(dialog).getByRole('alert');
    expect(alert).toHaveTextContent('New One · Registration ID IPP-10001 District: Satara');
  });
});

describe('Batches list: capacity', () => {
  it('shows Capacity, Students, Remaining and Status (Complete / Incomplete) from the saved capacity', async () => {
    /* A centre's Auditor, who starts batches (the Super Admin does not). */
    mockApi({
      role: CENTRE_ALL,
      batches: [
        { ...BATCH, capacity: { size: 30, students: 29, remaining: 1, complete: false } },
        { ...BATCH, id: 'b2', name: 'Pune Batch 2', capacity: { size: 25, students: 25, remaining: 0, complete: true } },
      ],
    });
    renderAt('/manage/batches');
    const first = await screen.findByRole('row', { name: /Pune Batch 1/ });
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent);
    /* Batch Approval Status comes before Status (absent from this answer). */
    expect(heads.slice(4, 9)).toEqual(['Capacity', 'Students', 'Remaining', 'Batch Approval Status', 'Status']);
    const cells = (r: HTMLElement) => within(r).getAllByRole('cell').map((c) => c.textContent).slice(4, 9);
    expect(cells(first)).toEqual(['30', '29', '1', '—', 'Incomplete']);
    expect(cells(screen.getByRole('row', { name: /Pune Batch 2/ }))).toEqual(['25', '25', '0', '—', 'Complete']);
    /* Not ready: Start is there, disabled, with why. */
    const start = within(first).getByRole('button', { name: 'Start batch' });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription('Starts once all 8 students are final approved (1 now).');
  });

  it('gives the Super Admin no Start or End: the Centre Auditor starts and ends batches', async () => {
    mockApi({ batches: [{ ...BATCH, capacity: { size: 30, students: 29, remaining: 1, complete: false } }] });
    renderAt('/manage/batches');
    const first = await screen.findByRole('row', { name: /Pune Batch 1/ });
    expect(within(first).queryByRole('button', { name: 'Start batch' })).toBeNull();
    expect(within(first).queryByRole('button', { name: 'End batch' })).toBeNull();
  });
});

/* ------------------------------------------------------------------------------------------------- approving, district */

describe("Approve: the student's district differs from the batch's", () => {
  const student = (district_id: string, district: string) =>
    waiting('s8', 'Returned Student', {
      district_id,
      district,
      can_approve: true,
      can_batch: false,
      approval: approval({ batch: { id: 'b1', name: 'Pune Batch 1', district_id: PUNE, district: 'Pune' } }),
    });

  it('warns, without blocking, that the form goes to the Divisional Officer of the batch’s district', async () => {
    const onDone = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(200, { data: { approved: 1 } }));
    render(<ApproveDialog target={{ kind: 'one', applicant: student(SATARA, 'Satara') }} onClose={() => {}} onDone={onDone} />);
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(
      "This student's district (Satara) differs from the batch's district (Pune). The form will go back to the officers with the batch of Pune.",
    );
    /* In a batch, rejected back by an officer: this resubmits it. */
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, resubmit' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('says nothing when the districts are the same, or the batch has no district (older API)', () => {
    const a = render(<ApproveDialog target={{ kind: 'one', applicant: student(PUNE, 'Pune') }} onClose={() => {}} onDone={() => {}} />);
    expect(screen.queryByText(/differs from the batch/)).toBeNull();
    a.unmount();
    const old = student(SATARA, 'Satara');
    render(
      <ApproveDialog
        target={{ kind: 'one', applicant: { ...old, approval: approval({ batch: { id: 'b1', name: 'Pune Batch 1' } }) } }}
        onClose={() => {}}
        onDone={() => {}}
      />,
    );
    expect(screen.queryByText(/differs from the batch/)).toBeNull();
  });
});
