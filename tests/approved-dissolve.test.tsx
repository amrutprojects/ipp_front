import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { dissolveApprovedBatchEnabled, isDissolveApprovedBatchEnabled } from '../src/dissolveApprovedBatch';
import type { BatchDetail, BatchMember, BatchRun } from '../src/types';
import { access, CENTRE_ALL, type TestRole } from './admins';

/*
 * Dissolve approved batch on a batch page (the Centre Auditor's): deletes a final approved batch that has not started for
 * good, after the e-mail and password; not "Dissolve batch" (batch-removals.test.tsx), which stays as it is beside it.
 */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const DISTRICT = 'd1111111-1111-4111-8111-111111111111';
const BUTTON = 'Dissolve approved batch';
const READY: BatchRun = { status: 'NOT_STARTED', ready: true, ready_reason: null, started_at: null, started_by: null, ended_at: null, ended_by: null };

const member = (id: string, name: string): BatchMember => ({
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
  final_verified: true,
  approval: {
    stage: 'APPROVED',
    stage_label: 'Final approved',
    stage_updated_at: null,
    approved_at: null,
    approved_by: null,
    last_event: null,
    register_id: null,
    batch: { id: 'b1', name: 'Pune Batch 1', district_id: DISTRICT, district: 'Pune' },
    actions: { clear_history: { allowed: false, reason: 'locked' }, change_batch: { allowed: false, reason: 'locked' } },
  },
});
const detail = (over: Partial<BatchDetail> = {}): BatchDetail => ({
  id: 'b1',
  code: 'IPP-B-0001',
  name: 'Pune Batch 1',
  centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
  district: { id: DISTRICT, name: 'Pune' },
  students: 2,
  size: 2,
  stages: { AUDITOR: 0, DIVISION: 0, COEP: 0, HEAD_OFFICE: 0, ADMIN: 0, APPROVED: 2 },
  rejected: 0,
  created_at: '2026-11-25T10:00:00Z',
  created_by: 'Centre Auditor',
  updated_at: '2026-11-25T10:00:00Z',
  updated_by: 'Centre Auditor',
  run: READY,
  capacity: { size: 2, students: 2, remaining: 0, complete: true },
  members: [member('s1', 'Asha Kulkarni'), member('s2', 'Nikhil Deshpande')],
  runs: [],
  ...over,
});

function mockApi(o: { role?: TestRole; batch?: () => Response; dissolve?: () => Response } = {}) {
  const posts: { url: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method === 'POST') posts.push({ url, body: JSON.parse(String(init.body)) });
    if (url.endsWith('/manage/me'))
      return json(200, { data: { id: 'm1', name: 'Centre Auditor', email: 'a@example.com', ...access(o.role ?? CENTRE_ALL) } });
    if (url.includes('/manage/centres?')) return json(200, { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 1 } });
    if (url.includes('/manage/masters/TECHNOLOGY?')) return json(200, { data: [], meta: { page: 1, totalPages: 1 } });
    if (url.endsWith('/manage/settings/batch-removals')) return json(200, { data: { visible: false, updated_at: null, updated_by: null } });
    if (url.includes('/manage/settings/batch-sizes')) return json(200, { data: { centres: [] } });
    if (url.includes('/manage/batches?')) return json(200, { data: [], meta: { page: 1, limit: 25, total: 0, totalPages: 1, size: 30 } });
    if (url.endsWith('/manage/batches/b1/dissolve-approved')) return o.dissolve ? o.dissolve() : json(404, {});
    if (url.endsWith('/manage/batches/b1')) return o.batch ? o.batch() : json(200, { data: detail() });
    return json(404, { message: 'not mocked' });
  });
  return posts;
}
const open = () =>
  render(
    <MemoryRouter initialEntries={['/manage/batches/b1']}>
      <App />
    </MemoryRouter>,
  );
const loaded = () => screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' });
const openDialog = async () => {
  open();
  await userEvent.click(await screen.findByRole('button', { name: BUTTON }));
  return screen.getByRole('alertdialog', { name: 'Dissolve approved batch Pune Batch 1?' });
};
const fill = async (dialog: HTMLElement, email = 'a@example.com', password = 'Secret123') => {
  if (email) await userEvent.type(within(dialog).getByLabelText(/^Email or username/), email);
  if (password) await userEvent.type(within(dialog).getByLabelText(/^Password/), password);
  await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, delete permanently' }));
};

const setSwitch = (value: string | undefined) => vi.stubEnv('VITE_DISSOLVE_APPROVED_BATCH', value);
beforeEach(() => {
  setSwitch('true');
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('Dissolve approved batch', () => {
  it('says what it deletes, confirms with the login details, and goes to the list, which says so', async () => {
    const posts = mockApi({ dissolve: () => json(200, { data: { id: 'b1', code: 'IPP-B-0001', name: 'Pune Batch 1', students: 2 } }) });
    const dialog = await openDialog();
    expect(dialog).toHaveTextContent(
      'The batch Pune Batch 1 (IPP-B-0001) with its 2 students is permanently deleted, together with its approval history. This cannot be undone.',
    );
    expect(dialog).toHaveTextContent(
      'Every earlier officer approval, rejection and rejection reason of these students is deleted too, also from the batches they were in before.',
    );
    expect(dialog).toHaveTextContent('The officers must approve them again in a new batch.');
    /* No reason asked: nothing would keep it. */
    expect(within(dialog).queryByLabelText(/Reason/)).toBeNull();
    await fill(dialog, ' a@example.com ');
    expect(
      await screen.findByText('Batch Pune Batch 1 (IPP-B-0001) was dissolved. Its 2 students wait for a batch again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Batches' })).toBeInTheDocument();
    expect(posts).toEqual([
      { url: expect.stringMatching(/\/manage\/batches\/b1\/dissolve-approved$/), body: { email: 'a@example.com', password: 'Secret123' } },
    ]);
  });

  it('sends nothing without the login details, nor when it is cancelled', async () => {
    const posts = mockApi();
    const dialog = await openDialog();
    await fill(dialog, '', '');
    expect(within(dialog).getByText('Email or username is required')).toBeInTheDocument();
    expect(within(dialog).getByText('Password is required')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts).toEqual([]);
  });

  it('a wrong password shows at its field, and it can be tried again', async () => {
    const wrong = 'The email or password is not right. Enter the ones you are signed in with.';
    let tries = 0;
    mockApi({
      dissolve: () =>
        ++tries === 1
          ? json(422, { success: false, message: 'Please correct the fields', error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.password', message: wrong }] } })
          : json(200, { data: { id: 'b1', code: 'IPP-B-0001', name: 'Pune Batch 1', students: 1 } }),
    });
    const dialog = await openDialog();
    await fill(dialog);
    expect(await within(dialog).findByText(wrong)).toBeInTheDocument();
    const password = within(dialog).getByLabelText(/^Password/);
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveValue('');
    await fill(dialog, '');
    expect(await screen.findByText('Batch Pune Batch 1 (IPP-B-0001) was dissolved. Its 1 student waits for a batch again.')).toBeInTheDocument();
  });

  it('shows why the API refused, and keeps the dialog open', async () => {
    mockApi({ dissolve: () => json(409, { success: false, message: 'This batch has already started: it can no longer be dissolved.', error: { code: 'CONFLICT' } }) });
    const dialog = await openDialog();
    await fill(dialog);
    expect(await within(dialog).findByText('This batch has already started: it can no longer be dissolved.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Yes, delete permanently' })).toBeEnabled();
  });

  it('stands with Start batch, beside the other Dissolve batch, which stays as it is', async () => {
    mockApi();
    open();
    const button = await screen.findByRole('button', { name: BUTTON });
    expect(button.closest('.run-block')).toContainElement(screen.getByRole('button', { name: 'Start batch' }));
    const other = screen.getByRole('button', { name: 'Dissolve batch' });
    expect(other).toBeDisabled();
    expect(other).toHaveAttribute('title', 'A batch can be dissolved only when every student in it is back with the Auditor: 2 of 2 are not.');
  });

  it.each<[string, TestRole, Partial<BatchDetail>]>([
    ['the Super Admin', 'ADMIN', {}],
    ['a user without the permission', CENTRE_ALL.filter((p) => p !== 'batches.remove'), {}],
    ['a batch that is not final approved', CENTRE_ALL, { run: { ...READY, ready: false, ready_reason: 'Not yet' } }],
    ['a batch that has started', CENTRE_ALL, { run: { ...READY, status: 'ONGOING', started_at: '2026-12-10T10:00:00Z' } }],
    ['a batch that has ended', CENTRE_ALL, { run: { ...READY, status: 'ENDED', started_at: '2026-12-10T10:00:00Z', ended_at: '2026-12-20T10:00:00Z' } }],
  ])('is not offered to or for %s', async (_what, role, over) => {
    mockApi({ role, batch: () => json(200, { data: detail(over) }) });
    open();
    await loaded();
    await waitFor(() => expect(screen.getByText('Asha Kulkarni')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
  });

  it('an old link to the dissolved batch says it was not found', async () => {
    mockApi({ batch: () => json(404, { success: false, message: 'Batch not found', error: { code: 'NOT_FOUND' } }) });
    open();
    expect(await screen.findByText('Batch not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Batches' })).toBeInTheDocument();
  });
});

describe('the build setting VITE_DISSOLVE_APPROVED_BATCH', () => {
  const OFF = [undefined, '', ' ', 'false', '0', 'TRUE', 'True', ' true', 'yes', 'on', '2'];

  it('is on only with "true" or "1", as the API reads its own', () => {
    for (const v of ['true', '1']) expect([v, isDissolveApprovedBatchEnabled(v)]).toEqual([v, true]);
    for (const v of OFF) expect([v, isDissolveApprovedBatchEnabled(v)]).toEqual([v, false]);
    setSwitch(undefined);
    expect(dissolveApprovedBatchEnabled()).toBe(false);
    setSwitch('1');
    expect(dissolveApprovedBatchEnabled()).toBe(true);
  });

  it.each([undefined, '', 'false', 'yes'])('set to %s: no button and no dialog; Start batch and Dissolve batch stay', async (value) => {
    setSwitch(value);
    const posts = mockApi();
    open();
    await loaded();
    expect(await screen.findByRole('button', { name: 'Start batch' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Dissolve batch' })).toBeDisabled();
    expect(posts).toEqual([]);
  });

  it('off: Dissolve batch of a batch whose students are all back with the Auditor still opens', async () => {
    setSwitch(undefined);
    const back = (m: BatchMember): BatchMember => ({ ...m, approval: { ...m.approval!, stage: null, stage_label: 'Sent back to Auditor' } });
    mockApi({
      batch: () => json(200, { data: detail({ run: { ...READY, ready: false, ready_reason: 'Not yet' }, members: detail().members.map(back) }) }),
    });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Dissolve batch' }));
    expect(screen.getByRole('alertdialog', { name: 'Dissolve Pune Batch 1?' })).toBeInTheDocument();
  });

  it('on here but off in the API: says that nothing was deleted, and stays on the page', async () => {
    const off = 'Dissolve approved batch is switched off, so nothing was deleted.';
    mockApi({ dissolve: () => json(404, { success: false, message: off, error: { code: 'NOT_FOUND' } }) });
    const dialog = await openDialog();
    await fill(dialog);
    expect(await within(dialog).findByText(off)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Batch Details - Pune Batch 1' })).toBeInTheDocument();
  });
});
