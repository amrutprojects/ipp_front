import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import indexHtml from '../index.html?raw';
import App from '../src/App';
import { resetAppHeader } from '../src/appHeader';
import { cmsEnabled, isCmsEnabled } from '../src/cmsEnabled';
import { homeOf } from '../src/pages/manage/ManageLayout';
import type { ManageUser, PermissionModule, Role } from '../src/types';
import { openWebsite } from '../src/website';
import { TO_LOGIN_HTML, withoutLandingRedirect } from '../src/websiteOff';
import { adminOf, type TestRole } from './admins';

/*
 * VITE_CMS_ENABLED (src/cmsEnabled.ts): only "false" switches the CMS off, and with it the website. The CMS is then hidden
 * from everyone and the domain opens the staff login; the CMS permissions of roles and users stay as they are stored.
 */
vi.mock('../src/website', () => ({ openWebsite: vi.fn() }));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/* The catalogue as the API sends it: the CMS is the module "cms". */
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
  { key: 'batches', label: 'Batches', centre_wise: true, actions: [{ key: 'batches.view', action: 'View', label: 'View batches' }] },
  {
    key: 'cms',
    label: 'CMS (landing page)',
    centre_wise: false,
    actions: [
      { key: 'cms.view', action: 'View', label: 'View' },
      { key: 'cms.edit', action: 'Edit', label: 'Edit' },
    ],
  },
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
  role({ id: 'r-super', name: 'Super Admin', is_super: true }),
  role({ id: 'r-editor', name: 'Website Editor', permissions: ['cms.view', 'students.view', 'cms.edit'] }),
  role({ id: 'r-officer', name: 'Centre Officer', permissions: ['students.view'] }),
];
/* Own permissions over the role's: one of the CMS granted, the other denied. */
const ASHA: ManageUser = {
  id: 'm2',
  name: 'Asha Patil',
  username: 'asha',
  email: 'asha@example.com',
  mobile: null,
  role: { id: 'r-officer', name: 'Centre Officer', is_super: false },
  all_centres: true,
  centres: [],
  permissions: [
    { permission: 'cms.view', allowed: true },
    { permission: 'cms.edit', allowed: false },
  ],
  is_active: true,
  last_login_at: null,
  created_at: '2026-10-01T09:00:00Z',
};
const HEADER = {
  title: 'Title set earlier',
  byline_en: 'By-line set earlier',
  byline_mr: '',
  logos: { left: { path: '/logos/left', version: '7' }, right: null },
  favicon: { path: '/logos/favicon', version: '3' },
};

function mockApi(as: TestRole = 'ADMIN') {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input), 'http://x').pathname.replace(/^.*\/edp/, '');
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, body });
    if (path === '/app-header') return json(200, { data: HEADER });
    if (path === '/manage/me') return json(200, { data: adminOf(as) });
    if (path === '/manage/auth/login') return json(200, { data: { token: 'new-token', admin: adminOf(as) } });
    if (path === '/manage/permissions') return json(200, { data: MODULES });
    if (path === '/manage/centres') return json(200, { data: [], meta: { page: 1, limit: 25, total: 0, totalPages: 1 } });
    if (path === '/manage/users/m2') return json(200, { data: ASHA });
    if (path === '/manage/roles' && method === 'GET') return json(200, { data: ROLES });
    if (path.startsWith('/manage/roles')) return json(200, { data: role({ id: 'r-saved', ...(body as Partial<Role>) }) });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}
/* The permissions in the one write of this test. */
const sent = <T,>(calls: ReturnType<typeof mockApi>) => {
  const writes = calls.filter((c) => c.method !== 'GET');
  expect(writes).toHaveLength(1);
  return (writes[0]!.body as { permissions: T[] }).permissions;
};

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
const signedIn = () => localStorage.setItem('edp.manage.token', 'manage-token');
const set = (value: string | undefined) => vi.stubEnv('VITE_CMS_ENABLED', value);

beforeEach(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  resetAppHeader();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(openWebsite).mockClear();
  vi.unstubAllEnvs();
  localStorage.clear();
  resetAppHeader();
});

describe('VITE_CMS_ENABLED', () => {
  it('switches the CMS off only with "false", in any case and with spaces', () => {
    for (const v of ['false', 'FALSE', 'False', ' false ']) expect(isCmsEnabled(v)).toBe(false);
    for (const v of [undefined, '', ' ', 'true', 'TRUE', '0', 'no', 'off', 'falsey']) expect(isCmsEnabled(v)).toBe(true);
  });

  it('is read from the build’s setting', () => {
    set(undefined);
    expect(cmsEnabled()).toBe(true);
    set('false');
    expect(cmsEnabled()).toBe(false);
  });
});

describe.each([
  ['not set', undefined],
  ['empty', ''],
  ['true', 'true'],
])('The CMS is on (%s): as before', (_name, value) => {
  beforeEach(() => set(value));

  it('is in the menu, opens, and is the first page of a user with nothing else', async () => {
    signedIn();
    mockApi(['cms.view']);
    renderAt('/manage/home');
    await waitFor(() => expect(where()).toBe('/manage/cms'));
    expect(navLinks()).toEqual(['CMS']);
    expect(homeOf(adminOf(['cms.edit']))).toBe('/manage/cms');
  });

  it('"/" and an unknown address open the website', async () => {
    mockApi();
    renderAt('/no-such-page');
    await waitFor(() => expect(openWebsite).toHaveBeenCalledTimes(1));
    expect(where()).toBe('/no-such-page');
  });

  it('has its row in the permissions, and counts it', async () => {
    signedIn();
    mockApi();
    renderAt('/manage/roles');
    const editor = await screen.findByRole('row', { name: /Website Editor/ });
    await waitFor(() => expect(editor).toHaveTextContent('3 of 5'));
    await userEvent.click(within(editor).getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('checkbox', { name: 'All of CMS (landing page)' })).toBeChecked();
  });
});

describe('The CMS is off (VITE_CMS_ENABLED=false)', () => {
  beforeEach(() => set('false'));

  it('is not in the Super Admin’s menu; every other section is', async () => {
    signedIn();
    mockApi();
    renderAt('/manage/overview');
    await waitFor(() =>
      expect(navLinks()).toEqual(['Overview', 'Dashboard', 'Applicants', 'Batches', 'Approvals', 'Masters', 'Users', 'Roles', 'External Integration', 'Settings']),
    );
  });

  it.each(['/manage/cms', '/manage/cms/apply'])('%s sends the Super Admin to their first page', async (path) => {
    signedIn();
    const calls = mockApi();
    renderAt(path);
    await waitFor(() => expect(where()).toBe('/manage/overview'));
    expect(calls.some((c) => c.path.startsWith('/manage/cms'))).toBe(false);
  });

  it('/manage/cms sends a signed-out user to the login', async () => {
    mockApi();
    renderAt('/manage/cms');
    await waitFor(() => expect(where()).toBe('/manage/login'));
    expect(screen.getByLabelText(/^Password/)).toBeInTheDocument();
  });

  it.each(['/manage/home', '/manage/cms', '/'])('a user whose only permission is the CMS gets "No access" from %s', async (path) => {
    signedIn();
    mockApi(['cms.view', 'cms.edit']);
    renderAt(path);
    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument();
    expect(where()).toBe('/manage/no-access');
    expect(screen.getByRole('navigation', { name: 'Tracking panel sections' })).toBeEmptyDOMElement();
  });

  it('the first page is another section the user may open, never the CMS', () => {
    expect(homeOf(adminOf(['cms.view', 'settings.view']))).toBe('/manage/settings');
    expect(homeOf(adminOf(['cms.view']))).toBe('/manage/no-access');
  });

  it.each(['/', '/login', '/register', '/reset-password?token=abc', '/application', '/no-such-page'])('%s opens the staff login, not the website', async (path) => {
    mockApi();
    renderAt(path);
    await waitFor(() => expect(where()).toBe('/manage/login'));
    expect(screen.getByLabelText(/^Password/)).toBeInTheDocument();
    expect(openWebsite).not.toHaveBeenCalled();
  });

  it('"/" takes a signed-in user to their own first page', async () => {
    signedIn();
    mockApi(['batches.view']);
    renderAt('/');
    await waitFor(() => expect(where()).toBe('/manage/batches'));
  });

  it('a document link still opens its own page', async () => {
    const calls = mockApi();
    renderAt('/document/abc');
    /* The file is asked for by its link; this one is not there any more, and the page says so. */
    expect(await screen.findByRole('alert')).toHaveTextContent('not mocked');
    expect(calls.some((c) => c.path === '/files/abc')).toBe(true);
    expect(where()).toBe('/document/abc');
  });

  it('the header keeps the title, logo and favicon set in the CMS', async () => {
    signedIn();
    mockApi([]);
    renderAt('/manage/no-access');
    expect(await screen.findByText('Title set earlier')).toBeInTheDocument();
    expect(document.querySelector('.topbar img[src*="/logos/left?v=7"]')).not.toBeNull();
    expect(document.querySelector<HTMLLinkElement>('link[data-cms-favicon]')?.href).toContain('/logos/favicon?v=3');
  });
});

describe('The CMS permissions while the CMS is off', () => {
  beforeEach(() => {
    set('false');
    signedIn();
  });
  const openRole = async (name: string) => {
    renderAt('/manage/roles');
    const row = await screen.findByRole('row', { name: new RegExp(name) });
    const edit = within(row).getByRole('button', { name: 'Edit' });
    await waitFor(() => expect(edit).toBeEnabled());
    await userEvent.click(edit);
    return { row, dialog: screen.getByRole('dialog', { name: `Edit role ${name}` }) };
  };
  const tickAllRows = async (dialog: HTMLElement) => {
    for (const box of within(dialog).getAllByRole('checkbox', { name: /^All of/ })) await userEvent.click(box);
  };

  it('are not shown or counted on Roles', async () => {
    mockApi();
    const { row, dialog } = await openRole('Website Editor');
    /* Of cms.view, cms.edit and students.view one is shown; of the five of the catalogue three are. */
    expect(row).toHaveTextContent('1 of 3');
    expect(within(dialog).queryByText(/CMS/)).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('checkbox', { name: /^All of/ })).toHaveLength(2);
  });

  it('stay with a role that is opened and saved', async () => {
    const calls = mockApi();
    const { dialog } = await openRole('Website Editor');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText('Role Website Editor saved.');
    expect(sent<string>(calls)).toEqual(['cms.view', 'students.view', 'cms.edit']);
  });

  it('stay with a role whose shown permissions are all ticked or all cleared', async () => {
    const calls = mockApi();
    const { dialog } = await openRole('Website Editor');
    await tickAllRows(dialog);
    await tickAllRows(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText('Role Website Editor saved.');
    expect(sent<string>(calls)).toEqual(['cms.view', 'cms.edit']);
  });

  it('are not added to a role by ticking "All" of every module', async () => {
    const calls = mockApi();
    const { dialog } = await openRole('Centre Officer');
    await tickAllRows(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByText('Role Centre Officer saved.');
    expect([...sent<string>(calls)].sort()).toEqual(['batches.view', 'students.edit', 'students.view']);
  });

  it('are not shown on the user form, and stay with a user that is saved', async () => {
    const calls = mockApi();
    renderAt('/manage/users/m2/edit');
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Batches: View batches' }), 'GRANT');
    expect(screen.queryByText(/CMS/)).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /CMS/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(where()).toBe('/manage/users'));
    expect(sent<object>(calls)).toEqual([
      { permission: 'cms.view', allowed: true },
      { permission: 'cms.edit', allowed: false },
      { permission: 'batches.view', allowed: true },
    ]);
  });
});

describe('The files built while the CMS is off', () => {
  it('index.html no longer sends "/" to the website; the rest is unchanged', () => {
    const built = withoutLandingRedirect(indexHtml);
    expect(built).not.toContain('landing');
    expect(built).not.toContain('location.');
    expect(built).toContain('<div id="root"></div>');
    expect(built).toContain('<script type="module" src="/src/main.tsx"></script>');
    expect(built).toContain('<!-- No Referer');
    expect(built).toContain('<title>3 MONTH INTERNSHIP PLACEMENT PROGRAM</title>');
    /* Nothing else is gone: what is left is index.html without one block. */
    const at = [...built].findIndex((c, i) => c !== indexHtml[i]);
    expect(indexHtml.startsWith(built.slice(0, at))).toBe(true);
    expect(indexHtml.endsWith(built.slice(at))).toBe(true);
  });

  it('a build fails when the redirect is not where it was, instead of keeping the website', () => {
    expect(() => withoutLandingRedirect('<html></html>')).toThrow('VITE_CMS_ENABLED=false');
  });

  it('landing.html opens the staff login, with and without a script, and has nothing of the website', () => {
    const page = new DOMParser().parseFromString(TO_LOGIN_HTML, 'text/html');
    const replace = vi.fn();
    new Function('location', page.querySelector('script')!.textContent!)({ replace });
    expect(replace.mock.calls).toEqual([['/manage/login']]);
    expect(page.querySelector('meta[http-equiv="refresh"]')?.getAttribute('content')).toBe('0; url=/manage/login');
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/manage/login');
    expect(TO_LOGIN_HTML).not.toMatch(/cms|course|apply/i);
  });
});
