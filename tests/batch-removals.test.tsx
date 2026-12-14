import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import type { Approval, BatchDetail, BatchMember, BatchRemoval, RemovalsSetting } from '../src/types';
import { access, CENTRE_ALL, type TestRole } from './admins';

/*
 * Remove from batch and Dissolve batch on a batch page (the Centre Auditor's, never the Super Admin's), the records of them
 * and the Super Admin's switch that shows or hides those records.
 */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const PUNE = 'd1111111-1111-4111-8111-111111111111';
type Call = { method: string; url: string; body: unknown };
const AUDITOR: TestRole = CENTRE_ALL;

const approval = (stage: Approval['stage'], label: string | null): Approval => ({
  stage,
  stage_label: label,
  stage_updated_at: null,
  approved_at: null,
  approved_by: null,
  last_event: null,
  register_id: null,
  batch: { id: 'b1', name: 'Pune Batch 1', district_id: PUNE, district: 'Pune' },
  actions: { clear_history: { allowed: true, reason: null }, change_batch: { allowed: true, reason: null } },
});
const member = (id: string, name: string, stage: Approval['stage'], label: string | null): BatchMember => ({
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
  approval: approval(stage, label),
});
const APPROVED = (id: string, name: string) => member(id, name, 'APPROVED', 'Final approved');
const BACK = (id: string, name: string) => member(id, name, null, null);

const detail = (members: BatchMember[], over: Partial<BatchDetail> = {}): BatchDetail => ({
  id: 'b1',
  code: 'IPP-B-0001',
  name: 'Pune Batch 1',
  centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
  district: { id: PUNE, name: 'Pune' },
  students: members.length,
  size: 3,
  stages: { AUDITOR: 0, DIVISION: 0, COEP: 0, HEAD_OFFICE: 0, ADMIN: 0, APPROVED: 0 },
  rejected: 0,
  created_at: '2026-11-25T10:00:00Z',
  created_by: 'Centre Auditor',
  updated_at: '2026-11-25T10:00:00Z',
  updated_by: 'Centre Auditor',
  run: { status: 'NOT_STARTED', ready: false, ready_reason: 'Not yet', started_at: null, started_by: null, ended_at: null, ended_by: null },
  capacity: { size: 3, students: members.length, remaining: 3 - members.length, complete: members.length >= 3 },
  members,
  runs: [],
  ...over,
});

const RECORD: BatchRemoval = {
  id: 'r1',
  action: 'REMOVE',
  reason: 'Documents to be corrected',
  at: '2026-12-14T10:00:00Z',
  by: 'Centre Auditor',
  batch: { id: 'b1', code: 'IPP-B-0001', name: 'Pune Batch 1', dissolved: false },
  centre: { id: 'c1', name: 'Pune Centre' },
  student: { id: 's3', name: 'Rohan Pawar', registration_id: 'IPP-00003' },
};

interface Opts {
  role?: TestRole;
  batch?: () => BatchDetail;
  remove?: (body: unknown) => Response;
  dissolve?: (body: unknown) => Response;
  setting?: RemovalsSetting;
  records?: () => Response;
  put?: (body: unknown) => Response;
}
function mockApi(opts: Opts = {}) {
  const calls: Call[] = [];
  let setting: RemovalsSetting = opts.setting ?? { visible: false, updated_at: null, updated_by: null };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith('/manage/me'))
      return json(200, { data: { id: 'm1', name: 'Centre Auditor', email: 'a@example.com', ...access(opts.role ?? AUDITOR) } });
    if (url.includes('/manage/centres?'))
      return json(200, {
        data: [{ id: 'c1', name: 'Pune Centre', code: 'PUN', districtId: PUNE, districtName: 'Pune', isActive: true }],
        meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
      });
    if (url.includes('/manage/masters/TECHNOLOGY?')) return json(200, { data: [], meta: { page: 1, totalPages: 1 } });
    if (url.endsWith('/manage/settings/batch-removals')) {
      if (method === 'PUT') {
        if (opts.put) return opts.put(body);
        setting = { visible: (body as { visible: boolean }).visible, updated_at: '2026-12-14T10:00:00Z', updated_by: 'Super Admin' };
      }
      return json(200, { data: setting });
    }
    if (url.includes('/manage/batch-removals'))
      return opts.records ? opts.records() : json(200, { data: [RECORD], meta: { page: 1, limit: 25, total: 1, totalPages: 1 } });
    if (url.includes('/manage/settings/batch-sizes')) return json(200, { data: { centres: [] } });
    if (url.includes('/manage/batches?')) return json(200, { data: [], meta: { page: 1, limit: 25, total: 0, totalPages: 1, size: 30 } });
    if (url.endsWith('/manage/batches/b1/remove') && method === 'POST') return opts.remove ? opts.remove(body) : json(404, {});
    if (url.endsWith('/manage/batches/b1/dissolve') && method === 'POST') return opts.dissolve ? opts.dissolve(body) : json(404, {});
    if (url.endsWith('/manage/batches/b1')) return json(200, { data: opts.batch ? opts.batch() : detail([]) });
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
const tick = (name: string) => screen.getByRole('checkbox', { name: `Select ${name} to remove from the batch` });
const posts = (calls: Call[], end: string) => calls.filter((c) => c.method === 'POST' && c.url.endsWith(end));

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Remove from batch', () => {
  it('ticks only students sent back to the Auditor, asks a reason, and shows the batch without them', async () => {
    const members = [APPROVED('s1', 'Asha Kulkarni'), APPROVED('s2', 'Nikhil Deshpande'), BACK('s3', 'Rohan Pawar')];
    let current = detail(members);
    const calls = mockApi({
      batch: () => current,
      remove: () => {
        current = detail(members.slice(0, 2), { run: { ...current.run!, ready: true, ready_reason: null } });
        return json(200, { data: current });
      },
    });
    renderAt('/manage/batches/b1');
    await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' });
    const removeButton = await screen.findByRole('button', { name: 'Remove from batch (0)' });
    expect(removeButton).toBeDisabled();
    expect(tick('Asha Kulkarni')).toBeDisabled();
    expect(tick('Asha Kulkarni')).toHaveAttribute('title', 'Only a student sent back to the Auditor can be removed');
    await userEvent.click(tick('Rohan Pawar'));
    await userEvent.click(screen.getByRole('button', { name: 'Remove from batch (1)' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Remove 1 student from Pune Batch 1?' });
    expect(dialog).toHaveTextContent('Rohan Pawar leaves this batch.');
    /* No reason: not sent. */
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, remove from batch' }));
    expect(within(dialog).getByText('Enter a reason (at least 3 characters)')).toBeInTheDocument();
    expect(posts(calls, '/remove')).toEqual([]);
    await userEvent.type(within(dialog).getByLabelText(/Reason/), '  Documents to be corrected ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, remove from batch' }));
    expect(
      await screen.findByText(
        '1 student removed from Pune Batch 1. They stay with the Auditor (Applicants, sent back); approved again, they wait for a batch.',
      ),
    ).toBeInTheDocument();
    expect(posts(calls, '/remove').map((c) => c.body)).toEqual([{ ids: ['s3'], reason: 'Documents to be corrected' }]);
    expect(screen.queryByText('Rohan Pawar')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove from batch (0)' })).toBeDisabled();
  });

  it('shows why the API refused, and keeps the dialog open', async () => {
    mockApi({
      batch: () => detail([BACK('s3', 'Rohan Pawar')]),
      remove: () =>
        json(409, { success: false, message: 'Students can be removed only before the batch starts.', error: { code: 'CONFLICT' } }),
    });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select Rohan Pawar to remove from the batch' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove from batch (1)' }));
    const dialog = screen.getByRole('alertdialog');
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Not needed');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, remove from batch' }));
    expect(await within(dialog).findByText('Students can be removed only before the batch starts.')).toBeInTheDocument();
  });
});

describe('Dissolve batch', () => {
  it('only once every student is back with the Auditor; then the batch is gone and the list says so', async () => {
    mockApi({ batch: () => detail([APPROVED('s1', 'Asha Kulkarni'), BACK('s3', 'Rohan Pawar')]) });
    const first = renderAt('/manage/batches/b1');
    const blocked = await screen.findByRole('button', { name: 'Dissolve batch' });
    expect(blocked).toBeDisabled();
    expect(blocked).toHaveAttribute(
      'title',
      'A batch can be dissolved only when every student in it is back with the Auditor: 1 of 2 is not.',
    );
    first.unmount();
    vi.restoreAllMocks();

    const calls = mockApi({
      batch: () => detail([BACK('s2', 'Nikhil Deshpande'), BACK('s3', 'Rohan Pawar')]),
      dissolve: () => json(200, { data: { id: 'b1', code: 'IPP-B-0001', name: 'Pune Batch 1', students: 2 } }),
    });
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Dissolve batch' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Dissolve Pune Batch 1?' });
    expect(dialog).toHaveTextContent('This cannot be undone here.');
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Whole batch rejected by the officers');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, dissolve batch' }));
    expect(
      await screen.findByText(
        'Batch Pune Batch 1 (IPP-B-0001) was dissolved. Its 2 students stay with the Auditor; approved again, they wait for a batch.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Batches' })).toBeInTheDocument();
    expect(posts(calls, '/dissolve').map((c) => c.body)).toEqual([{ reason: 'Whole batch rejected by the officers' }]);
  });

  it('is not offered to the Super Admin, nor without the permission, nor once the batch has started', async () => {
    const back = detail([BACK('s3', 'Rohan Pawar')]);
    for (const [role, batch] of [
      ['ADMIN', back],
      [CENTRE_ALL.filter((p) => p !== 'batches.remove'), back],
      [AUDITOR, { ...back, run: { ...back.run!, status: 'ONGOING' as const, started_at: '2026-12-10T10:00:00Z' } }],
    ] as [TestRole, BatchDetail][]) {
      mockApi({ role, batch: () => batch });
      const view = renderAt('/manage/batches/b1');
      await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' });
      await waitFor(() => expect(screen.getByText('Rohan Pawar')).toBeInTheDocument());
      expect(screen.queryByRole('button', { name: /Remove from batch|Dissolve batch/ })).toBeNull();
      expect(screen.queryByRole('checkbox', { name: /to remove from the batch/ })).toBeNull();
      view.unmount();
      vi.restoreAllMocks();
    }
  });
});

describe('the records of removals', () => {
  it('the Super Admin switches them on in Settings; nobody else sees the switch', async () => {
    const calls = mockApi({ role: 'ADMIN' });
    const view = renderAt('/manage/settings');
    const toggle = await screen.findByRole('switch', { name: 'Show the removal records' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(calls.filter((c) => c.method === 'PUT').map((c) => c.body)).toEqual([{ visible: true }]);
    expect(screen.getByText('The removal records are shown.')).toBeInTheDocument();
    view.unmount();
    vi.restoreAllMocks();

    mockApi();
    renderAt('/manage/settings');
    await screen.findByRole('heading', { name: 'Settings of a centre' });
    expect(screen.queryByRole('switch', { name: 'Show the removal records' })).toBeNull();
  });

  it('are linked from Batches and listed only while shown', async () => {
    mockApi({ setting: { visible: true, updated_at: null, updated_by: null } });
    const view = renderAt('/manage/batches');
    await userEvent.click(await screen.findByRole('link', { name: 'Removed students and dissolved batches' }));
    const table = await screen.findByRole('table');
    const row = await within(table).findByRole('row', { name: /Rohan Pawar/ });
    expect(row).toHaveTextContent('Pune Batch 1');
    expect(row).toHaveTextContent('Removed from batch');
    expect(row).toHaveTextContent('Documents to be corrected');
    expect(row).toHaveTextContent('Centre Auditor');
    /* When: DD/MM/YYYY and the time where the program is run (10:00 UTC = 3:30 pm in Asia/Kolkata). */
    expect(row).toHaveTextContent('14/12/2026, 03:30 pm');
    view.unmount();
    vi.restoreAllMocks();

    mockApi({ records: () => json(403, { success: false, message: 'off', error: { code: 'RECORDS_OFF' } }) });
    const off = renderAt('/manage/batches');
    await screen.findByRole('heading', { name: 'Batches' });
    expect(screen.queryByRole('link', { name: 'Removed students and dissolved batches' })).toBeNull();
    off.unmount();
    renderAt('/manage/batches/removals');
    expect(await screen.findByText('These records are switched off by the Super Admin.')).toBeInTheDocument();
  });
});
