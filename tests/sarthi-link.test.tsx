import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import ApprovalHistory from '../src/pages/manage/ApprovalHistory';
import ApprovalStageCell from '../src/pages/manage/ApprovalStageCell';
import { addPicks, isBatch, pickBlocked, sizeFor, toPick, type BatchRules } from '../src/pages/manage/batchPicks';
import { batchPlaces } from '../src/pages/manage/BatchesPage';
import { forgetLinkState } from '../src/pages/manage/linkState';
import type { Applicant, ApprovalEvent, Batch, BatchDetail, BatchSettings, LinkStatus } from '../src/types';
import { access, type TestRole } from './admins';

/* The officers decide in Sarthi: the batch size of a district, what is sent there, and what comes back. */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const PUNE = '11111111-1111-4111-8111-111111111111';
const SATARA = '22222222-2222-4222-8222-222222222222';
const SIZES: BatchSettings = {
  size: 30,
  district_required: true,
  updated_at: '2026-11-25T09:00:00Z',
  updated_by: 'Program Admin',
};
const LINK: LinkStatus = {
  enabled: true,
  configured: true,
  host: 'sarthi.example.org',
  pending: 1,
  failed: 1,
  last_sent_at: '2026-11-25T09:00:00Z',
  last_received_at: null,
  items: [
    {
      id: 'm1',
      kind: 'BATCH',
      batch: { id: 'b1', code: 'IPP-B-0001', name: 'Pune Batch 1' },
      student: null,
      status: 'FAILED',
      attempts: 1,
      next_attempt_at: '2026-11-25T09:01:00Z',
      error: 'DISTRICT_UNKNOWN: Pune is not in the District Master',
      created_at: '2026-11-25T09:00:00Z',
    },
    {
      id: 'm2',
      kind: 'UPDATE',
      batch: { id: 'b2', code: 'IPP-B-0002', name: 'Satara Batch' },
      student: { id: 's1', name: 'Asha Kulkarni', registration_id: 'IPP-000001' },
      status: 'PENDING',
      attempts: 2,
      next_attempt_at: '2026-11-25T09:05:00Z',
      error: 'Sarthi could not be reached',
      created_at: '2026-11-25T09:00:00Z',
    },
  ],
};
const BATCH: Batch = {
  id: 'b1',
  name: 'Pune Batch 1',
  code: 'IPP-B-0001',
  centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
  district: { id: PUNE, name: 'Pune' },
  students: 2,
  size: 2,
  stages: { AUDITOR: 0, DIVISION: 1, COEP: 0, HEAD_OFFICE: 0, ADMIN: 1, APPROVED: 0 },
  rejected: 0,
  sync: { status: 'SENT', error: null, sent_at: '2026-11-25T09:00:00Z' },
  created_at: '2026-11-25T09:00:00Z',
  created_by: 'Program Admin',
  updated_at: '2026-11-25T09:00:00Z',
  updated_by: 'Program Admin',
};

interface Opts {
  role?: TestRole;
  link?: () => Response;
  batches?: Batch[];
}
function mockApi(opts: Opts = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input), 'http://x').pathname.replace(/^.*\/edp/, '');
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access(opts.role ?? 'ADMIN') } });
    if (path === '/manage/settings/batch-sizes') return json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 30 }] } });
    if (path === '/manage/centres/c1/settings/batch' && method === 'PUT')
      return json(200, { data: { ...SIZES, size: (body as { size: number }).size } });
    if (path === '/manage/centres/c1/settings/batch') return json(200, { data: SIZES });
    if (path === '/manage/link') return opts.link?.() ?? json(200, { data: LINK });
    if (path === '/manage/link/retry') return json(200, { message: '1 message(s) will be sent again', data: { retried: 1 } });
    if (path === '/manage/link/test') return json(200, { data: { ok: false, message: 'Sarthi could not be reached' } });
    if (path === '/manage/batches') return json(200, { data: opts.batches ?? [BATCH], meta: { page: 1, limit: 25, total: 1, totalPages: 1, size: 30 } });
    if (path === '/manage/batches/b1') return json(200, { data: { ...(opts.batches?.[0] ?? BATCH), members: [] } as BatchDetail });
    if (path === '/manage/centres') return json(200, { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } });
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
async function section(name: string) {
  const region = await screen.findByRole('region', { name });
  await waitFor(() => expect(within(region).queryByText('Loading…')).not.toBeInTheDocument());
  return region;
}

beforeEach(() => {
  forgetLinkState();
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Settings: the batch size of a centre', () => {
  it('is one number per centre, without district rows, saved at the centre', async () => {
    const calls = mockApi();
    renderAt('/manage/settings');
    const card = await section('Batch size');
    expect(within(card).getByLabelText(/^Number of students in one batch/)).toHaveValue(30);
    expect(within(card).queryByText('Districts with another batch size')).not.toBeInTheDocument();
    expect(within(card).queryByLabelText('District to add')).not.toBeInTheDocument();
    await userEvent.clear(within(card).getByLabelText(/^Number of students in one batch/));
    await userEvent.type(within(card).getByLabelText(/^Number of students in one batch/), '12');
    await userEvent.click(within(card).getByRole('button', { name: 'Save' }));
    expect(await within(card).findByText('Batch size saved.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([['PUT', '/manage/centres/c1/settings/batch', { size: 12 }]]);
  });

  it('a viewer sees it and changes nothing', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage/settings');
    const card = await section('Batch size');
    expect(within(card).getByLabelText(/^Number of students in one batch/)).toBeDisabled();
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the students of a batch', () => {
  const PUNE_C = 'c1';
  const SATARA_C = 'c2';
  const student = (id: string, district_id: string | null, centre_id: string | null = district_id === SATARA ? SATARA_C : PUNE_C) =>
    ({
      id,
      name: id,
      registration_id: null,
      district_id,
      district: district_id === SATARA ? 'Satara' : district_id ? 'Pune' : null,
      centre_id,
      centre: centre_id === SATARA_C ? 'Satara Centre' : centre_id ? 'Pune Centre' : null,
      can_batch: true,
    }) as Applicant;
  /* The user's centres: Pune with 3 students a batch, Satara with 2. */
  const rules: BatchRules = { size: 3, sizes: { [PUNE_C]: 3, [SATARA_C]: 2 }, districtRequired: true };
  const satara = [1, 2, 3].map((i) => student(`s${i}`, SATARA));
  const pune = [1, 2, 3, 4].map((i) => student(`p${i}`, PUNE));
  const none = [1, 2, 3, 4].map((i) => student(`n${i}`, null));

  it('are as many as their centre’s size; nothing without a centre or with one that is not the user’s', () => {
    expect(sizeFor([], rules)).toBeNull();
    expect(sizeFor([toPick(satara[0]!)], rules)).toBe(2);
    expect(sizeFor([toPick(pune[0]!)], rules)).toBe(3);
    expect(sizeFor([{ centre_id: 'c9' }], rules)).toBeNull();
    expect(sizeFor([toPick(pune[0]!)], { size: null, sizes: {} })).toBeNull();
    const two = addPicks(satara, [], rules);
    expect(two.map((p) => p.id)).toEqual(['s1', 's2']);
    expect(isBatch(two, rules)).toBe(true);
    expect(pickBlocked(satara[2]!, two, rules)).toEqual({ reason: '2 of 2 are selected', show: false });
    const three = addPicks(pune, [], rules);
    /* Fewer than the size is a batch too (with free places); none, or more than the size, is not. */
    expect([three.length, isBatch(three, rules), isBatch(three.slice(0, 2), rules), isBatch([], rules)]).toEqual([3, true, true, false]);
    expect(isBatch([...three, toPick(pune[3]!)], rules)).toBe(false);
    expect(isBatch(three, { ...rules, size: null })).toBe(false);
  });

  it('a batch has one centre, and only a centre of the user’s', () => {
    const picks = addPicks(pune.slice(0, 1), [], rules);
    expect(pickBlocked(satara[0]!, picks, rules)).toEqual({ reason: 'A batch has one centre: Pune Centre', show: true });
    expect(pickBlocked(student('x', PUNE, null), [], rules)).toEqual({ reason: 'The student has no centre', show: true });
    expect(pickBlocked(student('y', PUNE, 'c9'), [], rules)).toEqual({ reason: 'Not a centre of yours', show: true });
    expect(pickBlocked(pune[1]!, picks, { ...rules, size: null })).toEqual({ reason: 'The batch size is not loaded', show: false });
    /* Mixed rows: only those of the first one's centre are added. */
    expect(addPicks([pune[0]!, satara[0]!, pune[1]!], [], rules).map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('a district is needed while the form requires one; never two districts', () => {
    expect(pickBlocked(none[0]!, [], rules)).toEqual({ reason: 'The form has no district', show: true });
    const open = { ...rules, districtRequired: false };
    const all = addPicks(none, [], open);
    expect(all).toHaveLength(3);
    expect([1, 2, 3].map((n) => isBatch(all.slice(0, n), open))).toEqual([true, true, true]);
    expect(isBatch([...all, toPick(none[3]!)], open)).toBe(false);
    const other = student('q', SATARA, PUNE_C);
    expect(pickBlocked(other, addPicks(pune.slice(0, 1), [], open), open)).toEqual({ reason: 'A batch has one district: Pune', show: true });
    expect(pickBlocked(other, all.slice(0, 1), open)).toBeNull();
  });
});

describe('whether Sarthi has a batch', () => {
  it('in the list and on its page: sent, with when', async () => {
    mockApi();
    renderAt('/manage/batches');
    expect(await screen.findByText(/^Sent to Sarthi · /)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /to Sarthi again/ })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Pune Batch 1/ })).toHaveTextContent('Divisional Officer 1 · Super Admin 1');
  });

  it('not sent: why, and try again', async () => {
    let batches: Batch[] = [{ ...BATCH, sync: { status: 'FAILED', error: 'DISTRICT_UNKNOWN: Pune is not in the District Master', sent_at: null } }];
    const opts: Opts = {
      get batches() {
        return batches;
      },
    };
    const calls = mockApi(opts);
    renderAt('/manage/batches/b1');
    expect(await screen.findByText('Not sent to Sarthi')).toHaveClass('do-REJECTED');
    expect(screen.getByText('DISTRICT_UNKNOWN: Pune is not in the District Master')).toBeInTheDocument();
    batches = [{ ...BATCH, sync: { status: 'WAITING', error: null, sent_at: null } }];
    await userEvent.click(screen.getByRole('button', { name: 'Send Pune Batch 1 to Sarthi again' }));
    expect(await screen.findByText('Waiting to be sent to Sarthi')).toHaveClass('do-PENDING');
    expect(writes(calls)).toEqual([['POST', '/manage/link/retry', { batch_id: 'b1' }]]);
  });

  it('a centre login (no link.view) is told only what was sent: nothing waits or fails for it, and it cannot try again', async () => {
    mockApi({
      role: ['batches.view', 'batches.create', 'batches.edit', 'students.view'],
      batches: [
        { ...BATCH, sync: { status: 'WAITING', error: null, sent_at: null } },
        { ...BATCH, id: 'b2', name: 'Failed', sync: { status: 'FAILED', error: 'DISTRICT_UNKNOWN: Pune', sent_at: null } },
        { ...BATCH, id: 'b3', name: 'Sent', sync: { status: 'SENT', error: null, sent_at: '2026-11-26T13:14:00Z' } },
      ],
    });
    renderAt('/manage/batches');
    expect(await screen.findByText(/^Sent to Sarthi · /)).toBeInTheDocument();
    expect(screen.queryByText('Waiting to be sent to Sarthi')).not.toBeInTheDocument();
    expect(screen.queryByText('Not sent to Sarthi')).not.toBeInTheDocument();
    expect(screen.queryByText('DISTRICT_UNKNOWN: Pune')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /to Sarthi again/ })).not.toBeInTheDocument();
  });

  it('the link off (after go-live): a Super Admin too is told only what was sent, and cannot try again', async () => {
    const calls = mockApi({
      link: () => json(200, { data: { ...LINK, enabled: false } }),
      batches: [
        { ...BATCH, sync: { status: 'WAITING', error: null, sent_at: null } },
        { ...BATCH, id: 'b3', name: 'Sent', sync: { status: 'SENT', error: null, sent_at: '2026-11-26T13:14:00Z' } },
      ],
    });
    renderAt('/manage/batches');
    expect(await screen.findByText(/^Sent to Sarthi · /)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.method === 'GET' && c.path.endsWith('/manage/link'))).toBe(true));
    await waitFor(() => expect(screen.queryByText('Waiting to be sent to Sarthi')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /to Sarthi again/ })).not.toBeInTheDocument();
  });

  it('a viewer does not try again; an older API says nothing', async () => {
    mockApi({ role: 'VIEWER', batches: [{ ...BATCH, sync: { status: 'WAITING', error: null, sent_at: null } }, { ...BATCH, id: 'b2', name: 'Old', sync: undefined }] });
    renderAt('/manage/batches');
    expect(await screen.findAllByText(/to be sent to Sarthi|to Sarthi/)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /to Sarthi again/ })).not.toBeInTheDocument();
  });
});

describe('Settings: Sarthi connection', () => {
  it('shows whether it is on, and what is not sent and why', async () => {
    mockApi();
    renderAt('/manage/settings');
    const card = await section('Sarthi connection');
    expect(await within(card).findByText('On')).toBeInTheDocument();
    expect(card).toHaveTextContent('sarthi.example.org');
    const [batch, student] = within(card).getAllByRole('row').slice(1);
    expect(batch).toHaveTextContent('New batch');
    expect(batch).toHaveTextContent('Not sentDISTRICT_UNKNOWN: Pune is not in the District Master');
    expect(student).toHaveTextContent('Form or documents corrected');
    expect(student).toHaveTextContent(/WaitingSarthi could not be reachedTried 2 times; next at /);
    expect(within(student!).getByRole('link', { name: 'Asha Kulkarni' })).toHaveAttribute('href', '/manage/applicants/s1');
    expect(within(batch!).getByRole('link', { name: 'Pune Batch 1' })).toHaveAttribute('href', '/manage/batches/b1');
  });

  it('tries one again, or all, and tests the connection', async () => {
    const calls = mockApi();
    renderAt('/manage/settings');
    const card = await section('Sarthi connection');
    await userEvent.click(await within(card).findByRole('button', { name: 'Retry: New batch, Pune Batch 1' }));
    expect(await within(card).findByText('1 message(s) will be sent again')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Retry all' }));
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    await waitFor(() => expect(within(card).getByRole('button', { name: 'Test connection' })).toBeEnabled());
    await userEvent.click(within(card).getByRole('button', { name: 'Test connection' }));
    expect(await within(card).findByText('Sarthi could not be reached', { selector: '.notice *, .notice' })).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      ['POST', '/manage/link/retry', { ids: ['m1'] }],
      ['POST', '/manage/link/retry', {}],
      ['POST', '/manage/link/test', {}],
    ]);
  });

  it.each([
    [{ enabled: false }, 'Off'],
    [{ configured: false, host: null }, 'Not set up'],
  ])('%j: %s', async (over, text) => {
    mockApi({ link: () => json(200, { data: { ...LINK, ...over, pending: 0, failed: 0, items: [] } }) });
    renderAt('/manage/settings');
    const card = await section('Sarthi connection');
    expect(await within(card).findByText(text)).toBeInTheDocument();
    expect(within(card).queryByRole('table')).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Retry all' })).not.toBeInTheDocument();
  });

  it('off (after go-live): the officers decide in IPP; what is kept is not "waiting", and there is nothing to retry or test', async () => {
    mockApi({ link: () => json(200, { data: { ...LINK, enabled: false } }) });
    renderAt('/manage/settings');
    const card = await section('Sarthi connection');
    expect(await within(card).findByText('Off')).toBeInTheDocument();
    expect(card).toHaveTextContent('Off: the officers decide in IPP (Approvals) and nothing is sent to Sarthi.');
    expect(card).not.toHaveTextContent('Batches go to Sarthi');
    expect(within(card).getByText('Kept, not sent')).toBeInTheDocument();
    expect(within(card).queryByText('Waiting to be sent')).not.toBeInTheDocument();
    const student = within(card).getAllByRole('row')[2]!;
    expect(student).toHaveTextContent('Form or documents corrected');
    expect(within(student).getByText('Kept')).toBeInTheDocument();
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual(['Refresh']);
  });

  it('a viewer sees it and changes nothing', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage/settings');
    const card = await section('Sarthi connection');
    await within(card).findByText('On');
    expect(within(card).getAllByRole('button').map((b) => b.textContent)).toEqual(['Refresh']);
  });

  it('an error is said; an older API has no such card', async () => {
    mockApi({ link: () => json(500, { message: 'Something went wrong. Please try again.' }) });
    const { unmount } = renderAt('/manage/settings');
    expect(await within(await section('Sarthi connection')).findByText('Something went wrong. Please try again.')).toBeInTheDocument();
    unmount();
    vi.restoreAllMocks();
    mockApi({ link: () => json(404, { message: 'Route not found' }) });
    renderAt('/manage/settings');
    await section('Batch size');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Sarthi connection' })).not.toBeInTheDocument());
  });
});

describe('what comes back', () => {
  const at = '2026-11-25T09:00:00Z';
  const event = (over: Partial<ApprovalEvent>): ApprovalEvent => ({
    action: 'APPROVE',
    from: { stage: 'DIVISION', name: 'Divisional Officer' },
    to: { stage: 'COEP', name: 'COEP' },
    reason: null,
    by: 'Officer One',
    role: 'Divisional Officer',
    at,
    ...over,
  });

  it('the history: officers with their roles, and a change of hands', () => {
    render(
      <ApprovalHistory
        events={[
          event({ action: 'MOVE', from: { stage: 'HEAD_OFFICE', name: 'Head Office' }, to: { stage: 'ADMIN', name: 'Super Admin' }, by: 'Super One', role: 'Super Admin' }),
          event({ action: 'REJECT', from: { stage: 'COEP', name: 'COEP' }, to: { stage: 'DIVISION', name: 'Divisional Officer' }, reason: 'Marks', by: 'Coep One', role: 'COEP' }),
          event({}),
          event({ from: { stage: 'BATCH', name: 'Batch' }, to: { stage: 'DIVISION', name: 'Divisional Officer' }, by: 'Program Auditor', role: null }),
        ]}
      />,
    );
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    /* Who, with their role, and why: no dates on the student's page. */
    expect(items[0]).toBe('Moved from Head Officeto Super AdminSuper One (Super Admin)');
    expect(items[1]).toBe('Rejected by COEPsent back to Divisional OfficerCoep One (COEP)Rejection reason: Marks');
    expect(items[2]).toBe('Approved by Divisional Officersent to COEPOfficer One (Divisional Officer)');
    expect(items[3]).toBe('Put into a batchsent to Divisional OfficerProgram Auditor');
  });

  it('the stage cell and the places of a batch name the Super Admin', () => {
    render(
      <MemoryRouter>
        <ApprovalStageCell
          approval={{
            stage: 'ADMIN',
            stage_label: 'With Super Admin (final approval)',
            stage_updated_at: at,
            approved_at: at,
            approved_by: 'Program Auditor',
            last_event: event({ action: 'MOVE', from: { stage: 'HEAD_OFFICE', name: 'Head Office' }, to: { stage: 'ADMIN', name: 'Super Admin' }, by: 'Super One' }),
            register_id: null,
            batch: { id: 'b1', name: 'Pune Batch 1' },
          }}
          waiting
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('With Super Admin (final approval)')).toBeInTheDocument();
    expect(screen.getByText(/^Moved from Head Office \(Super One\) · /)).toBeInTheDocument();
    expect(batchPlaces(BATCH)).toBe('Divisional Officer 1 · Super Admin 1');
  });
});
