import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import App from '../src/App';
import { forgetApps } from '../src/pages/manage/AppButtons';
import type { ExternalIntegration, ManageUser, MyApp } from '../src/types';
import { access, findSignedInRole, type TestRole } from './admins';

/*
 * External Integration: the Super Admin's list of the external applications (LMS Lite) each panel user opens signed in, and
 * the user's buttons in the top bar, each opening its application in a new tab through a one-time sign-in link.
 */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const LINK = 'https://lms.example.test/login-link?t=ONE_TIME_TOKEN';

const staff = (over: Partial<ManageUser>): ManageUser => ({
  id: 'u-asha',
  name: 'Asha Trainer',
  username: 'asha',
  email: 'asha@example.test',
  mobile: null,
  role: { id: 'r-auditor', name: 'TP Auditor', is_super: false },
  all_centres: true,
  centres: [],
  permissions: [],
  is_active: true,
  last_login_at: null,
  created_at: '2026-12-01T09:00:00Z',
  ...over,
});
const USERS: ManageUser[] = [
  staff({}),
  staff({ id: 'u-ravi', name: 'Ravi Officer', username: 'ravi', email: 'ravi@example.test', is_active: false }),
];

const integration = (over: Partial<ExternalIntegration> = {}): ExternalIntegration => ({
  id: 'i1',
  user: { id: 'u-asha', name: 'Asha Trainer', username: 'asha', email: 'asha@example.test', role: 'TP Auditor', is_active: true, deleted: false },
  application_name: 'LMS',
  application_url: 'https://lms.example.test',
  external_username: 'asha.lms@example.test',
  has_password: true,
  is_active: true,
  created_at: '2026-12-17T04:30:00Z',
  updated_at: '2026-12-17T04:30:00Z',
  created_by: 'Super Admin',
  updated_by: 'Super Admin',
  ...over,
});

interface Call {
  method: string;
  path: string;
  body: unknown;
}
function mockApi(o: { role?: TestRole; list?: ExternalIntegration[]; apps?: MyApp[]; open?: (id: string) => Response; save?: () => Response } = {}) {
  const calls: Call[] = [];
  let list = o.list ?? [integration()];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input), 'http://x').pathname.replace(/^.*?\/manage/, '/manage');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Program Admin', email: 'admin@example.com', ...access(o.role ?? 'ADMIN') } });
    if (path === '/manage/me/apps') return json(200, { data: o.apps ?? [] });
    const opening = /^\/manage\/me\/apps\/([^/]+)\/open$/.exec(path);
    if (opening && method === 'POST')
      return o.open ? o.open(opening[1]!) : json(200, { data: { url: LINK, expires_at: '2026-12-17T10:02:00.000Z', expires_in_seconds: 120 } });
    if (path === '/manage/users') return json(200, { data: USERS });
    if (path === '/manage/notifications') return json(200, { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0, unread: 0 } });
    if (path === '/manage/integrations' && method === 'GET') return json(200, { data: list });
    if (path === '/manage/integrations' && method === 'POST') {
      if (o.save) return o.save();
      const b = body as { panel_user_id: string; application_name: string; application_url: string; external_username: string; is_active: boolean };
      const made = integration({
        id: 'i2',
        user: { ...integration().user, id: b.panel_user_id, name: USERS.find((u) => u.id === b.panel_user_id)!.name },
        application_name: b.application_name,
        application_url: b.application_url,
        external_username: b.external_username,
        is_active: b.is_active,
      });
      list = [...list, made];
      return json(201, { data: made });
    }
    const one = /^\/manage\/integrations\/([^/]+)$/.exec(path);
    if (one && method === 'PATCH') {
      if (o.save) return o.save();
      list = list.map((r) => (r.id === one[1] ? { ...r, ...(body as object) } : r));
      return json(200, { data: list.find((r) => r.id === one[1]) });
    }
    if (one && method === 'DELETE') {
      list = list.filter((r) => r.id !== one[1]);
      return json(200, { data: null });
    }
    const status = /^\/manage\/integrations\/([^/]+)\/status$/.exec(path);
    if (status && method === 'PATCH') {
      list = list.map((r) => (r.id === status[1] ? { ...r, is_active: (body as { is_active: boolean }).is_active } : r));
      return json(200, { data: list.find((r) => r.id === status[1]) });
    }
    return json(404, { message: 'not mocked' });
  });
  return calls;
}

function Where() {
  const { pathname } = useLocation();
  return <output data-testid="where">{pathname}</output>;
}
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
const writes = (calls: Call[]) => calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.path, c.body]);

/* A stand-in for the new tab: what the page does to it. */
function fakeTab() {
  const tab = {
    opener: {} as unknown,
    closed: false,
    document: { title: '', body: { textContent: '' } },
    location: { replace: vi.fn() },
    close: vi.fn(() => {
      tab.closed = true;
    }),
  };
  return tab;
}

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  forgetApps();
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Super Admin → External Integration', () => {
  it('lists each user’s applications with the password hidden, and shows one', async () => {
    mockApi({ list: [integration(), integration({ id: 'i3', application_name: 'Library', is_active: false })] });
    renderAt('/manage/integrations');
    expect(await screen.findByRole('heading', { name: 'External Integration' })).toBeInTheDocument();
    const table = await screen.findByRole('table');
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3));
    const lms = within(table).getAllByRole('row')[1]!;
    expect(lms).toHaveTextContent('Asha Trainer');
    expect(lms).toHaveTextContent('https://lms.example.test');
    expect(lms).toHaveTextContent('asha.lms@example.test');
    expect(within(lms).getByLabelText('Password saved, hidden')).toHaveTextContent('••••••••');
    expect(within(lms).getByText('Active')).toBeInTheDocument();
    expect(within(within(table).getAllByRole('row')[2]!).getByText('Inactive')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'External Integration' })).toHaveClass('active');

    await userEvent.click(screen.getByRole('button', { name: 'View LMS of Asha Trainer' }));
    const view = screen.getByRole('dialog', { name: 'LMS of Asha Trainer' });
    expect(view).toHaveTextContent('Saved (hidden)');
    expect(view).toHaveTextContent('Active: shown to the user');
    expect(view).toHaveTextContent('17/12/2026');
  });

  it('adds an application against a staff user, checking the address and the password first', async () => {
    const calls = mockApi({ list: [] });
    renderAt('/manage/integrations');
    await screen.findByText('No external applications yet.');
    await userEvent.click(screen.getByRole('button', { name: '+ Add integration' }));
    const dialog = screen.getByRole('dialog', { name: 'Add an external application' });
    const userSelect = within(dialog).getByRole('combobox', { name: /^User\b/ });
    /* Panel users only (the API lists no students); an inactive one is marked. */
    await waitFor(() => expect(within(userSelect).getAllByRole('option')).toHaveLength(3));
    expect(within(userSelect).getByRole('option', { name: 'Ravi Officer (ravi) · TP Auditor · inactive' })).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: /External application name/ })).toHaveValue('LMS');

    await userEvent.selectOptions(userSelect, 'u-asha');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /External application URL/ }), 'http://lms.example.test');
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Username \/ Email/ }), 'asha.lms@example.test');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('The address must start with https://')).toBeInTheDocument();
    expect(within(dialog).getByText('Password is required')).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);

    const url = within(dialog).getByRole('textbox', { name: /External application URL/ });
    await userEvent.clear(url);
    await userEvent.type(url, 'https://lms.example.test');
    await userEvent.type(within(dialog).getByLabelText(/^Password/), 'Lms Secret#2026');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('LMS of Asha Trainer added.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      [
        'POST',
        '/manage/integrations',
        {
          panel_user_id: 'u-asha',
          application_name: 'LMS',
          application_url: 'https://lms.example.test',
          external_username: 'asha.lms@example.test',
          is_active: true,
          password: 'Lms Secret#2026',
        },
      ],
    ]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('edits without the password unless a new one is typed, and shows what the API refuses', async () => {
    let refuse = true;
    const calls = mockApi({
      save: () =>
        refuse
          ? json(409, { message: 'This user already has an application with this name. Edit that one instead.', error: { code: 'INTEGRATION_EXISTS' } })
          : json(200, { data: integration({ application_name: 'LMS Lite' }) }),
    });
    renderAt('/manage/integrations');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit LMS of Asha Trainer' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit LMS of Asha Trainer' });
    expect(within(dialog).getByLabelText(/^Password/)).toHaveValue('');
    expect(within(dialog).getByText('Saved, hidden. Leave it empty to keep it; type a new one to replace it.')).toBeInTheDocument();
    const name = within(dialog).getByRole('textbox', { name: /External application name/ });
    await userEvent.clear(name);
    await userEvent.type(name, 'LMS Lite');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('This user already has an application with this name. Edit that one instead.')).toBeInTheDocument();

    refuse = false;
    await userEvent.type(within(dialog).getByLabelText(/^Password/), 'New pass 1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('LMS Lite of Asha Trainer saved.')).toBeInTheDocument();
    const patches = writes(calls);
    expect(patches[0]).toEqual([
      'PATCH',
      '/manage/integrations/i1',
      { panel_user_id: 'u-asha', application_name: 'LMS Lite', application_url: 'https://lms.example.test', external_username: 'asha.lms@example.test', is_active: true },
    ]);
    expect(patches[1]![2]).toMatchObject({ application_name: 'LMS Lite', password: 'New pass 1' });
  });

  it('deactivates, activates and deletes', async () => {
    const calls = mockApi();
    renderAt('/manage/integrations');
    await userEvent.click(await screen.findByRole('button', { name: 'Make LMS of Asha Trainer inactive' }));
    expect(await screen.findByText('LMS of Asha Trainer is now inactive.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Make LMS of Asha Trainer active' }));
    expect(await screen.findByText('LMS of Asha Trainer is now active.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Delete LMS of Asha Trainer' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Delete LMS of Asha Trainer?' });
    expect(confirm).toHaveTextContent('the saved password is deleted. This cannot be undone.');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Yes, delete' }));
    expect(await screen.findByText('LMS of Asha Trainer deleted.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      ['PATCH', '/manage/integrations/i1/status', { is_active: false }],
      ['PATCH', '/manage/integrations/i1/status', { is_active: true }],
      ['DELETE', '/manage/integrations/i1', undefined],
    ]);
    expect(await screen.findByText('No external applications yet.')).toBeInTheDocument();
  });

  it('is the Super Admin’s only: not in another user’s menu, and its address opens their first page', async () => {
    const calls = mockApi({ role: ['batches.view'] });
    renderAt('/manage/integrations');
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/manage/batches'));
    expect(screen.queryByRole('link', { name: 'External Integration' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === '/manage/integrations')).toBe(false);
  });
});

describe('the user’s applications in the top bar', () => {
  const signedIn = async (apps: MyApp[], extra: Parameters<typeof mockApi>[0] = {}) => {
    const calls = mockApi({ role: [], apps, ...extra });
    renderAt('/manage/no-access');
    await findSignedInRole('Custom');
    return calls;
  };

  it('shows a button for each of the user’s active applications, by its name; none without', async () => {
    await signedIn([
      { id: 'a1', name: 'LMS' },
      { id: 'a2', name: 'Library' },
    ]);
    const group = await screen.findByRole('group', { name: 'Applications' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['LMS', 'Library']);
    expect(within(group).getByRole('button', { name: 'LMS' })).toHaveAttribute('title', 'Open LMS in a new tab, signed in');
  });

  it('shows nothing when the user has none', async () => {
    const calls = await signedIn([]);
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/me/apps')).toBe(true));
    expect(screen.queryByRole('group', { name: 'Applications' })).not.toBeInTheDocument();
  });

  it('opens the application in a new tab, signed in through the one-time link', async () => {
    const tab = fakeTab();
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const calls = await signedIn([{ id: 'a1', name: 'LMS' }]);
    await userEvent.click(await screen.findByRole('button', { name: 'LMS' }));
    await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(LINK));
    expect(open).toHaveBeenCalledWith('', '_blank');
    /* The tab cannot reach back to the panel. */
    expect(tab.opener).toBeNull();
    expect(tab.close).not.toHaveBeenCalled();
    expect(writes(calls)).toEqual([['POST', '/manage/me/apps/a1/open', undefined]]);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('says what went wrong, closes the empty tab, and keeps the user signed in', async () => {
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    await signedIn([{ id: 'a1', name: 'LMS' }], {
      open: () =>
        json(409, {
          message: 'The LMS email or password saved for you is not right. Ask the Super Admin to update it.',
          error: { code: 'APP_LOGIN_FAILED' },
        }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'LMS' }));
    const alert = await screen.findByRole('alertdialog', { name: 'Could not open LMS' });
    expect(alert).toHaveTextContent('The LMS email or password saved for you is not right. Ask the Super Admin to update it.');
    expect(tab.close).toHaveBeenCalled();
    expect(tab.location.replace).not.toHaveBeenCalled();
    await userEvent.click(within(alert).getByRole('button', { name: 'OK' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await findSignedInRole('Custom')).toBeInTheDocument();
    expect(localStorage.getItem('edp.manage.token')).toBe('manage-token');
  });

  it('never follows a link that is not https', async () => {
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    await signedIn([{ id: 'a1', name: 'LMS' }], { open: () => json(200, { data: { url: 'javascript:alert(1)' } }) });
    await userEvent.click(await screen.findByRole('button', { name: 'LMS' }));
    expect(await screen.findByRole('alertdialog', { name: 'Could not open LMS' })).toHaveTextContent('LMS did not send a sign-in link.');
    expect(tab.location.replace).not.toHaveBeenCalled();
    expect(tab.close).toHaveBeenCalled();
  });

  it('offers the link in a dialog when the browser blocks the new tab', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    await signedIn([{ id: 'a1', name: 'LMS' }]);
    await userEvent.click(await screen.findByRole('button', { name: 'LMS' }));
    const dialog = await screen.findByRole('dialog', { name: 'LMS is ready' });
    expect(dialog).toHaveTextContent('within 2 minutes');
    const link = within(dialog).getByRole('link', { name: 'Open LMS' });
    expect(link).toHaveAttribute('href', LINK);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  /* The officers' screens have a top bar of their own (officer/SarthiFrame). */
  it.each<[string, TestRole, string]>([
    ['Head Office', ['officer.view', 'officer.head_office', 'final_approved.view'], '/manage/officer'],
    ['COEP', ['officer.view', 'officer.coep'], '/manage/officer/batches'],
    ['a Divisional Officer', ['officer.view', 'officer.division'], '/manage/officer/applications'],
  ])('shows them to %s too, in the officers’ top bar, and opens them', async (_who, role, path) => {
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const calls = mockApi({ role, apps: [{ id: 'a1', name: 'LMS' }] });
    const { container } = renderAt(path);
    const button = await screen.findByRole('button', { name: 'LMS' });
    expect(container.querySelector('.sa-topbar')).toContainElement(button);
    expect(container.querySelector('.topbar')).toBeNull();
    await userEvent.click(button);
    await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(LINK));
    expect(writes(calls)).toEqual([['POST', '/manage/me/apps/a1/open', undefined]]);
  });

  it('shows no applications in the officers’ top bar when the officer has none', async () => {
    const calls = mockApi({ role: ['officer.view', 'officer.head_office'], apps: [] });
    const { container } = renderAt('/manage/officer');
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/me/apps')).toBe(true));
    expect(container.querySelector('.sa-topbar')).not.toBeNull();
    expect(screen.queryByRole('group', { name: 'Applications' })).not.toBeInTheDocument();
  });

  it('puts four or more applications in one Apps menu', async () => {
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const calls = await signedIn(['LMS', 'Library', 'Exams', 'Jobs'].map((name, i) => ({ id: `a${i}`, name })));
    const menuButton = await screen.findByRole('button', { name: /Apps/ });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(menuButton);
    const menu = screen.getByRole('menu', { name: 'Applications' });
    expect(within(menu).getAllByRole('menuitem').map((b) => b.textContent)).toEqual(['LMS', 'Library', 'Exams', 'Jobs']);
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Exams' }));
    await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith(LINK));
    expect(writes(calls)).toEqual([['POST', '/manage/me/apps/a2/open', undefined]]);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
