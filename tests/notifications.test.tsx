import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ManageHeader } from '../src/pages/manage/ManageLayout';
import type { PanelNotification } from '../src/pages/manage/NotificationBell';
import { SessionProvider } from '../src/session';
import { adminOf, type TestRole } from './admins';

/* The bell in the panel's header: who sees it, the unread count, opening a notification and "Mark all read". */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const note = (over: Partial<PanelNotification> = {}): PanelNotification => ({
  id: 'n1',
  kind: 'FINAL_APPROVED',
  title: 'Batch final approved',
  body: 'Every student of IPP-B-0001 is final approved: the batch can start.',
  batch: { id: 'b1', code: 'IPP-B-0001', name: 'Pune 1' },
  createdAt: '2026-12-09T10:00:00Z',
  read: false,
  ...over,
});

function mockApi(role: TestRole, items: PanelNotification[]) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  let list = items.map((n) => ({ ...n }));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input), 'http://x').pathname.replace(/^.*\/edp/, '');
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    const unread = () => list.filter((n) => !n.read).length;
    if (path === '/manage/me') return json(200, { data: adminOf(role) });
    if (path === '/manage/notifications') return json(200, { data: list, meta: { page: 1, limit: 20, total: list.length, totalPages: 1, unread: unread() } });
    if (path === '/manage/notifications/read') {
      const ids = (body as { ids?: string[] }).ids;
      list = list.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n));
      return json(200, { data: { unread: unread() } });
    }
    return json(404, { message: 'not mocked' });
  });
  return calls;
}

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}
const renderHeader = () =>
  render(
    <MemoryRouter initialEntries={['/manage/batches']}>
      <SessionProvider>
        <Routes>
          <Route path="*" element={<ManageHeader />} />
        </Routes>
        <Where />
      </SessionProvider>
    </MemoryRouter>,
  );

beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('The notification bell', () => {
  it('shows the unread count to a user with Final approved candidates: View', async () => {
    mockApi(['batches.view', 'final_approved.view'], [note(), note({ id: 'n2' }), note({ id: 'n3', read: true })]);
    renderHeader();
    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toHaveTextContent('2');
  });

  it('has no count when everything is read', async () => {
    mockApi(['batches.view', 'final_approved.view'], [note({ read: true })]);
    renderHeader();
    const bell = await screen.findByRole('button', { name: 'Notifications' });
    expect(bell).toHaveTextContent('');
  });

  it.each<[string, TestRole]>([
    ['an officer', ['officer.view', 'officer.coep']],
    ['a user without final_approved.view', ['students.view', 'activity.view']],
    ['a centre login that sees batches but not the final approval', ['batches.view', 'students.view']],
  ])('is not shown to %s, and nothing is asked', async (_, role) => {
    const calls = mockApi(role, [note()]);
    renderHeader();
    await screen.findByRole('button', { name: 'Logout' });
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/me')).toBe(true));
    expect(screen.queryByRole('button', { name: /Notifications/ })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith('/manage/notifications'))).toBe(false);
  });

  it('opening a notification marks it read and opens its batch', async () => {
    const calls = mockApi(['batches.view', 'final_approved.view'], [note(), note({ id: 'n2', batch: { id: 'b2', code: 'IPP-B-0002', name: 'Pune 2' } })]);
    renderHeader();
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    const panel = screen.getByRole('region', { name: 'Notifications' });
    const items = within(panel).getAllByRole('button', { name: /Batch final approved/ });
    expect(items).toHaveLength(2);
    await userEvent.click(items[1]!);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/manage/batches/b2'));
    expect(calls.filter((c) => c.method === 'POST')).toEqual([{ method: 'POST', path: '/manage/notifications/read', body: { ids: ['n2'] } }]);
    expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
  });

  it('lists the officers\' approvals and rejections as the API words them, each opening its batch', async () => {
    mockApi(['batches.view', 'final_approved.view'], [
      note({ id: 'n1', kind: 'OFFICER_REJECTED', title: 'Rejected by COEP — IPP-B-0001', body: '2 forms of batch Pune 1 were rejected by COEP.' }),
      note({ id: 'n2', kind: 'OFFICER_APPROVED', title: 'Approved by Divisional Officer — IPP-B-0002', body: '30 forms of batch Pune 2 were approved by Divisional Officer.', batch: { id: 'b2', code: 'IPP-B-0002', name: 'Pune 2' } }),
      note({ id: 'n3', read: true }),
    ]);
    renderHeader();
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    const panel = screen.getByRole('region', { name: 'Notifications' });
    expect(within(panel).getByRole('button', { name: /Rejected by COEP — IPP-B-0001/ })).toHaveTextContent('2 forms of batch Pune 1 were rejected by COEP.');
    expect(within(panel).getByRole('button', { name: /Batch final approved/ })).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: /Approved by Divisional Officer — IPP-B-0002/ }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/manage/batches/b2'));
  });

  it('"Mark all read" marks every one read', async () => {
    const calls = mockApi(['batches.view', 'final_approved.view'], [note(), note({ id: 'n2' })]);
    renderHeader();
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument());
    expect(calls.filter((c) => c.method === 'POST')).toEqual([{ method: 'POST', path: '/manage/notifications/read', body: {} }]);
    expect(screen.getByRole('button', { name: 'Mark all read' })).toBeDisabled();
    expect(within(screen.getByRole('region', { name: 'Notifications' })).queryByText('Unread:')).not.toBeInTheDocument();
  });

  it('asks for the count again every minute', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const calls = mockApi(['batches.view', 'final_approved.view'], [note()]);
      renderHeader();
      await screen.findByRole('button', { name: 'Notifications, 1 unread' });
      const asked = () => calls.filter((c) => c.path === '/manage/notifications').length;
      const before = asked();
      await vi.advanceTimersByTimeAsync(60_000);
      await waitFor(() => expect(asked()).toBe(before + 1));
    } finally {
      vi.useRealTimers();
    }
  });
});
