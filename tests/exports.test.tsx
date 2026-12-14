import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '../src/api';
import BatchesPage from '../src/pages/manage/BatchesPage';
import BatchRemovalsPage from '../src/pages/manage/BatchRemovalsPage';
import { useExports } from '../src/pages/manage/ExportButtons';
import ManagePage from '../src/pages/manage/ManagePage';
import OverviewPage from '../src/pages/manage/OverviewPage';
import TrashSection from '../src/pages/manage/TrashSection';
import { SessionProvider } from '../src/session';
import type { ListFilterOptions, Overview, Summary } from '../src/types';
import { access, type TestRole } from './admins';

/*
 * The Excel and PDF exports of the panel's pages: the server builds every file (with the page's filters, search and order,
 * never its page); the page downloads it under the server's name, or a dated name of its own when the server gives none.
 */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
/* A file as the server sends it: under `name` (Content-Disposition), or without a name (the page names it). */
const file = (name?: string) =>
  new Response(new Blob(['%PDF-1.7']), { status: 200, headers: name ? { 'Content-Disposition': `attachment; filename="${name}"` } : {} });
/* Today here, as the fallback names have it. */
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DISTRICT = 'd1111111-1111-4111-8111-111111111111';
const CENTRE = 'e1111111-1111-4111-8111-111111111111';
const OPTIONS: ListFilterOptions = {
  districts: [{ id: DISTRICT, name: 'Pune' }],
  categories: [],
  technologies: [],
  genders: [],
  centres: [{ id: CENTRE, name: 'Pune Centre' }],
  stages: [{ code: 'BATCH', label: 'Approved: waiting for a batch' }],
  follow_ups: [],
};
const SUMMARY: Summary = {
  total: 60,
  counts: { VERIFIED: 11, CENTRE_ADDED: 0, BASIC_DONE: 7, MAIN_DONE: 8, SUBMITTED: 34 },
  stages: [],
  follow_ups: { NONE: 60 },
  approvals: { AWAITING: 12, BATCH: 9, APPROVED: 7 },
};
const OVERVIEW: Overview = {
  centres: { total: 2, active: 2, inactive: 0 },
  users: { total: 3, active: 3, inactive: 0 },
  roles: { total: 2, active: 2 },
  users_by_role: [{ id: 'r1', name: 'Centre Auditor', count: 2 }],
  students_by_centre: [{ id: CENTRE, name: 'Pune Centre', code: 'PUN', count: 60 }],
  recent_activity: [],
};
const pageOf = (query: URLSearchParams, total = 60) => ({
  data: [],
  meta: { page: Number(query.get('page') ?? 1), limit: 25, total, totalPages: Math.max(1, Math.ceil(total / 25)) },
});

interface Export {
  path: string;
  query: Record<string, string>;
  auth: string | null;
}

/* The panel's answers; `answer` answers an export (a file without a name when not given). Every request is recorded. */
const requests: { path: string; query: Record<string, string> }[] = [];
function mockApi({ role = 'ADMIN', answer }: { role?: TestRole; answer?: (path: string) => Response | Promise<Response> } = {}) {
  const exports: Export[] = [];
  requests.length = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://x');
    const path = url.pathname.replace(/^.*\/edp/, '');
    requests.push({ path, query: Object.fromEntries(url.searchParams) });
    if (/\/export\.(xlsx|pdf)$/.test(path)) {
      exports.push({ path, query: Object.fromEntries(url.searchParams), auth: new Headers(init?.headers).get('Authorization') });
      return answer ? answer(path) : file();
    }
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Program User', email: 'u@example.com', ...access(role) } });
    if (path === '/manage/summary') return json(200, { data: SUMMARY });
    if (path === '/manage/filters') return json(200, { data: OPTIONS });
    if (path === '/manage/settings/batch-sizes') return json(200, { data: { centres: [] } });
    if (path === '/manage/settings/batch-removals') return json(200, { data: { visible: true } });
    if (path === '/manage/applicants') return json(200, pageOf(url.searchParams));
    if (path === '/manage/applicants/trash') return json(200, pageOf(url.searchParams, 4));
    if (path === '/manage/batches') return json(200, pageOf(url.searchParams, 3));
    if (path === '/manage/batch-removals') return json(200, pageOf(url.searchParams, 2));
    if (path === '/manage/overview') return json(200, { data: OVERVIEW });
    return json(404, { message: 'not mocked' });
  });
  return exports;
}

/* Whether the list was asked for with this search (it is applied once typing stops). */
const searched = (path: string, search: string) => requests.some((r) => r.path === path && r.query.search === search);

/* The files saved by the browser, by name. */
function saving() {
  URL.createObjectURL = vi.fn(() => 'blob:file');
  URL.revokeObjectURL = vi.fn();
  const saved: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download);
  });
  return saved;
}

const renderAt = (path: string, element: ReactElement, route = path.split('?')[0]!) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <Routes>
          <Route path={route} element={element} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  );
const buttonNames = (container: HTMLElement) =>
  within(container)
    .queryAllByRole('button')
    .map((b) => b.textContent)
    .filter((t) => /^Export/.test(t ?? ''));

beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

/* The shared buttons, on a page of their own: what each does is given to them. */
function Harness({ runs, check }: { runs: Partial<Record<'excel' | 'pdfList' | 'pdfDetails', () => Promise<void>>>; check?: () => string }) {
  const exports = useExports({ what: 'the students', check, ...runs });
  return (
    <>
      <div role="toolbar" aria-label="Exports">
        {exports.buttons}
      </div>
      {exports.problem}
    </>
  );
}

describe('The export buttons (shared by every page)', () => {
  it('shows only the buttons the page gives, in the order Excel, PDF (list), PDF (details)', () => {
    const run = () => Promise.resolve();
    const { unmount } = render(<Harness runs={{ pdfDetails: run, excel: run, pdfList: run }} />);
    expect(buttonNames(screen.getByRole('toolbar'))).toEqual(['Export to Excel', 'Export PDF (list)', 'Export PDF (details)']);
    unmount();
    render(<Harness runs={{ pdfList: run, excel: run }} />);
    expect(buttonNames(screen.getByRole('toolbar'))).toEqual(['Export to Excel', 'Export PDF (list)']);
  });

  it('while a PDF is made, says so on its button, disables all three, and runs one export for several clicks', async () => {
    let finish: () => void = () => undefined;
    const pdfList = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const excel = vi.fn(() => Promise.resolve());
    render(<Harness runs={{ excel, pdfList, pdfDetails: excel }} />);
    const button = screen.getByRole('button', { name: 'Export PDF (list)' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Preparing PDF…' })).toBe(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    for (const name of ['Export to Excel', 'Export PDF (details)']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-busy', 'false');
    }
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    expect(pdfList).toHaveBeenCalledTimes(1);
    expect(excel).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(button).toHaveTextContent('Export PDF (list)'));
    expect(button).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeEnabled();
  });

  it('says "Preparing Excel…" while the workbook is made', async () => {
    let finish: () => void = () => undefined;
    render(<Harness runs={{ excel: () => new Promise<void>((resolve) => (finish = resolve)), pdfList: () => Promise.resolve() }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    expect(screen.getByRole('button', { name: 'Preparing Excel…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Export PDF (list)' })).toBeDisabled();
    finish();
    expect(await screen.findByRole('button', { name: 'Export to Excel' })).toBeEnabled();
  });

  it('gives the server’s reason (below 500), else a general message naming the format; the next try clears it', async () => {
    let fail: unknown = new ApiError('Too many rows for one PDF. Narrow the filters and try again.', 409, 'EXPORT_TOO_LARGE');
    const run = () => Promise.reject(fail);
    render(<Harness runs={{ excel: run, pdfList: run, pdfDetails: run }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Export PDF (details)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many rows for one PDF. Narrow the filters and try again.');
    fail = new ApiError('relation "x" does not exist', 500);
    await userEvent.click(screen.getByRole('button', { name: 'Export PDF (list)' }));
    expect(await screen.findByText('Could not export the students to PDF. Please try again.')).toBeInTheDocument();
    expect(screen.queryByText(/relation/)).not.toBeInTheDocument();
    fail = new Error('boom');
    await userEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    expect(await screen.findByText('Could not export the students to Excel. Please try again.')).toBeInTheDocument();
    for (const name of ['Export to Excel', 'Export PDF (list)', 'Export PDF (details)']) expect(screen.getByRole('button', { name })).toBeEnabled();
  });

  it('tells what the page finds wrong (check) instead of exporting', async () => {
    const excel = vi.fn(() => Promise.resolve());
    render(<Harness runs={{ excel }} check={() => 'End date must be on or after the start date'} />);
    await userEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    expect(screen.getByRole('alert')).toHaveTextContent('End date must be on or after the start date');
    expect(excel).not.toHaveBeenCalled();
  });
});

describe('Student tracking: Excel, PDF (list) and PDF (details)', () => {
  const renderList = (at = '/manage') => renderAt(at, <ManagePage />, '/manage');
  /* The toolbar, once the list is loaded. */
  async function toolbar() {
    expect(await screen.findByText('60 students')).toBeInTheDocument();
    return screen.getByRole('searchbox', { name: 'Search' }).parentElement!;
  }

  it('sit side by side in the toolbar, and download the list as filtered (no page) with the layout asked for', async () => {
    const exports = mockApi();
    const saved = saving();
    renderList(`/manage?district_id=${DISTRICT}&application_stage=BATCH&educational_status=Final%20Year&sort=NAME_ASC`);
    const bar = await toolbar();
    expect(buttonNames(bar)).toEqual(['Export to Excel', 'Export PDF (list)', 'Export PDF (details)']);
    const list = { district_id: DISTRICT, application_stage: 'BATCH', educational_status: 'Final Year', sortBy: 'name', sortOrder: 'ASC' };

    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toEqual([`IPP_All_Applicants_${today()}.pdf`]));
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (details)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]).toBe(`IPP_All_Applicants_Details_${today()}.pdf`);
    await userEvent.click(within(bar).getByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toHaveLength(3));
    expect(saved[2]).toBe(`IPP_All_Applicants_${today()}.xlsx`);

    expect(exports.map((e) => [e.path, e.query])).toEqual([
      ['/manage/applicants/export.pdf', { ...list, layout: 'list' }],
      ['/manage/applicants/export.pdf', { ...list, layout: 'details' }],
      ['/manage/applicants/export.xlsx', list],
    ]);
    expect(exports.every((e) => e.auth === 'Bearer manage-token')).toBe(true);
  });

  it('saves the PDF under the name the server gives', async () => {
    mockApi({ answer: () => file('IPP_All_Applicants_2026-12-14.pdf') });
    const saved = saving();
    renderList();
    const bar = await toolbar();
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toEqual(['IPP_All_Applicants_2026-12-14.pdf']));
  });

  it('says why a PDF failed', async () => {
    mockApi({ answer: () => json(500, { message: 'internal' }) });
    saving();
    renderList();
    const bar = await toolbar();
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (details)' }));
    expect(await screen.findByText('Could not export the students to PDF. Please try again.')).toBeInTheDocument();
  });

  it('are not shown without "Students: Export"', async () => {
    const exports = mockApi({ role: ['students.view', 'approval.approve', 'batches.export'] });
    renderList();
    const bar = await toolbar();
    expect(buttonNames(bar)).toEqual([]);
    expect(exports).toHaveLength(0);
  });
});

describe('Trash: Excel, PDF (list) and PDF (details)', () => {
  it('download the trash as searched', async () => {
    const exports = mockApi();
    const saved = saving();
    renderAt('/manage', <ManagePage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Trash' }));
    const trash = await screen.findByRole('region', { name: 'Trash' });
    await within(trash).findByText('4 records');
    await userEvent.type(within(trash).getByRole('searchbox', { name: 'Search trash' }), 'Asha');
    const bar = within(trash).getByRole('searchbox', { name: 'Search trash' }).parentElement!;
    expect(buttonNames(bar)).toEqual(['Export to Excel', 'Export PDF (list)', 'Export PDF (details)']);
    /* Once the search is applied (after typing stops). */
    await waitFor(() => expect(searched('/manage/applicants/trash', 'Asha')).toBe(true), { timeout: 2000 });
    await userEvent.click(within(bar).getByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (details)' }));
    await waitFor(() => expect(saved).toHaveLength(3));
    expect(saved).toEqual([`IPP_Trash_${today()}.xlsx`, `IPP_Trash_${today()}.pdf`, `IPP_Trash_Details_${today()}.pdf`]);
    expect(exports.map((e) => [e.path, e.query])).toEqual([
      ['/manage/applicants/trash/export.xlsx', { search: 'Asha' }],
      ['/manage/applicants/trash/export.pdf', { search: 'Asha', layout: 'list' }],
      ['/manage/applicants/trash/export.pdf', { search: 'Asha', layout: 'details' }],
    ]);
  });
});

describe('Trash without "Students: Delete"', () => {
  it('offers no export (the Trash is not shown to such a login anyway)', async () => {
    const exports = mockApi({ role: 'VIEWER' });
    renderAt('/manage', <TrashSection canEdit={false} onRestored={() => undefined} />);
    const trash = await screen.findByRole('region', { name: 'Trash' });
    expect(await within(trash).findByText('4 records')).toBeInTheDocument();
    expect(buttonNames(trash)).toEqual([]);
    expect(exports).toHaveLength(0);
  });
});

describe('Batches list: Excel and PDF (list)', () => {
  it('download every batch of the list with its filters, search and order (no page)', async () => {
    const exports = mockApi({ role: ['batches.view'] });
    const saved = saving();
    renderAt(`/manage/batches?search=Pune&status=ONGOING&district_id=${DISTRICT}&sort=NAME_DESC`, <BatchesPage />);
    expect(await screen.findByText('3 batches')).toBeInTheDocument();
    const bar = screen.getByRole('searchbox', { name: 'Search batches' }).parentElement!;
    expect(buttonNames(bar)).toEqual(['Export to Excel', 'Export PDF (list)']);
    await userEvent.click(within(bar).getByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved).toEqual([`IPP_Batches_${today()}.xlsx`, `IPP_Batches_${today()}.pdf`]);
    const list = { search: 'Pune', status: 'ONGOING', district_id: DISTRICT, sortBy: 'name', sortOrder: 'DESC' };
    expect(exports.map((e) => [e.path, e.query])).toEqual([
      ['/manage/batches/export.xlsx', list],
      ['/manage/batches/export.pdf', { ...list, layout: 'list' }],
    ]);
  });

  it('tell a wrong date range instead of asking the server', async () => {
    const exports = mockApi({ role: ['batches.view'] });
    saving();
    renderAt('/manage/batches?created_from=2026-12-10&created_to=2026-12-01', <BatchesPage />);
    const bar = (await screen.findByRole('searchbox', { name: 'Search batches' })).parentElement!;
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (list)' }));
    expect(await screen.findAllByText('End date must be on or after the start date')).not.toHaveLength(0);
    expect(exports).toHaveLength(0);
  });
});

describe('Batch removals: Excel and PDF (list)', () => {
  it('download the records as searched', async () => {
    const exports = mockApi({ role: ['batches.view', 'batches.remove'] });
    const saved = saving();
    renderAt('/manage/batches/removals', <BatchRemovalsPage />);
    expect(await screen.findByText('2 records')).toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Search the records' });
    await userEvent.type(search, 'Photo');
    await waitFor(() => expect(searched('/manage/batch-removals', 'Photo')).toBe(true), { timeout: 2000 });
    const bar = search.parentElement!;
    expect(buttonNames(bar)).toEqual(['Export to Excel', 'Export PDF (list)']);
    await userEvent.click(within(bar).getByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved).toEqual([`IPP_Batch_Removals_${today()}.xlsx`, `IPP_Batch_Removals_${today()}.pdf`]);
    expect(exports.map((e) => [e.path, e.query])).toEqual([
      ['/manage/batch-removals/export.xlsx', { search: 'Photo' }],
      ['/manage/batch-removals/export.pdf', { search: 'Photo', layout: 'list' }],
    ]);
  });
});

describe('Overview: Excel and PDF (list)', () => {
  it('sit beside Refresh and download the overview', async () => {
    const exports = mockApi();
    const saved = saving();
    renderAt('/manage/overview', <OverviewPage />);
    expect(await screen.findByRole('heading', { name: 'Students by centre' })).toBeInTheDocument();
    const bar = screen.getByRole('heading', { name: 'Overview' }).parentElement!;
    expect(within(bar).getAllByRole('button').map((b) => b.textContent)).toEqual(['Export to Excel', 'Export PDF (list)', 'Refresh']);
    await userEvent.click(within(bar).getByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    await userEvent.click(within(bar).getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved).toEqual([`IPP_Overview_${today()}.xlsx`, `IPP_Overview_${today()}.pdf`]);
    expect(exports.map((e) => [e.path, e.query])).toEqual([
      ['/manage/overview/export.xlsx', {}],
      ['/manage/overview/export.pdf', { layout: 'list' }],
    ]);
  });
});
