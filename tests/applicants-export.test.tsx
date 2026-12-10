import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ManagePage from '../src/pages/manage/ManagePage';
import { SessionProvider } from '../src/session';
import type { ListFilterOptions, Summary } from '../src/types';
import { access, type TestRole } from './admins';

/* Export to Excel on the tracking panel: every student of the list, over all its pages, with its search, filters and order. */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FILE = 'IPP_All_Applicants_2026-12-07.xlsx';
const xlsx = () =>
  new Response(new Blob(['PK'], { type: XLSX }), {
    status: 200,
    headers: { 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="${FILE}"; filename*=UTF-8''${FILE}` },
  });

const DISTRICT = 'd1111111-1111-4111-8111-111111111111';
const OPTIONS: ListFilterOptions = {
  districts: [{ id: DISTRICT, name: 'Pune' }],
  categories: [],
  technologies: [],
  centres: [],
  stages: [
    { code: 'VERIFIED', label: 'Signed up online – form not started' },
    { code: 'AUDITOR', label: 'Submitted: with the Auditor' },
  ],
  follow_ups: [{ code: 'CALLED', label: 'First call done' }],
};
const SUMMARY: Summary = {
  total: 60,
  counts: { VERIFIED: 11, CENTRE_ADDED: 0, BASIC_DONE: 7, MAIN_DONE: 8, SUBMITTED: 34 },
  stages: [],
  follow_ups: { NONE: 57, CALLED: 3 },
  approvals: { AWAITING: 12, RETURNED: 3, BATCH: 9, DIVISION: 4, COEP: 5, HEAD_OFFICE: 0, ADMIN: 6, APPROVED: 7 },
};

interface Call {
  url: string;
  query: URLSearchParams;
  auth: string | null;
}

/* The panel's answers; `exportXlsx` answers the export. Every list and export request is recorded. */
function mockApi({ role = 'ADMIN', exportXlsx = xlsx }: { role?: TestRole; exportXlsx?: () => Response | Promise<Response> } = {}) {
  const lists: URLSearchParams[] = [];
  const exports: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const query = new URL(url, 'http://x').searchParams;
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access(role) } });
    if (url.endsWith('/manage/summary')) return json(200, { data: SUMMARY });
    if (url.endsWith('/manage/filters')) return json(200, { data: OPTIONS });
    if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 2 }] } });
    if (url.includes('/manage/applicants/export.xlsx')) {
      exports.push({ url, query, auth: new Headers(init?.headers).get('Authorization') });
      return exportXlsx();
    }
    if (url.includes('/manage/applicants?')) {
      lists.push(query);
      return json(200, { data: [], meta: { page: Number(query.get('page')), limit: 25, total: 60, totalPages: 3 } });
    }
    return json(404, { message: 'not mocked' });
  });
  return { lists, exports };
}

/* The files saved by the browser, by name. */
function saving() {
  URL.createObjectURL = vi.fn(() => 'blob:xlsx');
  URL.revokeObjectURL = vi.fn();
  const saved: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download);
  });
  return saved;
}

beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <SessionProvider>
        <ManagePage />
      </SessionProvider>
    </MemoryRouter>,
  );
async function filterBar() {
  const bar = await screen.findByRole('group', { name: 'Filters' });
  await within(bar).findByRole('option', { name: 'Pune' });
  return within(bar);
}
const withoutPage = (q: URLSearchParams) => Object.fromEntries([...q].filter(([k]) => k !== 'page' && k !== 'limit'));

describe('Export to Excel of the student list', () => {
  it('sits beside the search, the follow-up filter and the count, and downloads the list as it is filtered, searched and sorted', async () => {
    const { lists, exports } = mockApi();
    const saved = saving();
    renderPage();
    const bar = await filterBar();
    const button = await screen.findByRole('button', { name: 'Export to Excel' });
    const toolbar = button.parentElement!;
    expect(within(toolbar).getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
    expect(within(toolbar).getByRole('combobox', { name: 'Filter by follow-up' })).toBeInTheDocument();
    expect(await within(toolbar).findByText('60 students')).toBeInTheDocument();

    await userEvent.selectOptions(bar.getByLabelText('District'), 'Pune');
    await userEvent.selectOptions(bar.getByLabelText('Stage of application'), 'AUDITOR');
    fireEvent.change(bar.getByLabelText('Start date (account created)'), { target: { value: '2026-12-01' } });
    await userEvent.selectOptions(bar.getByLabelText('Sort'), 'Alphabetically (Z-A)');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by follow-up' }), 'CALLED');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'आशा');
    const expected = {
      district_id: DISTRICT,
      application_stage: 'AUDITOR',
      created_from: '2026-12-01',
      follow_up: 'CALLED',
      search: 'आशा',
      sortBy: 'name',
      sortOrder: 'DESC',
    };
    await waitFor(() => expect(withoutPage(lists[lists.length - 1]!)).toEqual(expected), { timeout: 2000 });
    /* On page 2 of the list: the export is still of every page. */
    await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(lists[lists.length - 1]!.get('page')).toBe('2'));

    await userEvent.click(button);
    await waitFor(() => expect(saved).toEqual([FILE]));
    expect(exports).toHaveLength(1);
    expect(Object.fromEntries(exports[0]!.query)).toEqual(expected);
    expect(exports[0]!.query.has('page')).toBe(false);
    expect(exports[0]!.query.has('limit')).toBe(false);
    expect(exports[0]!.auth).toBe('Bearer manage-token');
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent('Export to Excel');
  });

  it('without filters, asks for everything (no query at all)', async () => {
    const { exports } = mockApi();
    const saved = saving();
    renderPage();
    await filterBar();
    await userEvent.click(await screen.findByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toEqual([FILE]));
    expect(exports[0]!.url).toMatch(/\/edp\/manage\/applicants\/export\.xlsx$/);
  });

  it('says it is preparing the file, and a second click sends no second request', async () => {
    let finish: (r: Response) => void = () => undefined;
    const { exports } = mockApi({ exportXlsx: () => new Promise<Response>((resolve) => (finish = resolve)) });
    const saved = saving();
    renderPage();
    await filterBar();
    const button = await screen.findByRole('button', { name: 'Export to Excel' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: 'Preparing Excel…' })).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(exports).toHaveLength(1);
    finish(xlsx());
    await waitFor(() => expect(button).toHaveTextContent('Export to Excel'));
    expect(button).toBeEnabled();
    expect(saved).toEqual([FILE]);
    expect(exports).toHaveLength(1);
  });

  it('says why when the server refuses, a general message when it fails, and saves nothing', async () => {
    let answer = () => json(409, { success: false, message: 'Too many rows for one Excel sheet. Narrow the filters and try again.', error: { code: 'EXPORT_TOO_LARGE' } });
    mockApi({ exportXlsx: () => answer() });
    const saved = saving();
    renderPage();
    await filterBar();
    const button = await screen.findByRole('button', { name: 'Export to Excel' });
    await userEvent.click(button);
    expect(await screen.findByText('Too many rows for one Excel sheet. Narrow the filters and try again.')).toBeInTheDocument();
    expect(button).toBeEnabled();
    answer = () => json(500, { success: false, message: 'relation "x" does not exist' });
    await userEvent.click(button);
    expect(await screen.findByText('Could not export the students to Excel. Please try again.')).toBeInTheDocument();
    expect(screen.queryByText(/relation/)).not.toBeInTheDocument();
    expect(saved).toEqual([]);
    /* The list is as it was. */
    expect(screen.getByText('60 students')).toBeInTheDocument();
  });

  it('says so when the server cannot be reached', async () => {
    mockApi({ exportXlsx: () => Promise.reject(new TypeError('Failed to fetch')) });
    saving();
    renderPage();
    await filterBar();
    await userEvent.click(await screen.findByRole('button', { name: 'Export to Excel' }));
    expect(await screen.findByText('Could not reach the server. Check your internet connection and try again.')).toBeInTheDocument();
  });

  it('sends nothing while the end date is before the start date', async () => {
    const { exports } = mockApi();
    saving();
    renderPage();
    const bar = await filterBar();
    fireEvent.change(bar.getByLabelText('Start date (account created)'), { target: { value: '2026-12-09' } });
    fireEvent.change(bar.getByLabelText('End date (account created)'), { target: { value: '2026-12-01' } });
    await userEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    expect(await screen.findAllByText('End date must be on or after the start date')).not.toHaveLength(0);
    expect(exports).toHaveLength(0);
  });

  it('is there for a view-only login too', async () => {
    const { exports } = mockApi({ role: 'VIEWER' });
    const saved = saving();
    renderPage();
    await filterBar();
    await userEvent.click(await screen.findByRole('button', { name: 'Export to Excel' }));
    await waitFor(() => expect(saved).toEqual([FILE]));
    expect(exports).toHaveLength(1);
  });
});
