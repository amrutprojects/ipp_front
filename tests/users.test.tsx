import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import type { Applicant, Centre, FollowUp, ManageUser, PermissionModule, Role } from '../src/types';
import { access, findSignedInRole, type TestRole } from './admins';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const VIEW_ONLY = 'Your account can only view. Ask an administrator to make this change.';

const SUPER = { id: 'r-super', name: 'Super Admin', is_super: true };
const OFFICER = { id: 'r-officer', name: 'Centre Officer', is_super: false };

const user = (over: Partial<ManageUser> = {}): ManageUser => ({
  id: 'm1',
  name: 'Program Admin',
  username: 'admin',
  email: 'admin@example.com',
  mobile: null,
  role: SUPER,
  all_centres: true,
  centres: [],
  permissions: [],
  is_active: true,
  last_login_at: '2026-10-27T09:00:00Z',
  created_at: '2026-10-01T09:00:00Z',
  ...over,
});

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
  role({ ...SUPER, users: 1, active_users: 1 }),
  role({ ...OFFICER, permissions: ['students.view', 'followups.view'], users: 1, active_users: 1 }),
];
const MODULES: PermissionModule[] = [
  {
    key: 'students',
    label: 'Students',
    centre_wise: true,
    actions: [
      { key: 'students.view', action: 'View', label: 'View students' },
      { key: 'students.edit', action: 'Edit', label: 'Edit students' },
    ],
  },
  { key: 'followups', label: 'Follow-ups', centre_wise: true, actions: [{ key: 'followups.view', action: 'View', label: 'View follow-ups' }] },
];

const centre: Centre = {
  id: 'c1',
  name: 'Baramati Centre',
  code: 'PUN-01',
  stateId: 's1',
  stateName: 'Maharashtra',
  stateCode: 'MH',
  stateIsActive: true,
  districtId: 'd1',
  districtName: 'Pune',
  districtCode: 'PUN',
  districtIsActive: true,
  talukaId: null,
  talukaName: null,
  talukaCode: null,
  talukaIsActive: null,
  address: null,
  pinCode: null,
  contactPerson: null,
  contactNumber: null,
  email: null,
  technologies: [{ code: 'T03', name: 'Web Design & Development', usable: true }],
  isActive: true,
  createdAt: '2026-10-24T11:30:00Z',
  updatedAt: '2026-10-24T11:30:00Z',
};

const applicant: Applicant = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Rohan Pawar',
  email: 'rohan@example.com',
  mobile_number: '9000000000',
  stage: 'MAIN_DONE',
  stage_label: 'Step 2 filled (Main Form)',
  account_created_at: '2026-10-24T11:30:00Z',
  otp_verified_at: '2026-10-24T11:55:00Z',
  last_login_at: null,
  basic_completed_at: '2026-10-24T11:57:00Z',
  main_completed_at: '2026-10-24T11:57:00Z',
  submitted_at: null,
  registration_id: null,
  registration_number: null,
  district_id: null,
  district: null,
  category: null,
  centre: null,
  documents: { uploaded: 0, verified: 0 },
  documents_verified: false,
  final_verified: false,
  last_activity_at: '2026-10-24T12:00:00Z',
  follow_up: null,
  can_approve: false,
  can_batch: false,
  approval: null,
};

const history: FollowUp[] = [
  { status: 'CALLED', status_label: 'Follow-up call', note: 'Will upload by Friday', at: '2026-10-24T12:30:00Z', by: 'Program Admin' },
];

interface Opts {
  role?: TestRole;
  createUser?: (body: unknown) => Response;
  centreStatus?: () => Response;
}

function mockApi(opts: Opts = {}) {
  const role = opts.role ?? 'ADMIN';
  let users: ManageUser[] = [
    user(),
    user({
      id: 'm2',
      name: 'Asha Patil',
      username: 'asha',
      email: 'asha@example.com',
      mobile: '9876543210',
      role: OFFICER,
      all_centres: false,
      centres: [{ id: 'c1', name: 'Baramati Centre', code: 'PUN-01' }],
      last_login_at: null,
    }),
  ];
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const path = new URL(url, 'http://x').pathname.replace(/^.*?\/manage/, '/manage');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    const viewer = role !== 'ADMIN';
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Program Admin', email: 'admin@example.com', ...access(role) } });
    if (path === '/manage/users' && method === 'GET') return viewer ? json(403, { message: VIEW_ONLY }) : json(200, { data: users });
    if (path === '/manage/users' && method === 'POST') {
      if (opts.createUser) return opts.createUser(body);
      const b = body as { name: string; username: string; email: string; role_id: string };
      const created = user({
        id: 'm3',
        name: b.name,
        username: b.username,
        email: b.email,
        role: ROLES.find((r) => r.id === b.role_id) ?? OFFICER,
        last_login_at: null,
        created_at: '2026-10-28T10:00:00Z',
      });
      users = [created, ...users];
      return json(201, { data: created });
    }
    if (path === '/manage/roles') return json(200, { data: ROLES });
    if (path === '/manage/permissions') return json(200, { data: MODULES });
    const one = /^\/manage\/users\/([^/]+)$/.exec(path);
    if (one && method === 'GET') return json(200, { data: users.find((u) => u.id === one[1]) });
    if (one && method === 'PATCH') {
      users = users.map((u) => (u.id === one[1] ? { ...u, name: (body as { name: string }).name } : u));
      return json(200, { data: users.find((u) => u.id === one[1]) });
    }
    if (/^\/manage\/users\/[^/]+\/password$/.test(path) && method === 'PUT') return json(200, { data: { ok: true } });
    const status = /^\/manage\/users\/([^/]+)\/status$/.exec(path);
    if (status && method === 'PATCH') {
      users = users.map((u) => (u.id === status[1] ? { ...u, is_active: (body as { is_active: boolean }).is_active } : u));
      return json(200, { data: users.find((u) => u.id === status[1]) });
    }
    if (path === '/manage/centres') return json(200, { data: [centre], meta: { page: 1, limit: 25, total: 1, totalPages: 1 } });
    if (path === '/manage/centres/c1/status') return opts.centreStatus ? opts.centreStatus() : json(200, { data: { ...centre, isActive: false } });
    if (path === '/manage/centres/c1') return json(200, { data: centre });
    if (path === '/manage/summary')
      return json(200, { data: { total: 1, counts: {}, stages: [], follow_ups: { NONE: 0, PENDING: 0, CALLED: 1, SECOND_CALL: 0, FORM_FILLED: 0 } } });
    if (path === '/manage/filters') return json(200, { data: { districts: [], categories: [], centres: [], stages: [] } });
    if (path === '/manage/settings/batch-sizes') return json(200, { data: { centres: [{ centre_id: 'c1', name: 'Baramati Centre', size: 2 }] } });
    if (path === '/manage/applicants')
      return json(200, { data: [{ ...applicant, follow_up: history[0] }], meta: { page: 1, limit: 25, total: 1, totalPages: 1 } });
    if (path.endsWith('/follow-ups') && method === 'GET') return json(200, { data: history });
    if (path.endsWith('/follow-ups') && method === 'POST') return viewer ? json(403, { message: VIEW_ONLY }) : json(201, { data: history });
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

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/* Fills the details of a new user (role and centres are left to the test). */
async function fillDetails() {
  await userEvent.type(await screen.findByLabelText(/^Full name/), '  Ravi Shinde ');
  await userEvent.type(screen.getByLabelText(/^Username/), 'Ravi.S');
  await userEvent.type(screen.getByLabelText(/^Email/), 'ravi@example.com');
  await userEvent.type(screen.getByLabelText(/^Mobile number/), '98765 43210');
  await userEvent.type(screen.getByLabelText(/^Password/), 'secret123');
}

describe('Users (tracking panel, the Super Admin only)', () => {
  it('lists the users with username, role, centres and status; one’s own row has no deactivate or delete', async () => {
    mockApi();
    renderAt('/manage/users');
    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Users' })).toHaveAttribute('href', '/manage/users');
    expect(screen.getByRole('link', { name: 'Roles' })).toHaveAttribute('href', '/manage/roles');
    const asha = await screen.findByRole('row', { name: /Asha Patil/ });
    expect(asha).toHaveTextContent('asha@example.com');
    expect(asha).toHaveTextContent('9876543210');
    expect(asha).toHaveTextContent('Centre Officer');
    expect(asha).toHaveTextContent('PUN-01');
    expect(asha).toHaveTextContent('Active');
    expect(within(asha).getByRole('button', { name: 'Deactivate Asha Patil' })).toBeInTheDocument();
    expect(within(asha).getByRole('button', { name: 'View Asha Patil' })).toBeInTheDocument();
    expect(within(asha).getByRole('button', { name: 'Edit Asha Patil' })).toBeInTheDocument();
    expect(within(asha).getByRole('button', { name: 'Delete Asha Patil' })).toBeInTheDocument();
    expect(within(asha).getByRole('button', { name: 'Reset the password of Asha Patil' })).toBeInTheDocument();
    const me = screen.getByRole('row', { name: /Program Admin/ });
    expect(me).toHaveTextContent('Super Admin');
    expect(me).toHaveTextContent('All centres');
    /* One's own account: viewed, edited and its password reset, never deactivated or deleted. */
    expect(within(me).getAllByRole('button').map((b) => b.textContent)).toEqual(['View', 'Edit', 'Reset password']);
  });

  it('filters by search, role and status', async () => {
    const calls = mockApi();
    renderAt('/manage/users');
    await screen.findByRole('row', { name: /Asha Patil/ });
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Role' }), await screen.findByRole('option', { name: 'Centre Officer' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'INACTIVE');
    await userEvent.type(screen.getByRole('textbox', { name: 'Search users' }), 'asha');
    await waitFor(() => {
      const last = calls.filter((c) => c.method === 'GET' && new URL(c.url, 'http://x').pathname.endsWith('/manage/users')).pop()!;
      const q = new URL(last.url, 'http://x').searchParams;
      expect([q.get('search'), q.get('role_id'), q.get('status')]).toEqual(['asha', 'r-officer', 'INACTIVE']);
    });
  });

  it('deactivates a user after confirming', async () => {
    const calls = mockApi();
    renderAt('/manage/users');
    const asha = await screen.findByRole('row', { name: /Asha Patil/ });
    await userEvent.click(within(asha).getByRole('button', { name: 'Deactivate Asha Patil' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Deactivate Asha Patil?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, deactivate' }));
    await waitFor(() => expect(screen.getByRole('row', { name: /Asha Patil/ })).toHaveTextContent('Inactive'));
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.url).toMatch(/\/manage\/users\/m2\/status$/);
    expect(patch.body).toEqual({ is_active: false });
    expect(screen.getByText('Asha Patil deactivated.')).toBeInTheDocument();
  });

  it('resets a password: checked first, then PUT /manage/users/:id/password', async () => {
    const calls = mockApi();
    renderAt('/manage/users');
    const asha = await screen.findByRole('row', { name: /Asha Patil/ });
    await userEvent.click(within(asha).getByRole('button', { name: 'Reset the password of Asha Patil' }));
    const dialog = screen.getByRole('dialog', { name: 'Reset the password of Asha Patil' });
    await userEvent.type(within(dialog).getByLabelText(/^New password/), 'abcdefgh');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set password' }));
    expect(within(dialog).getByText('Password must contain a digit')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    await userEvent.clear(within(dialog).getByLabelText(/^New password/));
    await userEvent.type(within(dialog).getByLabelText(/^New password/), 'newpass123');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set password' }));
    expect(await screen.findByText('The password of Asha Patil was changed.')).toBeInTheDocument();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toMatch(/\/manage\/users\/m2\/password$/);
    expect(put.body).toEqual({ password: 'newpass123' });
  });

  it('Edit opens the user’s own page with their role, centres and permissions', async () => {
    const calls = mockApi();
    renderAt('/manage/users');
    const asha = await screen.findByRole('row', { name: /Asha Patil/ });
    await userEvent.click(within(asha).getByRole('button', { name: 'Edit Asha Patil' }));
    expect(await screen.findByRole('heading', { name: 'Edit Asha Patil' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Role/)).toHaveValue('r-officer');
    expect(screen.getByRole('checkbox', { name: /Baramati Centre/ })).toBeChecked();
    expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('User Asha Patil saved.')).toBeInTheDocument();
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.url).toMatch(/\/manage\/users\/m2$/);
    expect(patch.body).toEqual({
      name: 'Asha Patil',
      username: 'asha',
      email: 'asha@example.com',
      mobile: '9876543210',
      role_id: 'r-officer',
      all_centres: false,
      centre_ids: ['c1'],
      permissions: [],
    });
  });

  it('Add user sends role_id, centre_ids and the user’s own permissions, then returns to the list with a notice', async () => {
    const calls = mockApi();
    renderAt('/manage/users');
    await userEvent.click(await screen.findByRole('link', { name: '+ Add user' }));
    expect(await screen.findByRole('heading', { name: 'Add user' })).toBeInTheDocument();
    await fillDetails();
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('type', 'text');
    await userEvent.selectOptions(screen.getByLabelText(/^Role/), 'r-officer');
    await userEvent.click(screen.getByRole('checkbox', { name: /Baramati Centre/ }));
    /* Over the role: one more permission, one less. */
    const matrix = await screen.findByRole('combobox', { name: 'Students: Edit students' });
    const row = matrix.closest('tr')!;
    expect(row).toHaveTextContent('No');
    await userEvent.selectOptions(matrix, 'GRANT');
    expect(row).toHaveTextContent('Allowed');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Follow-ups: View follow-ups' }), 'DENY');
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));

    expect(await screen.findByText('User Ravi Shinde added.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      name: 'Ravi Shinde',
      username: 'ravi.s',
      email: 'ravi@example.com',
      mobile: '9876543210',
      password: 'secret123',
      role_id: 'r-officer',
      all_centres: false,
      centre_ids: ['c1'],
      permissions: [
        { permission: 'students.edit', allowed: true },
        { permission: 'followups.view', allowed: false },
      ],
    });
    expect(await screen.findByRole('row', { name: /Ravi Shinde/ })).toHaveTextContent('Centre Officer');
  });

  it('a Super Admin role needs no centres and has no permission matrix', async () => {
    const calls = mockApi();
    renderAt('/manage/users/new');
    await fillDetails();
    await userEvent.selectOptions(screen.getByLabelText(/^Role/), 'r-super');
    expect(screen.getByText('The Super Admin has every centre.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Students: View students' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
    await screen.findByText('User Ravi Shinde added.');
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({ role_id: 'r-super', centre_ids: [], permissions: [] });
  });

  it('checks the form before sending: name, username, email, mobile, password, role and centres', async () => {
    const calls = mockApi();
    renderAt('/manage/users/new');
    await userEvent.type(await screen.findByLabelText(/^Full name/), 'R');
    await userEvent.type(screen.getByLabelText(/^Username/), 'r!');
    await userEvent.type(screen.getByLabelText(/^Email/), 'ravi@');
    await userEvent.type(screen.getByLabelText(/^Mobile number/), '12345');
    await userEvent.type(screen.getByLabelText(/^Password/), 'abcdefgh');
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
    expect(screen.getByText('Name must be 2–150 characters')).toBeInTheDocument();
    expect(screen.getByText('Username must be 3–60 characters: letters, digits, dot, dash or underscore')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Mobile number must be a 10-digit Indian number starting 6–9')).toBeInTheDocument();
    expect(screen.getByText('Password must contain a digit')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Role/)).toHaveAccessibleDescription('Choose a role');
    expect(screen.getByText('Select at least one centre, or all centres')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('shows a duplicate email (409) as a notice and server field errors (422) at their fields', async () => {
    let answer = json(409, { message: 'A user with this email already exists' });
    mockApi({ createUser: () => answer });
    renderAt('/manage/users/new');
    await fillDetails();
    await userEvent.selectOptions(screen.getByLabelText(/^Role/), 'r-officer');
    await userEvent.click(screen.getByRole('checkbox', { name: /^All centres/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
    expect(await screen.findByText('A user with this email already exists')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Add user' })).toBeInTheDocument();

    answer = json(422, {
      message: 'Validation failed',
      error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.email', message: 'Email domain is not allowed' }] },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
    expect(await screen.findByText('Email domain is not allowed')).toBeInTheDocument();
    expect(screen.getByText('Please correct the highlighted fields.')).toBeInTheDocument();
  });
});

describe('View-only accounts', () => {
  it('Center Master: no Users or Roles link, no Add center, Edit or status buttons, but View; the View only note', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage/centres');
    const row = await screen.findByRole('row', { name: /Baramati Centre/ });
    expect(within(row).getByRole('link', { name: 'View Baramati Centre' })).toBeInTheDocument();
    expect(await findSignedInRole('Viewer')).toBeInTheDocument();
    expect(screen.getByText(/^View only:/)).toBeInTheDocument();
    expect(within(row).queryByRole('link', { name: 'Edit Baramati Centre' })).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /^Make Baramati Centre (in)?active$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ Add center' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Roles' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Applicants' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Center Master' })).toBeInTheDocument();
  });

  it('a center opens read-only, without Edit or Active / Inactive', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage/centres/c1');
    expect(await screen.findByRole('heading', { name: 'Baramati Centre' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Make Baramati Centre (in)?active$/ })).not.toBeInTheDocument();
  });

  it('is sent to their first page from the add / edit center pages and from Users', async () => {
    mockApi({ role: 'VIEWER' });
    for (const path of ['/manage/centres/new', '/manage/centres/c1/edit', '/manage/users', '/manage/users/new', '/manage/users/m2/edit', '/manage/roles']) {
      const r = renderAt(path);
      expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
      r.unmount();
    }
  });

  it('opens the follow-up history from the list without the form to add one', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage');
    await findSignedInRole('Viewer');
    await userEvent.click(await screen.findByRole('button', { name: `Follow-up: ${applicant.name}` }));
    const dialog = screen.getByRole('dialog', { name: `Follow-up – ${applicant.name}` });
    expect(await within(dialog).findByText('Will upload by Friday')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Save follow-up' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Follow-up status/)).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByText('Close', { selector: 'button' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the server message when a change is refused with 403', async () => {
    mockApi({ centreStatus: () => json(403, { message: VIEW_ONLY }) });
    renderAt('/manage/centres');
    const row = await screen.findByRole('row', { name: /Baramati Centre/ });
    await userEvent.click(await within(row).findByRole('button', { name: 'Make Baramati Centre inactive' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Set Baramati Centre to Inactive?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, set to Inactive' }));
    expect(await within(dialog).findByText(VIEW_ONLY)).toBeInTheDocument();
  });
});
