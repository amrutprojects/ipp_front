import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { approvalDateEditEnabled, isApprovalDateEditEnabled } from '../src/approvalDateEdit';
import { openWebsite } from '../src/website';
import { access, type TestRole } from './admins';

/*
 * Super Admin → Approval dates (VITE_APPROVAL_DATE_EDIT): change the real date and time a batch was approved at an officer
 * level. The page is only in the build, and in the menu, when the flag is on; the API's own switch gates the data.
 */
vi.mock('../src/website', () => ({ openWebsite: vi.fn() }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const BATCH = {
  id: 'b-1',
  code: 'IPP-B-0023',
  name: 'Nashik December',
  approvalStatus: {
    lines: [
      { level: 'AUDITOR', name: 'TP Auditor', approved: 2, students: 2, at: '2026-12-10T04:30:00.000Z' },
      { level: 'COEP', name: 'COEP', approved: 2, students: 2, at: '2026-12-12T06:30:00.000Z' },
    ],
  },
};

const PREVIEW = (canApply: boolean) => ({
  batch: { id: BATCH.id, code: BATCH.code, name: BATCH.name },
  level: 'COEP',
  levelName: 'COEP',
  newAt: '2026-12-12T12:30:00.000Z',
  students: 2,
  approvalEvents: [
    { registrationId: 'IPP-000001', name: 'Asha Patil', from: 'COEP', to: 'Head Office', oldAt: '2026-12-12T06:30:00.000Z', newAt: '2026-12-12T12:30:00.000Z' },
    { registrationId: 'IPP-000002', name: 'Ravi Kumar', from: 'COEP', to: 'Head Office', oldAt: '2026-12-12T06:30:00.000Z', newAt: '2026-12-12T12:30:00.000Z' },
  ],
  stageUpdated: [],
  auditLogs: [{ id: 7, action: 'officer.batch.approve', resource: 'batch', resourceId: BATCH.id, oldAt: '2026-12-12T06:30:00.000Z', newAt: '2026-12-12T12:30:00.000Z' }],
  auditLogsShared: [],
  blockers: canApply ? [] : [{ registration_id: 'IPP-000002', name: 'Ravi Kumar', reason: 'The new time is in the future. Choose a time that has already passed.' }],
  canApply,
});

function mockApi(o: { role?: TestRole; canApply?: boolean } = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input), 'http://x').pathname.replace(/^.*?\/edp/, '');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path === '/app-header') return json(200, { data: { title: 'IPP', byline_en: '', byline_mr: '', logos: { left: null, right: null }, favicon: null } });
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Program Admin', email: 'admin@example.com', ...access(o.role ?? 'ADMIN') } });
    if (path === '/manage/me/apps') return json(200, { data: [] });
    if (path === '/manage/notifications') return json(200, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0, unread: 0 } });
    if (path === '/manage/officer/approval-dates/levels')
      return json(200, { data: { levels: [{ level: 'DIVISION', name: 'Divisional Officer' }, { level: 'COEP', name: 'COEP' }, { level: 'HEAD_OFFICE', name: 'Sarthi / Head Office' }] } });
    if (path === '/manage/officer/batches') return json(200, { data: [BATCH], meta: { page: 1, limit: 15, total: 1, totalPages: 1 } });
    if (path === '/manage/officer/approval-dates/preview') return json(200, { data: PREVIEW(o.canApply ?? true) });
    if (path === '/manage/officer/approval-dates/apply') return json(200, { data: { approvalEvents: 2, stageUpdated: 0, auditLogs: 1, auditLogsLeft: 0 }, message: 'Approval date changed' });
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
const navLinks = () =>
  within(screen.getByRole('navigation', { name: 'Tracking panel sections' })).getAllByRole('link').map((a) => a.textContent);
const set = (value: string | undefined) => vi.stubEnv('VITE_APPROVAL_DATE_EDIT', value);

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  localStorage.setItem('edp.manage.token', 'manage-token');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('the switch', () => {
  it('reads the build setting: only "true" / "1" turns it on (matching the API switch)', () => {
    for (const v of ['true', 'TRUE', ' true ', '1']) expect(isApprovalDateEditEnabled(v)).toBe(true);
    for (const v of [undefined, '', ' ', 'false', '0', 'on', 'off', 'no', 'yes']) expect(isApprovalDateEditEnabled(v)).toBe(false);
    set(undefined);
    expect(approvalDateEditEnabled()).toBe(false);
    set('true');
    expect(approvalDateEditEnabled()).toBe(true);
  });

  it('is not in the Super Admin’s menu while it is off', async () => {
    set(undefined);
    mockApi();
    renderAt('/manage/overview');
    await waitFor(() => expect(navLinks()).toContain('External Integration'));
    expect(navLinks()).not.toContain('Approval dates');
  });

  it('is in the Super Admin’s menu when it is on', async () => {
    set('true');
    mockApi();
    renderAt('/manage/overview');
    await waitFor(() => expect(navLinks()).toContain('Approval dates'));
  });

  it('does not render the page while it is off', async () => {
    set(undefined);
    mockApi();
    renderAt('/manage/approval-dates');
    await waitFor(() => expect(openWebsite).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Approval dates' })).not.toBeInTheDocument();
  });
});

describe('the page', () => {
  beforeEach(() => set('true'));

  const choose = async () => {
    renderAt('/manage/approval-dates');
    expect(await screen.findByRole('heading', { name: 'Approval dates' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Search batches'), 'IPP-B-0023');
    const picker = await screen.findByRole('listbox', { name: 'Batch' });
    await userEvent.selectOptions(picker, BATCH.id);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Approved by' }), 'COEP');
    fireEvent.change(screen.getByLabelText('New date and time (IST)'), { target: { value: '2026-12-12T18:00' } });
    await userEvent.click(screen.getByRole('button', { name: 'Preview changes' }));
  };

  it('previews the rows that would change and applies the change', async () => {
    const calls = mockApi({ canApply: true });
    await choose();
    expect(await screen.findByText('A) Approval events to change (2)')).toBeInTheDocument();
    expect(screen.getByText('IPP-000001')).toBeInTheDocument();
    expect(screen.getByText('C) Audit log rows to shift (1)')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Apply change' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, apply the change' }));
    expect(await screen.findByText(/2 approval event\(s\)/)).toBeInTheDocument();

    const applied = calls.find((c) => c.path === '/manage/officer/approval-dates/apply' && c.method === 'POST');
    expect(applied?.body).toEqual({ batchId: BATCH.id, level: 'COEP', at: '2026-12-12T18:00' });
  });

  it('shows the refusals and offers no apply when it cannot be applied', async () => {
    mockApi({ canApply: false });
    await choose();
    expect(await screen.findByText('Cannot be applied.')).toBeInTheDocument();
    expect(screen.getByText(/in the future/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply change' })).not.toBeInTheDocument();
  });
});
