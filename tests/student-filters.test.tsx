import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ManagePage from '../src/pages/manage/ManagePage';
import { filtersFromAddress, NO_FILTERS } from '../src/pages/manage/StudentFilters';
import { SessionProvider } from '../src/session';
import type { ListFilterOptions, Summary } from '../src/types';
import { access } from './admins';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const DISTRICT = 'd1111111-1111-4111-8111-111111111111';
const CASTE = 'c1111111-1111-4111-8111-111111111111';
const CENTRE = 'e1111111-1111-4111-8111-111111111111';
const TECHNOLOGY = 'f1111111-1111-4111-8111-111111111111';
const FEMALE = 'a1111111-1111-4111-8111-111111111111';

/* GET /manage/filters. */
const OPTIONS: ListFilterOptions = {
  districts: [
    { id: DISTRICT, name: 'Pune' },
    { id: 'd2222222-2222-4222-8222-222222222222', name: 'Satara' },
  ],
  categories: [{ id: CASTE, name: 'Maratha' }],
  technologies: [
    { id: TECHNOLOGY, name: 'Full Stack Python' },
    { id: 'f2222222-2222-4222-8222-222222222222', name: 'Cyber Security' },
  ],
  /* Masters → Dropdown lists → GENDER ("Transgender" is named "Others" there). */
  genders: [
    { id: 'a0000000-0000-4000-8000-000000000000', name: 'Male' },
    { id: FEMALE, name: 'Female' },
    { id: 'a2222222-2222-4222-8222-222222222222', name: 'Others' },
  ],
  centres: [{ id: CENTRE, name: 'Pune Centre' }],
  stages: [
    { code: 'BASIC_DONE', label: 'Step 1 filled' },
    { code: 'MAIN_DONE', label: 'Step 2 filled' },
    { code: 'AUDITOR', label: 'Submitted: with the Auditor' },
    { code: 'RETURNED', label: 'Sent back to the Auditor' },
    { code: 'BATCH', label: 'Approved: waiting for a batch' },
    { code: 'DIVISION', label: 'With Divisional Officer' },
    { code: 'COEP', label: 'With COEP' },
    { code: 'HEAD_OFFICE', label: 'With Head Office' },
    { code: 'ADMIN', label: 'With Admin (final approval)' },
    { code: 'APPROVED', label: 'Final approved' },
  ],
  /* Masters → Dropdown lists → Follow-up status: the four of the program, renamed and added to. */
  follow_ups: [
    { code: 'PENDING', label: 'Pending follow-up' },
    { code: 'CALLED', label: 'First call done' },
    { code: 'FU1', label: 'Not reachable' },
    { code: 'SECOND_CALL', label: 'Second follow-up' },
    { code: 'FORM_FILLED', label: 'Form filled' },
  ],
};

const SUMMARY: Summary = {
  total: 60,
  counts: { VERIFIED: 11, CENTRE_ADDED: 0, BASIC_DONE: 7, MAIN_DONE: 8, SUBMITTED: 34 },
  stages: [
    { code: 'BASIC_DONE', label: 'Step 1 filled', count: 7 },
    { code: 'MAIN_DONE', label: 'Step 2 filled', count: 8 },
    { code: 'SUBMITTED', label: 'Form submitted', count: 34 },
  ],
  follow_ups: { NONE: 55, PENDING: 0, CALLED: 3, FU1: 2, SECOND_CALL: 0, FORM_FILLED: 0 },
  approvals: { AWAITING: 12, RETURNED: 3, BATCH: 9, DIVISION: 4, COEP: 5, HEAD_OFFICE: 0, ADMIN: 6, APPROVED: 7 },
};

/* `filters` answers GET /manage/filters; every list request's query is recorded. */
function mockApi(filters: () => Response = () => json(200, { data: OPTIONS })) {
  const lists: URLSearchParams[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access('ADMIN') } });
    if (url.endsWith('/manage/summary')) return json(200, { data: SUMMARY });
    if (url.endsWith('/manage/filters')) return filters();
    if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 2 }] } });
    if (url.includes('/manage/applicants?')) {
      const query = new URL(url, 'http://x').searchParams;
      lists.push(query);
      return json(200, { data: [], meta: { page: Number(query.get('page')), limit: 25, total: 60, totalPages: 3 } });
    }
    return json(404, { message: 'not mocked' });
  });
  return lists;
}

beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const renderPage = (at = '/manage') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <SessionProvider>
        <ManagePage />
      </SessionProvider>
    </MemoryRouter>,
  );
/* The filter bar, once its choices are loaded. */
async function filterBar() {
  const bar = await screen.findByRole('group', { name: 'Filters' });
  await within(bar).findByRole('option', { name: 'Pune' });
  return within(bar);
}
/* The last list request: its filters (without page and limit). */
const sent = (lists: URLSearchParams[]) => Object.fromEntries([...lists[lists.length - 1]!].filter(([k]) => k !== 'page' && k !== 'limit'));
const texts = (select: HTMLElement) => [...(select as HTMLSelectElement).options].map((o) => o.text);

describe('Tracking panel filters', () => {
  it('offers the filters in order, with the choices and the counts the API gives', async () => {
    mockApi();
    renderPage();
    const bar = await filterBar();
    const controls = screen.getByRole('group', { name: 'Filters' }).querySelectorAll('label, button');
    expect([...controls].map((c) => c.firstChild!.textContent)).toEqual([
      'District',
      'Technology',
      'Gender',
      'Disability Above 40%',
      'Centre',
      'Stage of application',
      'Documents',
      'Final verification',
      'Sort',
      'Clear filters',
    ]);
    expect(texts(bar.getByLabelText('Sort'))).toEqual(['Alphabetically (A-Z)', 'Alphabetically (Z-A)', 'Date (Old First)', 'Date (New First)']);
    expect(bar.getByLabelText('Sort')).toHaveValue('NEWEST');
    /* A name or a mobile number is found with the one search box, not with fields of their own. */
    expect(bar.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(bar.queryByLabelText('Mobile no.')).not.toBeInTheDocument();
    /* No date filters in the panel. */
    expect(bar.queryByLabelText(/date/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveAttribute('placeholder', 'Search name, email, mobile or registration ID');
    expect(texts(bar.getByLabelText('Technology'))).toEqual(['All technologies', 'Full Stack Python', 'Cyber Security']);
    expect(texts(bar.getByLabelText('Gender'))).toEqual(['All genders', 'Male', 'Female', 'Others']);
    expect(texts(bar.getByLabelText('Centre'))).toEqual(['All centres', 'Pune Centre']);
    expect(texts(bar.getByLabelText('District'))).toEqual(['All districts', 'Pune', 'Satara']);
    /* No Category filter in the panel (the form still asks the Category). */
    expect(bar.queryByLabelText('Category')).not.toBeInTheDocument();
    expect(texts(bar.getByLabelText('Documents'))).toEqual(['All', 'Verified', 'Not verified']);
    expect(texts(bar.getByLabelText('Final verification'))).toEqual(['All', 'Verified', 'Not verified']);
    await waitFor(() =>
      expect(texts(bar.getByLabelText('Stage of application'))).toEqual([
        'All stages',
        'Step 1 filled (7)',
        'Step 2 filled (8)',
        'Submitted: with the Auditor (12)',
        'Sent back to the Auditor (3)',
        'Approved: waiting for a batch (9)',
        'With Divisional Officer (4)',
        'With COEP (5)',
        'With Head Office (0)',
        'With Admin (final approval) (6)',
        'Final approved (7)',
      ]),
    );
    /* The follow-up statuses of the master, with how many students have each now. */
    await waitFor(() =>
      expect(texts(screen.getByRole('combobox', { name: 'Filter by follow-up' }))).toEqual([
        'All follow-ups',
        'Not followed up yet (55)',
        'Pending follow-up (0)',
        'First call done (3)',
        'Not reachable (2)',
        'Second follow-up (0)',
        'Form filled (0)',
      ]),
    );
    /* One stage filter only: the former approval dropdown is gone. */
    expect(screen.queryByRole('combobox', { name: 'Filter by approval' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: /stage/i })).toHaveLength(1);
  });

  it('has no Category filter, but a link with ?caste_id= (the Dashboard\'s Category figures) still filters by it; Clear filters drops it', async () => {
    const lists = mockApi();
    renderPage(`/manage?caste_id=${CASTE}`);
    const bar = await filterBar();
    expect(bar.queryByLabelText('Category')).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'All categories' })).not.toBeInTheDocument();
    await waitFor(() => expect(sent(lists)).toEqual({ caste_id: CASTE }));
    await userEvent.click(bar.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(sent(lists)).toEqual({}));
  });

  it('sends each filter as its own parameter', async () => {
    const lists = mockApi();
    renderPage();
    const bar = await filterBar();
    expect(sent(lists)).toEqual({});
    await userEvent.selectOptions(bar.getByLabelText('District'), 'Pune');
    await userEvent.selectOptions(bar.getByLabelText('Technology'), 'Full Stack Python');
    await userEvent.selectOptions(bar.getByLabelText('Gender'), 'Female');
    /* "Disability Above 40%": All, Yes or No, as the form keeps it. */
    expect(texts(bar.getByLabelText('Disability Above 40%'))).toEqual(['All', 'Yes', 'No']);
    await userEvent.selectOptions(bar.getByLabelText('Disability Above 40%'), 'Yes');
    await userEvent.selectOptions(bar.getByLabelText('Centre'), 'Pune Centre');
    await userEvent.selectOptions(bar.getByLabelText('Stage of application'), 'ADMIN');
    await userEvent.selectOptions(bar.getByLabelText('Documents'), 'Verified');
    await userEvent.selectOptions(bar.getByLabelText('Final verification'), 'Not verified');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by follow-up' }), 'NONE');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'IPP-000001');
    await waitFor(
      () =>
        expect(sent(lists)).toEqual({
          district_id: DISTRICT,
          technology_id: TECHNOLOGY,
          gender_id: FEMALE,
          disability: 'Yes',
          centre_id: CENTRE,
          application_stage: 'ADMIN',
          documents: 'VERIFIED',
          final: 'NOT_VERIFIED',
          follow_up: 'NONE',
          search: 'IPP-000001',
        }),
      { timeout: 2000 },
    );
  });

  it('sorts by name (A-Z, Z-A) or by the day the account was created; newest first is the order the list has anyway', async () => {
    const lists = mockApi();
    renderPage();
    const bar = await filterBar();
    const sort = bar.getByLabelText('Sort');
    await userEvent.click(await screen.findByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(lists[lists.length - 1]!.get('page')).toBe('2'));
    await userEvent.selectOptions(sort, 'Alphabetically (A-Z)');
    await waitFor(() => expect(sent(lists)).toEqual({ sortBy: 'name', sortOrder: 'ASC' }));
    expect(lists[lists.length - 1]!.get('page')).toBe('1');
    await userEvent.selectOptions(sort, 'Alphabetically (Z-A)');
    await waitFor(() => expect(sent(lists)).toEqual({ sortBy: 'name', sortOrder: 'DESC' }));
    /* With the filters. */
    await userEvent.selectOptions(bar.getByLabelText('District'), 'Pune');
    await waitFor(() => expect(sent(lists)).toEqual({ district_id: DISTRICT, sortBy: 'name', sortOrder: 'DESC' }));
    await userEvent.selectOptions(sort, 'Date (Old First)');
    await waitFor(() => expect(sent(lists)).toEqual({ district_id: DISTRICT, sortBy: 'createdAt', sortOrder: 'ASC' }));
    await userEvent.selectOptions(sort, 'Date (New First)');
    await waitFor(() => expect(sent(lists)).toEqual({ district_id: DISTRICT }));
  });

  it('applies the search once typing stops: a name or a mobile number is searched for there', async () => {
    const lists = mockApi();
    renderPage();
    await filterBar();
    const before = lists.length;
    const search = screen.getByRole('searchbox', { name: 'Search' });
    await userEvent.type(search, ' Asha ');
    expect(lists).toHaveLength(before);
    await waitFor(() => expect(sent(lists)).toEqual({ search: 'Asha' }));
    expect(lists).toHaveLength(before + 1);

    await userEvent.clear(search);
    await userEvent.type(search, '9000000000');
    await waitFor(() => expect(sent(lists)).toEqual({ search: '9000000000' }));
  });

  it('goes back to page 1 when a filter changes', async () => {
    const lists = mockApi();
    renderPage();
    const bar = await filterBar();
    await userEvent.click(await screen.findByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(lists[lists.length - 1]!.get('page')).toBe('2'));
    await userEvent.selectOptions(bar.getByLabelText('Documents'), 'Not verified');
    await waitFor(() => expect(sent(lists)).toEqual({ documents: 'NOT_VERIFIED' }));
    expect(lists[lists.length - 1]!.get('page')).toBe('1');

    await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(lists[lists.length - 1]!.get('page')).toBe('2'));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'Asha');
    await waitFor(() => expect(sent(lists)).toEqual({ documents: 'NOT_VERIFIED', search: 'Asha' }));
    expect(lists[lists.length - 1]!.get('page')).toBe('1');
  });

  it('the tiles set the same stage filter; Submitted covers every approval stage', async () => {
    const lists = mockApi();
    renderPage();
    const bar = await filterBar();
    const stage = bar.getByLabelText('Stage of application');
    const tile = (name: RegExp) => screen.getByRole('button', { name });

    await userEvent.click(await screen.findByRole('button', { name: /Step 1 filled/ }));
    await waitFor(() => expect(sent(lists)).toEqual({ application_stage: 'BASIC_DONE' }));
    expect(stage).toHaveValue('BASIC_DONE');
    expect(tile(/Step 1 filled/)).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(tile(/Form submitted/));
    await waitFor(() => expect(sent(lists)).toEqual({ stage: 'SUBMITTED' }));
    expect(stage).toHaveValue('SUBMITTED');
    expect((stage as HTMLSelectElement).selectedOptions[0]).toHaveTextContent('Form submitted (34)');

    /* The dropdown takes over from the tile. */
    await userEvent.selectOptions(stage, 'COEP');
    await waitFor(() => expect(sent(lists)).toEqual({ application_stage: 'COEP' }));
    expect(tile(/Form submitted/)).toHaveAttribute('aria-pressed', 'false');
    expect(within(stage).queryByRole('option', { name: /Form submitted/ })).not.toBeInTheDocument();

    await userEvent.click(tile(/All students/));
    await waitFor(() => expect(sent(lists)).toEqual({}));
    expect(stage).toHaveValue('');
  });

  it('"Waiting for a batch" filters the list on that stage, and back to all', async () => {
    const lists = mockApi();
    renderPage();
    const bar = await filterBar();
    const quick = await screen.findByRole('button', { name: 'Waiting for a batch (9)' });
    expect(quick).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(quick);
    await waitFor(() => expect(sent(lists)).toEqual({ application_stage: 'BATCH' }));
    expect(bar.getByLabelText('Stage of application')).toHaveValue('BATCH');
    expect(quick).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(quick);
    await waitFor(() => expect(sent(lists)).toEqual({}));
  });

  it('?application_stage opens the list on that stage; an unknown one is ignored', async () => {
    const lists = mockApi();
    const open = (path: string) =>
      render(
        <MemoryRouter initialEntries={[path]}>
          <SessionProvider>
            <ManagePage />
          </SessionProvider>
        </MemoryRouter>,
      );
    const a = open('/manage?application_stage=RETURNED');
    expect((await filterBar()).getByLabelText('Stage of application')).toHaveValue('RETURNED');
    expect(sent(lists)).toEqual({ application_stage: 'RETURNED' });
    a.unmount();
    open('/manage?application_stage=UNKNOWN');
    expect((await filterBar()).getByLabelText('Stage of application')).toHaveValue('');
    expect(sent(lists)).toEqual({});
  });

  it('Clear filters empties every filter, the search and the follow-up filter, sorts newest first again, and goes to page 1', async () => {
    const lists = mockApi();
    renderPage();
    const bar = await filterBar();
    await userEvent.selectOptions(bar.getByLabelText('District'), 'Satara');
    await userEvent.selectOptions(bar.getByLabelText('Technology'), 'Cyber Security');
    await userEvent.selectOptions(bar.getByLabelText('Gender'), 'Others');
    await userEvent.selectOptions(bar.getByLabelText('Centre'), 'Pune Centre');
    await userEvent.selectOptions(bar.getByLabelText('Final verification'), 'Verified');
    await userEvent.click(screen.getByRole('button', { name: /Step 2 filled/ }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'asha');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by follow-up' }), 'FU1');
    await userEvent.selectOptions(bar.getByLabelText('Sort'), 'Alphabetically (Z-A)');
    await waitFor(() =>
      expect(sent(lists)).toMatchObject({ search: 'asha', follow_up: 'FU1', application_stage: 'MAIN_DONE', sortBy: 'name', sortOrder: 'DESC' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(lists[lists.length - 1]!.get('page')).toBe('2'));

    await userEvent.click(bar.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(sent(lists)).toEqual({}));
    expect(lists[lists.length - 1]!.get('page')).toBe('1');
    for (const label of [
      'District',
      'Technology',
      'Gender',
      'Disability Above 40%',
      'Centre',
      'Stage of application',
      'Documents',
      'Final verification',
    ])

      expect(bar.getByLabelText(label)).toHaveValue('');
    expect(bar.getByLabelText('Sort')).toHaveValue('NEWEST');
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Filter by follow-up' })).toHaveValue('');
  });

  it('says so when the choices cannot be loaded, keeps the list, and Refresh loads them', async () => {
    let answer = json(500, { message: 'Server error' });
    mockApi(() => answer);
    renderPage();
    expect(await screen.findByText(/Could not load the filter choices/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    answer = json(200, { data: OPTIONS });
    await userEvent.click(await screen.findByRole('button', { name: 'Refresh' }));
    await filterBar();
    expect(screen.queryByText(/Could not load the filter choices/)).not.toBeInTheDocument();
  });
});

describe('Educational Status (from the Centre Auditor’s Dashboard)', () => {
  it('is taken from the address: Third Year, Final Year or Completed only', () => {
    const from = (q: string) => filtersFromAddress(new URLSearchParams(q)).educational_status;
    expect(NO_FILTERS.educational_status).toBe('');
    expect(from('educational_status=Final%20Year')).toBe('Final Year');
    expect(from('educational_status=Third+Year')).toBe('Third Year');
    expect(from('educational_status=Completed')).toBe('Completed');
    expect(from('')).toBe('');
    for (const wrong of ['final%20year', 'Second%20Year', 'FINAL_YEAR', '%20Completed']) expect(from(`educational_status=${wrong}`)).toBe('');
    expect(filtersFromAddress(new URLSearchParams('application_stage=BATCH&educational_status=Final%20Year'))).toEqual({
      ...NO_FILTERS,
      stage: 'BATCH',
      educational_status: 'Final Year',
    });
  });

  it('filters the list, shows as a label in the filters (no dropdown of its own), and its × removes it', async () => {
    const lists = mockApi();
    renderPage('/manage?application_stage=BATCH&educational_status=Final%20Year');
    const bar = await filterBar();
    await waitFor(() => expect(sent(lists)).toEqual({ application_stage: 'BATCH', educational_status: 'Final Year' }));
    expect(bar.getByText('Educational Status: Final Year')).toBeVisible();
    expect(screen.queryByRole('combobox', { name: /educational/i })).not.toBeInTheDocument();
    await userEvent.click(bar.getByRole('button', { name: 'Remove the Educational Status filter' }));
    await waitFor(() => expect(sent(lists)).toEqual({ application_stage: 'BATCH' }));
    expect(bar.queryByText(/Educational Status/)).not.toBeInTheDocument();
    expect(bar.queryByRole('button', { name: 'Remove the Educational Status filter' })).not.toBeInTheDocument();
  });

  it('is cleared by Clear filters too', async () => {
    const lists = mockApi();
    renderPage('/manage?educational_status=Completed');
    const bar = await filterBar();
    await waitFor(() => expect(sent(lists)).toEqual({ educational_status: 'Completed' }));
    expect(bar.getByText('Educational Status: Completed')).toBeInTheDocument();
    await userEvent.click(bar.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(sent(lists)).toEqual({}));
    expect(bar.queryByText(/Educational Status/)).not.toBeInTheDocument();
  });

  it('an unknown value in the address shows no label and does not filter', async () => {
    const lists = mockApi();
    renderPage('/manage?educational_status=Diploma');
    const bar = await filterBar();
    await waitFor(() => expect(lists.length).toBeGreaterThan(0));
    expect(sent(lists)).toEqual({});
    expect(bar.queryByText(/Educational Status/)).not.toBeInTheDocument();
  });
});
