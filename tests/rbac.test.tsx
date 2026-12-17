import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import App from '../src/App';
import { homeOf } from '../src/pages/manage/ManageLayout';
import { RequirePermission, SessionProvider, useCan, useIsSuper } from '../src/session';
import type { ActivityItem, Admin, Overview, Permission, PermissionModule, Role } from '../src/types';
import { access, adminOf, type TestRole } from './admins';

/*
 * Roles and permissions in the tracking panel: the login by email or username, the first page of a user, the sections their
 * permissions give, the pages they may not open, and the Super Admin's Roles, Overview and Activity pages.
 */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const MODULES: PermissionModule[] = [
  {
    key: 'students',
    label: 'Students',
    centre_wise: true,
    actions: [
      { key: 'students.view', action: 'View', label: 'View students' },
      { key: 'students.edit', action: 'Edit', label: 'Edit students' },
      { key: 'students.export', action: 'Export', label: 'Export students' },
    ],
  },
  {
    key: 'batches',
    label: 'Batches',
    centre_wise: true,
    actions: [
      { key: 'batches.view', action: 'View', label: 'View batches' },
      { key: 'batches.create', action: 'Create', label: 'Create batches' },
    ],
  },
  { key: 'activity', label: 'Activity log', centre_wise: false, actions: [{ key: 'activity.view', action: 'View', label: 'View the activity' }] },
];
const role = (over: Partial<Role>): Role => ({
  id: 'r',
  name: 'Role',
  description: null,
  is_super: false,
  is_active: true,
  permissions: [],
  users: 0,
  active_users: 0,
  created_at: '2026-10-01T09:00:00Z',
  updated_at: '2026-10-01T09:00:00Z',
  ...over,
});
const ROLES: Role[] = [
  role({ id: 'r-super', name: 'Super Admin', is_super: true, users: 1, active_users: 1 }),
  role({ id: 'r-officer', name: 'Centre Officer', description: 'Runs a centre', permissions: ['students.view', 'batches.view'], users: 2, active_users: 1 }),
  role({ id: 'r-empty', name: 'Unused', is_active: false }),
];
const ACTIVITY: ActivityItem[] = [
  {
    id: 'a1',
    at: '2026-12-01T10:00:00Z',
    action: 'edp.user.create',
    resource: 'user',
    resource_id: 'abcdef12-3456-4789-8abc-def012345678',
    user_id: 'm1',
    user_name: 'Program Admin',
    username: 'admin',
    details: null,
    ip: '10.0.0.1',
  },
  {
    id: 'a2',
    at: '2026-12-01T10:05:00Z',
    action: 'officer.chain',
    resource: 'setting',
    resource_id: 'officer_chain',
    user_id: 'm1',
    user_name: 'Program Admin',
    username: 'admin',
    details: null,
    ip: '10.0.0.1',
  },
];
const OVERVIEW: Overview = {
  centres: { total: 3, active: 2, inactive: 1 },
  users: { total: 4, active: 3, inactive: 1 },
  roles: { total: 3, active: 2 },
  users_by_role: [
    { id: 'r-super', name: 'Super Admin', count: 1 },
    { id: 'r-officer', name: 'Centre Officer', count: 3 },
  ],
  students_by_centre: [
    { id: 'c1', name: 'Pune Centre', code: 'PUN', count: 12 },
    { id: null, name: null, code: null, count: 2 },
  ],
  recent_activity: ACTIVITY,
};

interface Opts {
  role?: TestRole;
  /* Who /manage/me and the login answer with (default: the role above). */
  admin?: Admin;
  login?: (body: unknown) => Response;
  /* The roles GET /manage/roles answers with (default: ROLES). */
  roles?: Role[];
}
function mockApi(opts: Opts = {}) {
  const calls: { method: string; path: string; query: URLSearchParams; body: unknown }[] = [];
  let roles = [...(opts.roles ?? ROLES)];
  const me = opts.admin ?? adminOf(opts.role ?? 'ADMIN');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://x');
    const path = url.pathname.replace(/^.*\/edp/, '');
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, query: url.searchParams, body });
    if (path === '/manage/me') return json(200, { data: me });
    if (path === '/manage/auth/login') return opts.login?.(body) ?? json(200, { data: { token: 'new-token', admin: me } });
    if (path === '/manage/permissions') return json(200, { data: MODULES });
    if (path === '/manage/roles' && method === 'POST') {
      const created = role({ id: 'r-new', ...(body as Partial<Role>) });
      roles = [...roles, created];
      return json(201, { data: created });
    }
    if (path === '/manage/roles') return json(200, { data: roles });
    const one = /^\/manage\/roles\/([^/]+)$/.exec(path)?.[1];
    if (one && method === 'PATCH') {
      roles = roles.map((r) => (r.id === one ? { ...r, ...(body as Partial<Role>) } : r));
      return json(200, { data: roles.find((r) => r.id === one) });
    }
    if (one && method === 'DELETE') {
      roles = roles.filter((r) => r.id !== one);
      return json(200, { data: { ok: true } });
    }
    if (path === '/manage/overview') return json(200, { data: OVERVIEW });
    if (path === '/manage/activity') return json(200, { data: ACTIVITY, meta: { page: 1, limit: 50, total: 1, totalPages: 1 } });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}
const writes = (calls: ReturnType<typeof mockApi>) => calls.filter((c) => c.method !== 'GET').map((c) => [c.method, c.path, c.body]);

/* Shows where the router is, so a redirect can be checked. */
function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <Where />
    </MemoryRouter>,
  );
const where = () => screen.getByTestId('where').textContent;
const navLinks = () => within(screen.getByRole('navigation', { name: 'Tracking panel sections' })).getAllByRole('link').map((a) => a.textContent);

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Tracking panel login', () => {
  it('logs in with an email ID or a username and opens the user’s first page', async () => {
    const calls = mockApi({ role: ['batches.view'] });
    renderAt('/manage/login');
    await userEvent.type(screen.getByLabelText(/^Email ID or username/), 'officer.pune');
    await userEvent.type(screen.getByLabelText(/^Password/), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /log ?in/i }));
    await waitFor(() => expect(where()).toBe('/manage/batches'));
    expect(writes(calls)).toEqual([['POST', '/manage/auth/login', { login: 'officer.pune', password: 'secret123' }]]);
    expect(localStorage.getItem('edp.manage.token')).toBe('new-token');
  });

  it('the panel beside the form names Student tracking and Batches & reports; not the officer approvals', async () => {
    mockApi();
    renderAt('/manage/login');
    const about = await screen.findByRole('complementary', { name: 'About the programme' });
    const items = within(about).getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(items).toHaveLength(2);
    expect(items[0]).toContain('Student tracking');
    expect(items[1]).toContain('Batches & reports');
    expect(within(about).queryByText(/Officer approvals|Divisional Officer → COEP/)).not.toBeInTheDocument();
  });

  it('asks for both before sending anything', async () => {
    const calls = mockApi();
    renderAt('/manage/login');
    await userEvent.click(screen.getByRole('button', { name: /log ?in/i }));
    expect(screen.getByText('Email ID or username and password are required.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);
  });

  it('the Super Admin starts on the Overview', async () => {
    mockApi();
    renderAt('/manage/login');
    await userEvent.type(screen.getByLabelText(/^Email ID or username/), 'admin@example.com');
    await userEvent.type(screen.getByLabelText(/^Password/), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: /log ?in/i }));
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(where()).toBe('/manage/overview');
    /* No activity log on the Overview. */
    expect(screen.queryByRole('heading', { name: 'Recent activity' })).not.toBeInTheDocument();
  });
});

describe('The first page of a user (/manage/home)', () => {
  it.each<[TestRole, string]>([
    ['ADMIN', '/manage/overview'],
    [['dashboard.view', 'students.view'], '/manage/dashboard'],
    [['students.view', 'batches.view'], '/manage'],
    [['batches.view'], '/manage/batches'],
    [['masters.view'], '/manage/masters/lists'],
    [['technologies.edit'], '/manage/masters/technologies'],
    [['centres.view'], '/manage/centres'],
    [['settings.view'], '/manage/settings'],
    [['cms.edit'], '/manage/cms'],
    /* The activity log is not shown in the panel any more. */
    [['activity.view'], '/manage/no-access'],
    [[], '/manage/no-access'],
  ])('%j → %s', (role, page) => {
    expect(homeOf(adminOf(role))).toBe(page);
  });

  it('is the login page without a user, and a user without permissions is told so', async () => {
    expect(homeOf(null)).toBe('/manage/login');
    localStorage.setItem('edp.manage.token', 'manage-token');
    mockApi({ role: [] });
    renderAt('/manage/home');
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(where()).toBe('/manage/no-access');
    expect(screen.getByRole('navigation', { name: 'Tracking panel sections' })).toBeEmptyDOMElement();
  });
});

describe('The sections a user sees', () => {
  beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));

  it('the Super Admin: every one, with Overview, Users, Roles and External Integration; no Activity', async () => {
    mockApi();
    renderAt('/manage/overview');
    await screen.findByRole('heading', { name: 'Overview' });
    await waitFor(() =>
      expect(navLinks()).toEqual([
        'Overview',
        'Dashboard',
        'Applicants',
        'Batches',
        'Approvals',
        'Masters',
        'Users',
        'Roles',
        'External Integration',
        'Settings',
        'CMS',
      ]),
    );
  });

  it('the old Activity address opens the user’s first page', async () => {
    mockApi();
    renderAt('/manage/activity');
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(where()).toBe('/manage/overview');
  });

  it('a role: only the sections of its permissions; never Overview, Users or Roles', async () => {
    mockApi({ role: ['students.view', 'technologies.view', 'activity.view'] });
    renderAt('/manage/masters/technologies');
    await waitFor(() => expect(navLinks()).toEqual(['Applicants', 'Masters']));
    /* Masters opens on the one master it may see. */
    await userEvent.click(screen.getByRole('link', { name: 'Masters' }));
    await waitFor(() => expect(where()).toBe('/manage/masters/technologies'));
    expect(within(screen.getByRole('navigation', { name: 'Masters' })).getAllByRole('link').map((a) => a.textContent)).toEqual(['Technologies']);
  });

  it('the header shows the role, the username and the user’s centres', async () => {
    mockApi({ admin: { ...adminOf([]), username: 'officer.pune', centres: [{ id: 'c1', name: 'Pune Centre', code: 'PUN' }], all_centres: false } });
    renderAt('/manage/no-access');
    const who = await screen.findByText((_, el) => !!el?.classList.contains('who') && !!el.textContent?.includes('officer.pune'));
    expect(who).toHaveTextContent('Customofficer.pune PUN');
    expect(within(who).getByTitle('Pune Centre')).toHaveTextContent('PUN');
  });
});

describe('Pages a user may not open', () => {
  beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));

  it.each([
    ['/manage/overview', 'superOnly'],
    ['/manage/users', 'superOnly'],
    ['/manage/roles', 'superOnly'],
    ['/manage/settings', 'settings.view'],
    ['/manage/batches', 'batches.view'],
    ['/manage/applicants/s1/edit', 'students.edit'],
  ])('%s (%s) sends the user to their first page', async (path) => {
    mockApi({ role: ['activity.view'] });
    renderAt(path);
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(where()).toBe('/manage/no-access');
  });

  it('without a session: the login page', async () => {
    localStorage.clear();
    mockApi();
    renderAt('/manage/roles');
    await waitFor(() => expect(where()).toBe('/manage/login'));
  });
});

describe('RequirePermission, useCan and useIsSuper', () => {
  function Probe() {
    const students = useCan('students.view');
    const either = useCan('cms.edit', 'batches.create');
    const isSuper = useIsSuper();
    return <p>{JSON.stringify({ students, either, isSuper })}</p>;
  }
  const renderGuarded = (guard: { can?: Permission[]; superOnly?: boolean; elsewhere?: string }) =>
    render(
      <MemoryRouter initialEntries={['/guarded']}>
        <SessionProvider>
          <Routes>
            <Route
              path="/guarded"
              element={
                <RequirePermission {...guard}>
                  <h1>Inside</h1>
                  <Probe />
                </RequirePermission>
              }
            />
            <Route path="/manage/home" element={<h1>Home</h1>} />
            <Route path="/elsewhere" element={<h1>Elsewhere</h1>} />
            <Route path="/manage/login" element={<h1>Login</h1>} />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    );
  beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));

  it('lets in a user with any of the permissions', async () => {
    mockApi({ role: ['batches.create'] });
    renderGuarded({ can: ['students.edit', 'batches.create'] });
    expect(await screen.findByRole('heading', { name: 'Inside' })).toBeInTheDocument();
    expect(screen.getByText('{"students":false,"either":true,"isSuper":false}')).toBeInTheDocument();
  });

  it('sends anyone else to /manage/home, or to where it says', async () => {
    mockApi({ role: ['students.view'] });
    const a = renderGuarded({ can: ['students.edit'] });
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    a.unmount();
    renderGuarded({ can: ['students.edit'], elsewhere: '/elsewhere' });
    expect(await screen.findByRole('heading', { name: 'Elsewhere' })).toBeInTheDocument();
  });

  it('superOnly: the Super Admin alone, whatever permissions another user has', async () => {
    mockApi({ admin: { ...adminOf(['students.view']), permissions: access('ADMIN').permissions } });
    const a = renderGuarded({ superOnly: true });
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    a.unmount();
    vi.restoreAllMocks();
    mockApi();
    renderGuarded({ superOnly: true, can: ['students.edit'] });
    expect(await screen.findByRole('heading', { name: 'Inside' })).toBeInTheDocument();
    /* The Super Admin has every permission. */
    expect(screen.getByText('{"students":true,"either":true,"isSuper":true}')).toBeInTheDocument();
  });

  it('sends a visitor without a session to the login', async () => {
    localStorage.clear();
    mockApi();
    renderGuarded({ can: ['students.view'] });
    expect(await screen.findByRole('heading', { name: 'Login' })).toBeInTheDocument();
  });
});

describe('Roles (the Super Admin’s)', () => {
  beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));

  it('lists the roles with their permissions, users and status; the Super Admin’s cannot be changed', async () => {
    mockApi();
    renderAt('/manage/roles');
    const officer = await screen.findByRole('row', { name: /Centre Officer/ });
    expect(officer).toHaveTextContent('Runs a centre');
    await waitFor(() => expect(officer).toHaveTextContent('2 of 6'));
    expect(officer).toHaveTextContent('2 (1 active)');
    expect(officer).toHaveTextContent('Active');
    /* A role with users cannot be deleted. */
    expect(within(officer).getByRole('button', { name: 'Delete' })).toBeDisabled();
    const superRow = screen.getByRole('row', { name: /Super Admin/ });
    expect(superRow).toHaveTextContent('All');
    expect(superRow).toHaveTextContent('Cannot be changed');
    expect(within(superRow).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Unused/ })).toHaveTextContent('Inactive');
  });

  it('adds a role with the permissions ticked in the matrix', async () => {
    const calls = mockApi();
    renderAt('/manage/roles');
    await screen.findByRole('row', { name: /Centre Officer/ });
    const add = screen.getByRole('button', { name: '+ Add role' });
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    const dialog = screen.getByRole('dialog', { name: 'Add role' });
    /* One column per action; a cell only where the module has it. */
    expect(within(dialog).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Module', 'All', 'View', 'Edit', 'Export', 'Create']);
    expect(within(dialog).queryByRole('checkbox', { name: 'Students: Create batches' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Students').closest('tr')).toHaveTextContent('· own centres');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add role' }));
    expect(within(dialog).getByText('Role name must be 2–80 characters')).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);

    await userEvent.type(within(dialog).getByLabelText(/^Role name/), '  Batch Officer ');
    await userEvent.type(within(dialog).getByLabelText(/^Description/), 'Makes batches');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'All of Batches' }));
    expect(within(dialog).getByRole('checkbox', { name: 'Batches: View batches' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Batches: Create batches' })).toBeChecked();
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Students: View students' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Activity log: View the activity' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Activity log: View the activity' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add role' }));

    expect(await screen.findByText('Role Batch Officer added.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      [
        'POST',
        '/manage/roles',
        { name: 'Batch Officer', description: 'Makes batches', is_active: true, permissions: ['batches.view', 'batches.create', 'students.view'] },
      ],
    ]);
    expect(await screen.findByRole('row', { name: /Batch Officer/ })).toHaveTextContent('3 of 6');
  });

  it('edits a role: its permissions as they are, a module cleared with All, switched off', async () => {
    const calls = mockApi();
    renderAt('/manage/roles');
    const officer = await screen.findByRole('row', { name: /Centre Officer/ });
    await waitFor(() => expect(within(officer).getByRole('button', { name: 'Edit' })).toBeEnabled());
    await userEvent.click(within(officer).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit role Centre Officer' });
    expect(within(dialog).getByRole('checkbox', { name: 'Students: View students' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'All of Students' })).not.toBeChecked();
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'All of Students' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'All of Students' }));
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /^Active/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Role Centre Officer saved.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([
      ['PATCH', '/manage/roles/r-officer', { name: 'Centre Officer', description: 'Runs a centre', is_active: false, permissions: ['batches.view'] }],
    ]);
  });

  it('a role that still has a retired permission stored (as on live): not counted, not sent back, so it saves', async () => {
    const calls = mockApi({
      roles: ROLES.map((r) => (r.id === 'r-officer' ? { ...r, permissions: ['approval.return' as Permission, ...r.permissions] } : r)),
    });
    renderAt('/manage/roles');
    const officer = await screen.findByRole('row', { name: /Centre Officer/ });
    await waitFor(() => expect(officer).toHaveTextContent('2 of 6'));
    await userEvent.click(within(officer).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit role Centre Officer' });
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Activity log: View the activity' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Role Centre Officer saved.')).toBeInTheDocument();
    const [write, ...more] = writes(calls);
    expect(more).toEqual([]);
    expect(write!.slice(0, 2)).toEqual(['PATCH', '/manage/roles/r-officer']);
    expect([...(write![2] as { permissions: string[] }).permissions].sort()).toEqual(['activity.view', 'batches.view', 'students.view']);
  });

  it('deletes a role without users after asking', async () => {
    const calls = mockApi();
    renderAt('/manage/roles');
    const unused = await screen.findByRole('row', { name: /Unused/ });
    await userEvent.click(within(unused).getByRole('button', { name: 'Delete' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^(Yes, )?delete/i }));
    expect(await screen.findByText('Role Unused deleted.')).toBeInTheDocument();
    expect(writes(calls)).toEqual([['DELETE', '/manage/roles/r-empty', undefined]]);
    await waitFor(() => expect(screen.queryByRole('row', { name: /Unused/ })).not.toBeInTheDocument());
  });
});

describe('Overview (the Super Admin’s)', () => {
  beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));

  it('the overview: centres, users, roles and students by centre; no activity', async () => {
    mockApi();
    renderAt('/manage/overview');
    expect(await screen.findByText('2 active · 1 inactive')).toBeInTheDocument();
    expect(screen.getByText('3 active · 1 inactive')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Centre Officer/ })).toHaveTextContent('3');
    const pune = screen.getByRole('row', { name: /Pune Centre \(PUN\)/ });
    expect(within(pune).getByRole('link', { name: '12' })).toHaveAttribute('href', '/manage?centre_id=c1');
    expect(screen.getByRole('row', { name: /No centre/ })).toHaveTextContent('2');
    expect(screen.queryByRole('row', { name: /User create/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All activity →' })).not.toBeInTheDocument();
  });
});
