import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import ApprovalHistory from '../src/pages/manage/ApprovalHistory';
import ApprovalStageCell from '../src/pages/manage/ApprovalStageCell';
import { addPicks, isBatch, pickBlocked, sizeFor, toPick, type BatchRules } from '../src/pages/manage/batchPicks';
import { batchPlaces } from '../src/pages/manage/BatchesPage';
import type { Applicant, ApprovalEvent, Batch, BatchDetail, BatchSettings } from '../src/types';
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
  created_at: '2026-11-25T09:00:00Z',
  created_by: 'Program Admin',
  updated_at: '2026-11-25T09:00:00Z',
  updated_by: 'Program Admin',
};

interface Opts {
  role?: TestRole;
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

describe('no Sarthi', () => {
  it('a batch, in the list and on its page, shows where its students are, and nothing about Sarthi', async () => {
    const calls = mockApi();
    renderAt('/manage/batches');
    const row = await screen.findByRole('row', { name: /Pune Batch 1/ });
    expect(row).toHaveTextContent('Divisional Officer 1 · Super Admin 1');
    expect(row).not.toHaveTextContent(/Sarthi/);
    await userEvent.click(within(row).getByRole('link', { name: /View|Pune Batch 1/ }));
    expect(await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' })).toBeInTheDocument();
    expect(screen.queryByText(/Sarthi/)).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/manage/link'))).toBe(false);
  });

  it('Settings has no Sarthi connection card', async () => {
    const calls = mockApi();
    renderAt('/manage/settings');
    await section('Batch size');
    expect(screen.queryByRole('region', { name: 'Sarthi connection' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Sarthi/)).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/manage/link'))).toBe(false);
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
    expect(screen.getByText('Moved from Head Office (Super One)')).toBeInTheDocument();
    expect(batchPlaces(BATCH)).toBe('Divisional Officer 1 · Super Admin 1');
  });
});
