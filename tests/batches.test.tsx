import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import type { Applicant, ApplicantDetail, Approval, ApprovalEvent, Batch, BatchDetail, BatchMember } from '../src/types';
import { access, CENTRE_ALL, type TestRole } from './admins';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const PUNE = 'd1111111-1111-4111-8111-111111111111';
const SATARA = 'd2222222-2222-4222-8222-222222222222';

const approval = (over: Partial<Approval> = {}): Approval => ({
  stage: 'BATCH',
  stage_label: 'Approved: waiting for a batch',
  stage_updated_at: null,
  approved_at: null,
  approved_by: null,
  last_event: null,
  register_id: null,
  batch: null,
  ...over,
});
/* A student who waits for a batch. */
const student = (id: string, name: string, over: Partial<Applicant> = {}): Applicant => ({
  id,
  name,
  email: `${id}@example.com`,
  mobile_number: '9000000000',
  stage: 'SUBMITTED',
  stage_label: 'Form submitted',
  account_created_at: '2026-10-24T11:30:00Z',
  otp_verified_at: '2026-10-24T11:55:00Z',
  last_login_at: null,
  basic_completed_at: '2026-10-24T11:57:00Z',
  main_completed_at: '2026-10-24T12:00:00Z',
  submitted_at: '2026-10-24T12:10:00Z',
  registration_id: `IPP-00000${id.slice(1)}`,
  registration_number: null,
  district_id: PUNE,
  district: 'Pune',
  category: 'Maratha',
  centre: 'Pune Centre',
  centre_id: 'c1',
  documents: { uploaded: 10, verified: 10 },
  documents_verified: true,
  final_verified: false,
  last_activity_at: '2026-10-24T12:10:00Z',
  follow_up: null,
  can_approve: false,
  can_batch: true,
  approval: approval(),
  ...over,
});
const satara = { district_id: SATARA, district: 'Satara' };
/* Two pages: Pune and Satara students on each. */
const PAGES: Applicant[][] = [
  [student('s1', 'Asha Kulkarni'), student('s2', 'Nikhil Deshpande'), student('s3', 'Meera Joshi', satara), student('s4', 'Omkar Shinde', { district_id: null, district: null })],
  [student('s5', 'Sneha Gaikwad'), student('s6', 'Pooja Kale'), student('s7', 'Rohan Pawar', satara)],
];

const BATCH: Batch = {
  id: 'b1',
  name: 'Pune Batch 1',
  technology: { id: 'tech1', code: 'T01', name: 'Data Analytics' },
  centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
  district: { id: PUNE, name: 'Pune' },
  students: 30,
  size: 30,
  stages: { AUDITOR: 1, DIVISION: 2, COEP: 27, HEAD_OFFICE: 0, ADMIN: 0, APPROVED: 0 },
  rejected: 2,
  created_at: '2026-11-25T10:00:00Z',
  created_by: 'Program Auditor',
  updated_at: '2026-11-25T10:00:00Z',
  updated_by: 'Program Auditor',
};
const move = (over: Partial<ApprovalEvent>): ApprovalEvent => ({
  action: 'APPROVE',
  from: { stage: 'DIVISION', name: 'Divisional Officer' },
  to: { stage: 'COEP', name: 'COEP' },
  reason: null,
  by: 'Divisional Officer Pune',
  at: '2026-11-24T12:00:00Z',
  ...over,
});
const REJECTED = move({
  action: 'REJECT',
  from: { stage: 'COEP', name: 'COEP' },
  to: { stage: 'DIVISION', name: 'Divisional Officer' },
  reason: 'Photo is not clear',
  by: 'COEP Reviewer',
});
const member = (id: string, name: string, over: Partial<Approval>): BatchMember => ({
  id,
  name,
  email: `${id}@example.com`,
  mobile_number: '9000000000',
  registration_id: `IPP-00000${id.slice(1)}`,
  register_id: null,
  district: 'Pune',
  category: 'Maratha',
  centre: 'Pune Centre',
  documents_verified: true,
  final_verified: false,
  approval: approval({ batch: { id: 'b1', name: 'Pune Batch 1' }, ...over }),
});
const DETAIL: BatchDetail = {
  ...BATCH,
  members: [
    member('s1', 'Asha Kulkarni', { stage: 'COEP', stage_label: 'With COEP', last_event: move({}) }),
    member('s2', 'Nikhil Deshpande', { stage: 'DIVISION', stage_label: 'With Divisional Officer', last_event: REJECTED }),
    member('s3', 'Meera Joshi', {
      stage: null,
      stage_label: null,
      last_event: move({ action: 'REJECT', to: { stage: 'AUDITOR', name: 'Auditor' }, reason: 'Aadhaar copy is not readable' }),
    }),
  ],
};

interface Opts {
  role?: TestRole;
  size?: () => Response;
  create?: (body: unknown) => Response;
  patch?: (body: unknown) => Response;
  batches?: Batch[];
  pages?: Applicant[][];
  exportXlsx?: () => Response;
  exportPdf?: () => Response;
  /* GET /manage/batches/b1 (DETAIL when not given). */
  detail?: BatchDetail;
  /* GET /manage/filters (no choices but a stage when not given; 'fail' = a server error). */
  filters?: object | 'fail';
}
/* Technologies are centre-wise (GET /edp/options → centre_technologies): every test centre offers these. */
const CENTRE_TECHNOLOGIES = Object.fromEntries(['c1', 'c2', 'c3', 'c9'].map((c) => [c, ['T01', 'T02', 'T03', 'T04', 'T05', 'T06']]));
function mockApi(opts: Opts = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  const pages = opts.pages ?? PAGES;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access(opts.role ?? CENTRE_ALL) } });
    if (url.endsWith('/manage/summary'))
      return json(200, {
        data: {
          total: 7,
          counts: {},
          stages: [],
          follow_ups: { NONE: 7, PENDING: 0, CALLED: 0, SECOND_CALL: 0, FORM_FILLED: 0 },
          approvals: { AWAITING: 0, RETURNED: 0, BATCH: 7 },
        },
      });
    if (url.endsWith('/manage/filters'))
      return opts.filters === 'fail' ? json(500, { message: 'Server error' }) : json(200, {
        data: opts.filters ?? { districts: [], categories: [], centres: [], stages: [{ code: 'BATCH', label: 'Approved: waiting for a batch' }] },
      });
    if (url.endsWith('/manage/settings/batch-sizes'))
      return opts.size
        ? opts.size()
        : json(200, {
            data: {
              centres: [
                { centre_id: 'c1', name: 'Pune Centre', size: 3 },
                { centre_id: 'c2', name: 'Baramati Centre', size: 2 },
              ],
            },
          });
    if (url.includes('/manage/centres?'))
      return json(200, {
        data: [
          { id: 'c1', name: 'Pune Centre', code: 'PUN', districtId: PUNE, districtName: 'Pune', isActive: true },
          { id: 'c2', name: 'Baramati Centre', code: 'BAR', districtId: PUNE, districtName: 'Pune', isActive: true },
        ],
        meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
      });
    if (url.endsWith('/edp/options')) return json(200, { data: { centre_technologies: CENTRE_TECHNOLOGIES } });
    if (url.includes('/manage/masters/TECHNOLOGY?')) return json(200, { data: [{ id: 'tech1', code: 'T01', name_en: 'Data Analytics', is_active: true }], meta: { page: 1, totalPages: 1 } });
    if (url.includes('/manage/applicants?')) {
      const page = Number(new URL(url, 'http://x').searchParams.get('page'));
      return json(200, { data: pages[page - 1], meta: { page, limit: 25, total: 50, totalPages: pages.length } });
    }
    if (/\/manage\/applicants\/[^/?]+$/.test(url)) {
      const data: Partial<ApplicantDetail> = { history: [REJECTED, move({ at: '2026-11-23T12:00:00Z' })] };
      return json(200, { data });
    }
    if (url.endsWith('/manage/batches') && method === 'POST')
      return opts.create
        ? opts.create(body)
        : json(201, { data: { ...DETAIL, name: (body as { name: string }).name, students: (body as { ids: string[] }).ids.length } });
    if (url.includes('/manage/batches?')) {
      const items = opts.batches ?? [BATCH];
      return json(200, { data: items, meta: { page: 1, limit: 25, total: items.length, totalPages: 1, size: 30 } });
    }
    if (url.endsWith('/manage/batches/b1') && method === 'PATCH')
      return opts.patch ? opts.patch(body) : json(200, { data: { ...DETAIL, ...(body as object) } });
    if (url.endsWith('/manage/batches/b1')) return json(200, { data: opts.detail ?? DETAIL });
    if (url.endsWith('/manage/batches/b1/export.xlsx'))
      return opts.exportXlsx
        ? opts.exportXlsx()
        : new Response(new Blob(['PK']), {
            status: 200,
            headers: {
              'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'Content-Disposition': `attachment; filename="Pune_Batch_1.xlsx"; filename*=UTF-8''Pune%20Batch%201.xlsx`,
            },
          });
    /* A PDF of the batch: a table of its students (layout=list), or each one's details; without a name, the page names it. */
    if (url.includes('/manage/batches/b1/export.pdf'))
      return opts.exportPdf ? opts.exportPdf() : new Response(new Blob(['%PDF']), { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    return json(404, { message: 'Batch not found' });
  });
  return calls;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });
const box = (name: string) => screen.getByRole('checkbox', { name: `Select ${name} for a batch` });
const createButton = (n: number, size = 3) => screen.getByRole('button', { name: `Create batch (${n} of ${size})` });
/* Create batch: both dates are required, typed by the user. */
const DATES = { start_date: '2026-12-01', end_date: '2027-03-01' };
function typeDates(dialog: HTMLElement) {
  fireEvent.change(within(dialog).getByLabelText(/^Start date/), { target: { value: DATES.start_date } });
  fireEvent.change(within(dialog).getByLabelText(/^End date/), { target: { value: DATES.end_date } });
}

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Create batch (tracking panel)', () => {
  it('needs exactly the batch size of the centre, all of one centre and one district', async () => {
    mockApi();
    renderAt('/manage');
    /* Before a pick the centre (and so the size) is not known. */
    expect(await screen.findByRole('button', { name: 'Create batch (0)' })).toBeDisabled();
    expect(screen.queryByRole('group', { name: 'Selected for a batch' })).not.toBeInTheDocument();
    await screen.findByText('Asha Kulkarni');
    expect(within(row('Asha Kulkarni')).getByText('Approved: waiting for a batch')).toHaveClass('do-BATCH');
    /* A form without a district cannot go into a batch. */
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    expect(box('Omkar Shinde')).toBeDisabled();
    expect(box('Omkar Shinde')).toHaveAttribute('title', 'The form has no district');

    await userEvent.click(box('Asha Kulkarni'));
    /* Fewer than the size: not yet a batch. */
    expect(createButton(1)).toBeDisabled();
    expect(createButton(1)).toHaveAttribute('title', 'Select 3 students of one centre and one district who wait for a batch');
    const bar = screen.getByRole('group', { name: 'Selected for a batch' });
    /* How full the batch is, as a bar that fills (1 of the centre's 3). */
    const progress = within(bar).getByRole('progressbar', { name: 'Candidates added to the batch' });
    expect(progress).toHaveAttribute('aria-valuenow', '1');
    expect(progress).toHaveAttribute('aria-valuemax', '3');
    expect(progress).toHaveAttribute('aria-valuetext', '1 of 3 candidates added');
    expect(bar.querySelector('.batch-progress')).toHaveClass('filling');
    expect(bar).toHaveTextContent('1 / 3 candidates added');
    expect(bar).toHaveTextContent('Select 2 more: a batch of this centre has exactly 3 students (Settings → Batch size).');
    expect(bar).toHaveTextContent('A batch has one centre: Pune Centre; one district: Pune');
    /* Another district's students are disabled, and say why. */
    expect(box('Meera Joshi')).toBeDisabled();
    expect(box('Meera Joshi')).toHaveAttribute('title', 'A batch has one district: Pune');
    expect(within(row('Meera Joshi')).getByText('A batch has one district: Pune')).toBeInTheDocument();
    expect(box('Nikhil Deshpande')).toBeEnabled();

    /* Without a selection every district can be chosen again. */
    await userEvent.click(box('Asha Kulkarni'));
    expect(box('Meera Joshi')).toBeEnabled();
    await userEvent.click(box('Meera Joshi'));
    expect(box('Asha Kulkarni')).toBeDisabled();
    expect(within(row('Asha Kulkarni')).getByText('A batch has one district: Satara')).toBeInTheDocument();
  });

  it('a batch has one centre, of the user’s, and the size of that centre', async () => {
    const baramati = { centre_id: 'c2', centre: 'Baramati Centre' };
    mockApi({
      pages: [
        [
          student('s1', 'Asha Kulkarni'),
          student('s2', 'Nikhil Deshpande', baramati),
          student('s3', 'Meera Joshi', baramati),
          student('s4', 'Omkar Shinde', { centre_id: null, centre: null }),
          student('s5', 'Sneha Gaikwad', { centre_id: 'c9', centre: 'Nashik Centre' }),
        ],
      ],
    });
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    /* Without a centre, or at a centre that is not the user's: never. */
    expect(box('Omkar Shinde')).toBeDisabled();
    expect(within(row('Omkar Shinde')).getByText('The student has no centre')).toBeInTheDocument();
    expect(box('Sneha Gaikwad')).toBeDisabled();
    expect(within(row('Sneha Gaikwad')).getByText('Not a centre of yours')).toBeInTheDocument();

    await userEvent.click(box('Nikhil Deshpande'));
    /* Baramati makes batches of 2. */
    expect(createButton(1, 2)).toBeDisabled();
    expect(screen.getByRole('group', { name: 'Selected for a batch' })).toHaveTextContent('A batch has one centre: Baramati Centre; one district: Pune');
    expect(box('Asha Kulkarni')).toBeDisabled();
    expect(box('Asha Kulkarni')).toHaveAttribute('title', 'A batch has one centre: Baramati Centre');
    expect(within(row('Asha Kulkarni')).getByText('A batch has one centre: Baramati Centre')).toBeInTheDocument();
    await userEvent.click(box('Meera Joshi'));
    expect(createButton(2, 2)).toBeEnabled();
    const full = screen.getByRole('group', { name: 'Selected for a batch' });
    expect(full).toHaveTextContent('2 / 2 candidates added');
    expect(full).toHaveTextContent('Ready: choose Create batch.');
    /* Full: the bar is complete (green). */
    expect(within(full).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '2 of 2 candidates added');
    expect(full.querySelector('.batch-progress')).toHaveClass('full');
  });

  it('takes students without a district while the form does not require one; alone they are of the centre\'s district', async () => {
    const calls = mockApi({
      size: () => json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 1 }], district_required: false } }),
      create: (body) => json(201, { data: { ...DETAIL, name: (body as { name: string }).name, students: 1, district: { id: PUNE, name: 'Pune' } } }),
    });
    renderAt('/manage');
    await screen.findByText('Omkar Shinde');
    await waitFor(() => expect(box('Omkar Shinde')).toBeEnabled());
    await userEvent.click(box('Omkar Shinde'));
    expect(screen.getByRole('group', { name: 'Selected for a batch' })).toHaveTextContent('one district: the one of its centre');
    await userEvent.click(createButton(1, 1));
    const dialog = screen.getByRole('dialog', { name: 'Create a batch of 1 student' });
    await userEvent.type(within(dialog).getByLabelText(/Batch name/), 'Open batch');
    /* The centre is the students' own, and cannot be changed. */
    const centre = within(dialog).getByLabelText(/^Centre/);
    await waitFor(() => expect(centre).toHaveValue('c1'));
    expect(centre).toBeDisabled();
    expect(within(dialog).getByRole('option', { name: 'Pune Centre (PUN) – Pune' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: /Baramati Centre/ })).not.toBeInTheDocument();
    expect(dialog).toHaveTextContent('the batch (district Pune) is sent for officer approval. Its capacity is saved with it');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Data Analytics (T01)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'tech1');
    typeDates(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(await screen.findByText('Batch "Open batch" created with 1 student (Pune) and sent for officer approval.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ body: { name: 'Open batch', centre_id: 'c1', ids: ['s4'], ...DATES } });
  });

  it('students without a district go with those of one, never with two districts', async () => {
    mockApi({ size: () => json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 3 }], district_required: false } }) });
    renderAt('/manage');
    await screen.findByText('Omkar Shinde');
    await waitFor(() => expect(box('Omkar Shinde')).toBeEnabled());
    await userEvent.click(box('Omkar Shinde'));
    expect(box('Meera Joshi')).toBeEnabled();
    await userEvent.click(box('Asha Kulkarni'));
    expect(screen.getByRole('group', { name: 'Selected for a batch' })).toHaveTextContent('one district: Pune');
    expect(box('Meera Joshi')).toHaveAttribute('title', 'A batch has one district: Pune');
    expect(box('Nikhil Deshpande')).toBeEnabled();
  });

  it('fewer students than the centre’s size: no batch is made, and nothing is sent', async () => {
    const calls = mockApi();
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    await userEvent.click(box('Asha Kulkarni'));
    await userEvent.click(box('Nikhil Deshpande'));
    expect(createButton(2)).toBeDisabled();
    const bar = screen.getByRole('group', { name: 'Selected for a batch' });
    expect(within(bar).getByRole('progressbar')).toHaveAttribute('aria-valuetext', '2 of 3 candidates added');
    expect(bar).toHaveTextContent('Select 1 more: a batch of this centre has exactly 3 students (Settings → Batch size).');
    await userEvent.click(createButton(2));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
  });

  it('keeps the selection while paging and filtering, stops at the batch size, and can be cleared', async () => {
    const calls = mockApi();
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    await userEvent.click(box('Asha Kulkarni'));
    await userEvent.click(box('Nikhil Deshpande'));
    await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await screen.findByText('Sneha Gaikwad');
    expect(createButton(2)).toBeDisabled();
    expect(box('Rohan Pawar')).toBeDisabled();
    await userEvent.click(box('Sneha Gaikwad'));
    expect(createButton(3)).toBeEnabled();
    expect(screen.getByRole('group', { name: 'Selected for a batch' })).toHaveTextContent('3 / 3 candidates added');
    expect(screen.getByRole('group', { name: 'Selected for a batch' })).toHaveTextContent('Ready: choose Create batch.');
    /* Full: another one of the district cannot be added, a ticked one can be taken out. */
    expect(box('Pooja Kale')).toBeDisabled();
    expect(box('Pooja Kale')).toHaveAttribute('title', '3 of 3 are selected');
    expect(box('Sneha Gaikwad')).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Waiting for a batch (7)' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('application_stage=BATCH'))).toBe(true));
    await waitFor(() => expect(box('Asha Kulkarni')).toBeChecked());
    expect(box('Nikhil Deshpande')).toBeChecked();
    expect(createButton(3)).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.getByRole('button', { name: 'Create batch (0)' })).toBeDisabled();
    expect(box('Asha Kulkarni')).not.toBeChecked();
    expect(screen.queryByRole('group', { name: 'Selected for a batch' })).not.toBeInTheDocument();
  });

  it('the heading checkbox selects the page for a batch: one district, up to the batch size', async () => {
    mockApi();
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    const all = screen.getByRole('checkbox', { name: 'Select the students on this page for a batch (one district)' });
    await waitFor(() => expect(all).toBeEnabled());
    await userEvent.click(all);
    expect(createButton(2)).toBeInTheDocument();
    expect(box('Asha Kulkarni')).toBeChecked();
    expect(box('Meera Joshi')).not.toBeChecked();
    expect(all).toBeChecked();

    await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await screen.findByText('Sneha Gaikwad');
    await userEvent.click(all);
    expect(createButton(3)).toBeEnabled();
    expect(box('Sneha Gaikwad')).toBeChecked();
    expect(box('Pooja Kale')).not.toBeChecked();
    /* Again: takes out this page's students only (2 of 3: not a batch yet). */
    await userEvent.click(all);
    expect(createButton(2)).toBeDisabled();
    expect(box('Sneha Gaikwad')).not.toBeChecked();
  });

  it('creates the batch with a name at the students’ centre; it is sent to the Divisional Officer of the district', async () => {
    const calls = mockApi();
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    await userEvent.click(box('Asha Kulkarni'));
    await userEvent.click(box('Nikhil Deshpande'));
    await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select Pooja Kale for a batch' }));
    await userEvent.click(createButton(3));
    const dialog = screen.getByRole('dialog', { name: 'Create a batch of 3 students' });
    expect(dialog).toHaveTextContent('the batch (district Pune) is sent for officer approval. Its capacity is saved with it');
    /* Also the students of the other page. */
    expect(within(dialog).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Asha Kulkarni · IPP-000001',
      'Nikhil Deshpande · IPP-000002',
      'Pooja Kale · IPP-000006',
    ]);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(within(dialog).getByText('Enter a batch name (at least 2 characters)')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.type(within(dialog).getByLabelText(/Batch name/), ' Pune Batch 1 ');
    await waitFor(() => expect(within(dialog).getByLabelText(/^Centre/)).toHaveValue('c1'));
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Data Analytics (T01)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'tech1');
    /* Without its dates, nothing is sent. */
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(within(dialog).getByText('Start date is required')).toBeInTheDocument();
    expect(within(dialog).getByText('End date is required')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    typeDates(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(await screen.findByText('Batch "Pune Batch 1" created with 3 students (Pune) and sent for officer approval.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({
      url: expect.stringMatching(/\/manage\/batches$/),
      body: { name: 'Pune Batch 1', centre_id: 'c1', ids: ['s1', 's2', 's6'], ...DATES, technology: 'tech1' },
    });
    expect(screen.getByRole('button', { name: 'Create batch (0)' })).toBeDisabled();
  });

  it('warns, without refusing, when a student chose another technology in the form than the batch\'s', async () => {
    const calls = mockApi({
      pages: PAGES.map((p) => p.map((r) => ({ ...r, technology: r.id === 's2' ? 'Web Design' : 'Data Analytics' }))),
      size: () => json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 2 }] } }),
    });
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    await userEvent.click(box('Asha Kulkarni'));
    await userEvent.click(box('Nikhil Deshpande'));
    await userEvent.click(createButton(2, 2));
    const dialog = screen.getByRole('dialog', { name: 'Create a batch of 2 students' });
    await userEvent.type(within(dialog).getByLabelText(/Batch name/), 'Pune Batch 1');
    /* Nothing to say before the batch's technology is chosen. */
    expect(within(dialog).queryByText(/another technology/)).not.toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Data Analytics (T01)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'tech1');
    expect(
      within(dialog).getByText(
        '1 of 2 students chose another technology than Data Analytics: Web Design (1). This is allowed: check that it is meant.',
      ),
    ).toBeInTheDocument();
    typeDates(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(await screen.findByText(/Batch "Pune Batch 1" created with/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')).toMatchObject({ body: { ids: ['s1', 's2'], technology: 'tech1' } });
  });

  it('shows why the API refused the batch, and keeps the selection', async () => {
    let answer = json(422, {
      message: 'Validation failed',
      error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.ids', message: 'A batch must have exactly 4 students; this one would have 3.' }] },
    });
    mockApi({ create: () => answer });
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    await userEvent.click(box('Asha Kulkarni'));
    await userEvent.click(box('Nikhil Deshpande'));
    await userEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select Pooja Kale for a batch' }));
    await userEvent.click(createButton(3));
    const dialog = screen.getByRole('dialog', { name: 'Create a batch of 3 students' });
    await userEvent.type(within(dialog).getByLabelText(/Batch name/), 'Pune Batch 1');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Data Analytics (T01)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'tech1');
    typeDates(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(await within(dialog).findByText('A batch must have exactly 4 students; this one would have 3.')).toBeInTheDocument();

    answer = json(409, { message: '1 of the selected students is not waiting for a batch.' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(await within(dialog).findByText('1 of the selected students is not waiting for a batch.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(createButton(3)).toBeEnabled();
  });

  it('names the students the API refused: one in the message, several in a table; what was typed stays', async () => {
    /* As in a current Chrome, where it returns a promise (an effect must not hand it to React). */
    const scrolled = vi.fn(() => Promise.resolve());
    Element.prototype.scrollIntoView = scrolled as unknown as typeof Element.prototype.scrollIntoView;
    const message = (n: string) => `${n} of the selected cannot be added: every document must be verified first.`;
    const refuse = (n: string, students: unknown) => json(409, { message: message(n), error: { code: 'CONFLICT', students } });
    let answer = refuse('1 student', [{ registration_id: 'IPP-000002', name: 'Nikhil Deshpande', reason: 'Not verified: Photo, Signature' }]);
    mockApi({
      create: () => answer,
      size: () => json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 2 }] } }),
    });
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    await userEvent.click(box('Asha Kulkarni'));
    await userEvent.click(box('Nikhil Deshpande'));
    await userEvent.click(createButton(2, 2));
    const dialog = screen.getByRole('dialog', { name: 'Create a batch of 2 students' });
    await userEvent.type(within(dialog).getByLabelText(/Batch name/), 'Pune Batch 1');
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Data Analytics (T01)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'tech1');
    typeDates(dialog);
    const submit = () => userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));

    await submit();
    let alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent(message('1 student'));
    expect(alert).toHaveTextContent('Nikhil Deshpande · Registration ID IPP-000002 Not verified: Photo, Signature');
    expect(within(alert).queryByRole('table')).not.toBeInTheDocument();
    /* Brought into view: the button pressed is at the bottom of the dialog. */
    expect(scrolled).toHaveBeenCalledTimes(1);

    /* Several; one without a registration ID. */
    answer = refuse('2 students', [
      { registration_id: null, name: 'Asha Kulkarni', reason: 'No document uploaded' },
      { registration_id: 'IPP-000002', name: 'Nikhil Deshpande', reason: 'Not verified: Photo' },
    ]);
    await submit();
    const table = await within(dialog).findByRole('table');
    alert = within(dialog).getByRole('alert');
    expect(alert).toContainElement(table);
    expect(alert).toHaveTextContent(message('2 students'));
    expect(within(table).getAllByRole('row').map((r) => [...r.children].map((c) => c.textContent))).toEqual([
      ['Registration ID', 'Student name', 'Validation'],
      ['—', 'Asha Kulkarni', 'No document uploaded'],
      ['IPP-000002', 'Nikhil Deshpande', 'Not verified: Photo'],
    ]);

    /* An older API, or students the user may not see: the message alone, nothing left of the last answer. */
    answer = json(409, { message: message('1 student'), error: { code: 'CONFLICT' } });
    await submit();
    await waitFor(() => expect(within(dialog).queryByRole('table')).not.toBeInTheDocument());
    expect((await within(dialog).findByRole('alert')).textContent).toBe(message('1 student'));
    expect(within(dialog).getByLabelText(/Batch name/)).toHaveValue('Pune Batch 1');
    expect(within(dialog).getByLabelText(/^Start date/)).toHaveValue(DATES.start_date);
    expect(within(dialog).getByLabelText(/^Technology/)).toHaveValue('tech1');
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('drops a selected student seen to be no longer waiting for a batch', async () => {
    const pages: Applicant[][] = [[student('s1', 'Asha Kulkarni'), student('s2', 'Nikhil Deshpande')]];
    mockApi({ pages });
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    await userEvent.click(box('Asha Kulkarni'));
    await userEvent.click(box('Nikhil Deshpande'));
    expect(createButton(2)).toBeInTheDocument();
    pages[0] = [
      student('s1', 'Asha Kulkarni', {
        can_batch: false,
        approval: approval({ stage: 'DIVISION', stage_label: 'With Divisional Officer', batch: { id: 'b1', name: 'Pune Batch 1' } }),
      }),
      student('s2', 'Nikhil Deshpande'),
    ];
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(createButton(1)).toBeInTheDocument());
    expect(within(row('Asha Kulkarni')).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(box('Nikhil Deshpande')).toBeChecked();
  });

  it('creates nothing while the batch sizes are not known; Refresh loads them', async () => {
    let answer = json(500, { message: 'Server error' });
    mockApi({ size: () => answer });
    renderAt('/manage');
    expect(await screen.findByText(/Could not load the batch size/)).toBeInTheDocument();
    await screen.findByText('Asha Kulkarni');
    expect(box('Asha Kulkarni')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create batch (0)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create batch (0)' })).toHaveAttribute('title', 'The batch size is not loaded');
    answer = json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 3 }] } });
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    expect(screen.queryByText(/Could not load the batch size/)).not.toBeInTheDocument();
  });

  it('an account without batches.create gets no batch button, checkboxes or batch size request', async () => {
    const calls = mockApi({ role: 'VIEWER' });
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    expect(screen.queryByRole('button', { name: /batch/i })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(calls.some((c) => c.url.includes('/settings/batch'))).toBe(false);
  });

  it('batches.create alone: batch checkboxes, but no Approve selected', async () => {
    const calls = mockApi({ role: ['students.view', 'batches.view', 'batches.create'] });
    renderAt('/manage');
    await screen.findByText('Asha Kulkarni');
    await waitFor(() => expect(box('Asha Kulkarni')).toBeEnabled());
    expect(screen.queryByRole('button', { name: /^Approve selected/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trash' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/manage/settings/batch-sizes'))).toBe(true);
  });
});

describe('Batches (tracking panel)', () => {
  it('lists the batches with district, centre, where each is now and how many were rejected', async () => {
    const done: Batch = {
      ...BATCH,
      id: 'b2',
      name: 'Satara Batch 1',
      district: null,
      centre: { id: 'c9', name: null, code: null },
      stages: { AUDITOR: 0, DIVISION: 0, COEP: 0, HEAD_OFFICE: 0, ADMIN: 4, APPROVED: 26 },
      rejected: 0,
    };
    const calls = mockApi({ batches: [BATCH, done] });
    renderAt('/manage/batches');
    const pune = await screen.findByRole('row', { name: /Pune Batch 1/ });
    expect(screen.getByRole('link', { name: 'Batches' })).toHaveAttribute('href', '/manage/batches');
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      '#',
      'Batch',
      'District',
      'Centre',
      'Capacity',
      'Students',
      'Remaining',
      'Batch Approval Status',
      'Status',
      'Where it is now',
      'Batch Execution Status',
      'Rejected',
      'Delivery',
      'Actions',
    ]);
    expect(within(pune).getAllByRole('cell').slice(1, 12).map((c) => c.textContent)).toEqual([
      'Pune Batch 1',
      'Pune',
      'Pune CentrePUN',
      /* Capacity and students; remaining, the approval status and complete: absent from this (older) answer. */
      '30',
      '30',
      '—',
      '—',
      '—',
      'Divisional Officer 2 · COEP 27 · Sent back 1',
      /* Batch status: absent from this (older) answer. */
      '—',
      '2',
    ]);
    expect(within(pune).getByRole('link', { name: 'View Pune Batch 1' })).toHaveAttribute('href', '/manage/batches/b1');
    const other = screen.getByRole('row', { name: /Satara Batch 1/ });
    expect(other).toHaveTextContent('Admin 4 · Final approved 26');
    expect(
      screen.getByText(/A batch has exactly the centre's batch size of students \(Settings → Batch size\), all of one centre and one district\./),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Applicants (waiting for a batch)' })).toHaveAttribute('href', '/manage?application_stage=BATCH');

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search batches' }), 'pune');
    await waitFor(() => expect(calls.some((c) => c.url.includes('search=pune'))).toBe(true));
  });

  it('Batch Approval Status, before Status: a line per level that has approved, with its day; a level partly done as n/m', async () => {
    /* 20:00 UTC on 09/01 is 01:30 on 10/01 in India: the day where the program is run. */
    const auditor = { level: 'AUDITOR' as const, name: 'TP Auditor', approved: 30, students: 30, at: '2027-01-09T20:00:00.000Z' };
    const byCoep: Batch = {
      ...BATCH,
      approval_status: {
        lines: [
          auditor,
          { level: 'DIVISION', name: 'Divisional Officer', approved: 30, students: 30, at: '2027-01-15T06:00:00.000Z' },
          { level: 'COEP', name: 'COEP', approved: 30, students: 30, at: '2027-01-20T05:00:00.000Z' },
          { level: 'HEAD_OFFICE', name: 'Sarthi / Head Office', approved: 12, students: 30, at: null },
        ],
      },
    };
    const byAuditor: Batch = { ...BATCH, id: 'b2', name: 'Pune Batch 2', approval_status: { lines: [auditor] } };
    const empty: Batch = { ...BATCH, id: 'b3', name: 'Pune Batch 3', students: 0, approval_status: null };
    mockApi({ batches: [byCoep, byAuditor, empty] });
    renderAt('/manage/batches');
    await screen.findByRole('row', { name: /Pune Batch 1/ });
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    const at = headers.indexOf('Batch Approval Status');
    expect(headers[at + 1]).toBe('Status');
    const cell = (name: string) => within(screen.getByRole('row', { name: new RegExp(name) })).getAllByRole('cell')[at]!;
    expect(cell('Pune Batch 1')).toHaveTextContent(
      /^TP Auditor Approved – 10\/01\/2027Divisional Officer Approved – 15\/01\/2027COEP Approved – 20\/01\/2027Sarthi \/ Head Office: 12\/30$/,
    );
    expect(within(cell('Pune Batch 1')).getByText('Sarthi / Head Office: 12/30')).toHaveAttribute(
      'title',
      'Sarthi / Head Office has approved 12 of the 30 students',
    );
    expect(cell('Pune Batch 2')).toHaveTextContent(/^TP Auditor Approved – 10\/01\/2027$/);
    expect(cell('Pune Batch 3')).toHaveTextContent(/^—$/);
  });

  it('opens the list on the students waiting for a batch', async () => {
    const calls = mockApi();
    renderAt('/manage/batches');
    await userEvent.click(await screen.findByRole('link', { name: 'Applicants (waiting for a batch)' }));
    expect(await screen.findByRole('heading', { name: 'Student tracking' })).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.url.includes('/manage/applicants?') && c.url.includes('application_stage=BATCH'))).toBe(true));
  });

  it('shows no "Approved by COEP" beside the name, even when COEP has approved every student', async () => {
    mockApi({ detail: { ...DETAIL, students: 30, stages: { AUDITOR: 0, DIVISION: 0, COEP: 0, HEAD_OFFICE: 30, ADMIN: 0, APPROVED: 0 }, rejected: 0, coep_approved: 30 } });
    renderAt('/manage/batches/b1');
    expect(await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' })).toBeInTheDocument();
    expect(screen.queryByText(/Approved by COEP/)).not.toBeInTheDocument();
  });

  it('shows each student of a batch with the stage, a rejection and the whole history; an older API offers no changes to the students', async () => {
    const calls = mockApi();
    renderAt('/manage/batches/b1');
    expect(await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' })).toBeInTheDocument();
    expect(screen.getByText('Divisional Officer 2 · COEP 27 · Sent back 1')).toBeInTheDocument();
    expect(screen.getByText('2 rejected')).toBeInTheDocument();
    expect(within(row('Asha Kulkarni')).getByText('With COEP')).toBeInTheDocument();
    expect(row('Nikhil Deshpande')).toHaveTextContent('With Divisional Officer');
    expect(row('Nikhil Deshpande')).toHaveTextContent('Rejected by COEP: Photo is not clear');
    expect(row('Meera Joshi')).toHaveTextContent('Sent back to Auditor');
    expect(row('Meera Joshi')).toHaveTextContent('Rejected by Divisional Officer: Aadhaar copy is not readable');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Add|Remove/ })).not.toBeInTheDocument();
    expect(within(row('Nikhil Deshpande')).getByRole('link', { name: 'View Nikhil Deshpande' })).toHaveAttribute('href', '/manage/applicants/s2');

    const history = within(row('Nikhil Deshpande')).getByRole('button', { name: 'History of Nikhil Deshpande' });
    expect(history).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(history);
    const moves = await screen.findAllByRole('listitem');
    expect(moves).toHaveLength(2);
    expect(moves[0]).toHaveTextContent(/Rejected by COEP.*sent back to Divisional Officer.*COEP Reviewer.*Rejection reason: Photo is not clear/);
    expect(moves[1]).toHaveTextContent(/Approved by Divisional Officer.*sent to COEP/);
    expect(calls.some((c) => c.url.endsWith('/manage/applicants/s2'))).toBe(true);
    await userEvent.click(history);
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('an admin changes the name and the centre; only what changed is sent', async () => {
    const calls = mockApi();
    renderAt('/manage/batches/b1');
    const name = await screen.findByLabelText(/Batch name/);
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Nothing to save: the name and centre are unchanged.')).toBeInTheDocument();
    await userEvent.clear(name);
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Enter a batch name (at least 2 characters)')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
    await userEvent.type(name, 'Pune Batch One');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('Batch details saved.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ name: 'Pune Batch One' });
    /* The page's heading: "Batch Details - " and the batch's name. */
    expect(screen.getByRole('heading', { name: 'Batch Details - Pune Batch One' })).toBeInTheDocument();
  });

  it('shows why a change was refused', async () => {
    mockApi({ patch: () => json(409, { message: 'A batch with this name already exists. Choose another name.' }) });
    renderAt('/manage/batches/b1');
    const name = await screen.findByLabelText(/Batch name/);
    await userEvent.type(name, ' B');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('A batch with this name already exists. Choose another name.')).toBeInTheDocument();
  });

  it('a view-only account sees the batch and the histories without the form to change it', async () => {
    mockApi({ role: 'VIEWER' });
    renderAt('/manage/batches/b1');
    expect(await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save details' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'History of Asha Kulkarni' })).toBeInTheDocument();
  });

  it('says so when the batch does not exist', async () => {
    mockApi();
    renderAt('/manage/batches/unknown');
    expect(await screen.findByText('Batch not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Batches' })).toHaveAttribute('href', '/manage/batches');
  });
});

describe('Batches: filters', () => {
  const C1 = 'c1111111-1111-4111-8111-111111111111';
  const TECH = 'e1111111-1111-4111-8111-111111111111';
  const FILTERS = {
    districts: [
      { id: PUNE, name: 'Pune' },
      { id: SATARA, name: 'Satara' },
    ],
    categories: [],
    centres: [{ id: C1, name: 'Pune Centre' }],
    technologies: [{ id: TECH, name: 'Data Analytics' }],
    stages: [],
  };
  const lists = (calls: { url: string }[]) => calls.filter((c) => c.url.includes('/manage/batches?'));
  const asked = (calls: { url: string }[]) => Object.fromEntries(new URL(lists(calls).at(-1)!.url, 'http://x').searchParams);
  const texts = (el: HTMLElement) => within(el).getAllByRole('option').map((o) => o.textContent);
  const filterBar = () => within(screen.getByRole('group', { name: 'Batch filters' }));
  const LABELS = [
    'District',
    'Centre',
    'Technology',
    'Delivery mode',
    'Batch Execution Status',
    'Capacity',
    'Where the students are',
    'Rejected students',
    'Created from',
    'Created to',
    'Start date from',
    'Start date to',
    'Sort',
  ];

  it('sends every filter to the list; a wrong date range is told and not asked for; Clear filters empties them', async () => {
    const calls = mockApi({ filters: FILTERS });
    renderAt('/manage/batches');
    await screen.findByRole('row', { name: /Pune Batch 1/ });
    const bar = filterBar();
    for (const label of LABELS) expect(bar.getByLabelText(label)).toBeInTheDocument();
    await waitFor(() => expect(texts(bar.getByLabelText('District'))).toEqual(['All districts', 'Pune', 'Satara']));
    expect(texts(bar.getByLabelText('Centre'))).toEqual(['All centres', 'Pune Centre']);
    expect(texts(bar.getByLabelText('Technology'))).toEqual(['All technologies', 'Data Analytics']);
    expect(texts(bar.getByLabelText('Delivery mode'))).toEqual(['All modes', 'Offline (classroom)', 'Online', 'Blended']);
    expect(texts(bar.getByLabelText('Batch Execution Status'))).toEqual(['All', 'Batch Created', 'Ready to Start', 'Batch Scheduled', 'Batch Ongoing', 'End Date Reached', 'Batch Ended']);
    expect(texts(bar.getByLabelText('Capacity'))).toEqual(['All', 'Complete', 'Incomplete']);
    expect(texts(bar.getByLabelText('Where the students are'))).toEqual([
      'Anywhere',
      'Divisional Officer',
      'COEP',
      'Head Office',
      'Final approved',
      'Sent back to the Auditor',
    ]);
    expect(texts(bar.getByLabelText('Rejected students'))).toEqual(['All', 'Has rejected students', 'No rejected students']);
    expect(asked(calls)).toEqual({ page: '1', limit: '25' });

    await userEvent.selectOptions(bar.getByLabelText('District'), 'Pune');
    await userEvent.selectOptions(bar.getByLabelText('Centre'), 'Pune Centre');
    await userEvent.selectOptions(bar.getByLabelText('Technology'), 'Data Analytics');
    await userEvent.selectOptions(bar.getByLabelText('Delivery mode'), 'Online');
    await userEvent.selectOptions(bar.getByLabelText('Batch Execution Status'), 'Ready to Start');
    await userEvent.selectOptions(bar.getByLabelText('Capacity'), 'Incomplete');
    await userEvent.selectOptions(bar.getByLabelText('Where the students are'), 'Sent back to the Auditor');
    await userEvent.selectOptions(bar.getByLabelText('Rejected students'), 'Has rejected students');
    fireEvent.change(bar.getByLabelText('Created from'), { target: { value: '2026-11-01' } });
    fireEvent.change(bar.getByLabelText('Created to'), { target: { value: '2026-11-30' } });
    fireEvent.change(bar.getByLabelText('Start date from'), { target: { value: '2026-12-01' } });
    fireEvent.change(bar.getByLabelText('Start date to'), { target: { value: '2026-12-31' } });
    await userEvent.selectOptions(bar.getByLabelText('Sort'), 'Alphabetically (A-Z)');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search batches' }), 'pune');
    await waitFor(() =>
      expect(asked(calls)).toEqual({
        page: '1',
        limit: '25',
        search: 'pune',
        district_id: PUNE,
        centre_id: C1,
        technology_id: TECH,
        delivery_mode: 'ONLINE',
        status: 'READY',
        capacity: 'NOT_FULL',
        place: 'AUDITOR',
        rejected: 'YES',
        created_from: '2026-11-01',
        created_to: '2026-11-30',
        start_from: '2026-12-01',
        start_to: '2026-12-31',
        sortBy: 'name',
        sortOrder: 'ASC',
      }),
    );
    expect(bar.getByLabelText('Created to')).toHaveAttribute('min', '2026-11-01');

    /* The end before the start: said at the filters, and the list is not asked for it. */
    const before = lists(calls).length;
    fireEvent.change(bar.getByLabelText('Start date to'), { target: { value: '2026-11-15' } });
    expect(await bar.findByRole('alert')).toHaveTextContent('End date must be on or after the start date');
    expect(lists(calls)).toHaveLength(before);

    await userEvent.click(bar.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(asked(calls)).toEqual({ page: '1', limit: '25' }));
    expect(bar.queryByRole('alert')).not.toBeInTheDocument();
    for (const label of LABELS.slice(0, -1)) expect(bar.getByLabelText(label)).toHaveValue('');
    expect(bar.getByLabelText('Sort')).toHaveValue('NEWEST');
    expect(screen.getByRole('searchbox', { name: 'Search batches' })).toHaveValue('');
  });

  it('opens with the filters of its address (a value it does not offer is left out)', async () => {
    const calls = mockApi({ filters: FILTERS, batches: [] });
    renderAt(`/manage/batches?status=ENDED&place=COEP&centre_id=${C1}&search=pune&sort=OLDEST&capacity=FULL&district_id=x&start_from=2026-1-1`);
    expect(await screen.findByText('No batches match.')).toBeInTheDocument();
    const bar = filterBar();
    expect(bar.getByLabelText('Batch Execution Status')).toHaveValue('ENDED');
    expect(bar.getByLabelText('Where the students are')).toHaveValue('COEP');
    await waitFor(() => expect(bar.getByLabelText('Centre')).toHaveValue(C1));
    expect(bar.getByLabelText('Capacity')).toHaveValue('');
    expect(bar.getByLabelText('District')).toHaveValue('');
    expect(bar.getByLabelText('Start date from')).toHaveValue('');
    expect(bar.getByLabelText('Sort')).toHaveValue('OLDEST');
    expect(screen.getByRole('searchbox', { name: 'Search batches' })).toHaveValue('pune');
    expect(asked(calls)).toEqual({
      page: '1',
      limit: '25',
      search: 'pune',
      status: 'ENDED',
      place: 'COEP',
      centre_id: C1,
      sortBy: 'createdAt',
      sortOrder: 'ASC',
    });
  });

  it('Final approved is a choice only for those who see final approval; no filter set: "No batches yet."', async () => {
    mockApi({ role: CENTRE_ALL.filter((p) => p !== 'final_approved.view'), batches: [] });
    renderAt('/manage/batches');
    expect(await screen.findByText('No batches yet.')).toBeInTheDocument();
    expect(texts(filterBar().getByLabelText('Where the students are'))).toEqual([
      'Anywhere',
      'Divisional Officer',
      'COEP',
      'Head Office',
      'Sent back to the Auditor',
    ]);
  });

  it('Where the students are: Super Admin is not offered, and stays listed only when a link chose it', async () => {
    mockApi();
    renderAt('/manage/batches?place=ADMIN');
    await screen.findByRole('row', { name: /Pune Batch 1/ });
    const where = filterBar().getByLabelText('Where the students are');
    expect(where).toHaveValue('ADMIN');
    expect(texts(where)).toContain('Super Admin');
  });

  it('says so when the filter choices cannot be loaded', async () => {
    const calls = mockApi({ batches: [], filters: 'fail' });
    renderAt('/manage/batches');
    expect(await screen.findByText('Could not load the filter choices. Choose Refresh to try again.')).toBeInTheDocument();
    expect(lists(calls).length).toBeGreaterThan(0);
  });
});

describe('Export a batch to Excel and PDF', () => {
  const saving = () => {
    URL.createObjectURL = vi.fn(() => 'blob:xlsx');
    URL.revokeObjectURL = vi.fn();
    const saved: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    return saved;
  };

  it('downloads the saved batch beside "Students in this batch", without saving the details first', async () => {
    const calls = mockApi();
    const saved = saving();
    renderAt('/manage/batches/b1');
    const heading = await screen.findByRole('heading', { name: 'Students in this batch' });
    const button = within(heading.parentElement!).getByRole('button', { name: 'Export to Excel' });
    /* A name typed but not saved: the export is of the saved batch, and nothing is saved for it. */
    const name = screen.getByLabelText(/Batch name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Not saved yet');
    await userEvent.click(button);
    await waitFor(() => expect(saved).toEqual(['Pune Batch 1.xlsx']));
    const exports = calls.filter((c) => c.url.endsWith('/manage/batches/b1/export.xlsx'));
    expect(exports).toHaveLength(1);
    expect(exports[0]!.method).toBe('GET');
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent('Export to Excel');
  });

  it('is there for a view-only login too, and says so when the export fails', async () => {
    mockApi({ role: 'VIEWER', exportXlsx: () => json(500, { message: 'Something went wrong' }) });
    const saved = saving();
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Export to Excel' }));
    expect(await screen.findByText('Could not export the batch to Excel. Please try again.')).toBeInTheDocument();
    expect(saved).toEqual([]);
    expect(screen.queryByLabelText(/Batch name/)).not.toBeInTheDocument();
  });

  it('is not shown without "Batches: Export" (as the Documentation Team on live), which the API would refuse', async () => {
    const calls = mockApi({ role: ['batches.view', 'students.view', 'students.export'] });
    renderAt('/manage/batches/b1');
    expect(await screen.findByRole('heading', { name: 'Students in this batch' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export PDF/ })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.includes('/export.xlsx'))).toBe(false);
  });

  it('PDF (list) and PDF (details) sit beside Excel and download the saved batch with the layout asked for', async () => {
    const calls = mockApi();
    const saved = saving();
    renderAt('/manage/batches/b1');
    const heading = await screen.findByRole('heading', { name: 'Students in this batch' });
    const row = within(heading.parentElement!);
    const exportsShown = row
      .getAllByRole('button')
      .map((b) => b.textContent)
      .filter((t) => t?.startsWith('Export'));
    expect(exportsShown).toEqual(['Export to Excel', 'Export PDF (list)', 'Export PDF (details)']);
    await userEvent.click(row.getByRole('button', { name: 'Export PDF (list)' }));
    await waitFor(() => expect(saved).toEqual(['Pune Batch 1.pdf']));
    await userEvent.click(row.getByRole('button', { name: 'Export PDF (details)' }));
    await waitFor(() => expect(saved).toEqual(['Pune Batch 1.pdf', 'Pune Batch 1_Details.pdf']));
    const pdfs = calls.filter((c) => c.url.includes('/manage/batches/b1/export.pdf'));
    expect(pdfs.map((c) => [c.method, new URL(c.url, 'http://x').search])).toEqual([
      ['GET', '?layout=list'],
      ['GET', '?layout=details'],
    ]);
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('a PDF that cannot be made says so, and the buttons can be used again', async () => {
    mockApi({ exportPdf: () => json(503, { message: 'Service unavailable' }) });
    const saved = saving();
    renderAt('/manage/batches/b1');
    await userEvent.click(await screen.findByRole('button', { name: 'Export PDF (details)' }));
    expect(await screen.findByText('Could not export the batch to PDF. Please try again.')).toBeInTheDocument();
    expect(saved).toEqual([]);
    expect(screen.getByRole('button', { name: 'Export PDF (details)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeEnabled();
  });
});
