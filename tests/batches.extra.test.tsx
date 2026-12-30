import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App';
import { addPicks, choseOther, toPick } from '../src/pages/manage/batchPicks';
import { batchDates, NO_PLAN, otherTechnologyText, planBody, planChanges, planIssues, plusMonths } from '../src/pages/manage/batchPlan';
import type { Applicant, Batch, BatchDetail, BatchMember, MasterOption } from '../src/types';
import { access, CENTRE_ALL, type TestRole } from './admins';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const PUNE = 'd1111111-1111-4111-8111-111111111111';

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
  approval: null,
  ...over,
});
const STUDENTS = [student('s1', 'Asha Kulkarni'), student('s2', 'Nikhil Deshpande', { centre: ' baramati centre ' }), student('s3', 'Sneha Gaikwad')];

const technology = (code: string, name_en: string, over: Partial<MasterOption> = {}): MasterOption => ({
  id: code,
  value: code,
  code,
  name_en,
  name_mr: null,
  order: 10,
  is_active: true,
  is_system: false,
  in_use: false,
  ...over,
});
const TECHNOLOGIES = [technology('T01', 'Data Analytics'), technology('T03', 'Web Design'), technology('T09', 'Old Track', { is_active: false })];
interface CentreRow {
  id: string;
  name: string;
  code: string;
  districtName: string;
  isActive: boolean;
}
const CENTRES: CentreRow[] = [
  { id: 'c1', name: 'Pune Centre', code: 'PUN', districtName: 'Pune', isActive: true },
  { id: 'c2', name: 'Baramati Centre', code: 'BAR', districtName: 'Pune', isActive: true },
];

/* As an older API answers: without code, dates, delivery mode, technology. */
const OLD: Batch = {
  id: 'b1',
  name: 'Pune Batch 1',
  centre: { id: 'c1', name: 'Pune Centre', code: 'PUN' },
  district: { id: PUNE, name: 'Pune' },
  students: 30,
  size: 30,
  stages: { AUDITOR: 0, DIVISION: 30, COEP: 0, HEAD_OFFICE: 0, ADMIN: 0, APPROVED: 0 },
  rejected: 0,
  created_at: '2026-11-25T10:00:00Z',
  created_by: 'Program Auditor',
  updated_at: '2026-11-25T10:00:00Z',
  updated_by: 'Program Auditor',
};
const BATCH: Batch = {
  ...OLD,
  code: 'IPP-B-0007',
  start_date: '2026-12-01',
  end_date: '2027-03-01',
  delivery_mode: 'BLENDED',
  technology: { id: 'T03', code: 'T03', name: 'Web Design' },
  other_centre: 2,
};
const OLD_MEMBER: BatchMember = {
  id: 's1',
  name: 'Asha Kulkarni',
  email: 's1@example.com',
  mobile_number: '9000000000',
  registration_id: 'IPP-000001',
  register_id: null,
  district: 'Pune',
  category: 'Maratha',
  centre: 'Pune Centre',
  documents_verified: true,
  final_verified: false,
  approval: null,
};
const DETAIL: BatchDetail = {
  ...BATCH,
  members: [
    { ...OLD_MEMBER, centre_id: 'c1', technology: 'Data Analytics' },
    { ...OLD_MEMBER, id: 's2', name: 'Nikhil Deshpande', centre_id: 'c1', technology: null },
  ],
};

interface Opts {
  role?: TestRole;
  students?: Applicant[];
  centres?: CentreRow[];
  technologies?: (page: number) => Response;
  create?: (body: unknown) => Response;
  patch?: (body: unknown) => Response;
  batches?: Batch[];
  detail?: BatchDetail;
}
/* Technologies are centre-wise (GET /edp/options → centre_technologies): every test centre offers these. */
const CENTRE_TECHNOLOGIES = Object.fromEntries(['c1', 'c2', 'c3', 'c9'].map((c) => [c, ['T01', 'T02', 'T03', 'T04', 'T05', 'T06']]));
function mockApi(opts: Opts = {}) {
  const calls: { method: string; path: string; query: URLSearchParams; body?: unknown }[] = [];
  const students = opts.students ?? STUDENTS;
  const centres = opts.centres ?? CENTRES;
  const detail = opts.detail ?? DETAIL;
  /* GET /manage/centres?isActive=true gives the active ones only. */
  const active = (url: URL) => (url.searchParams.get('isActive') === 'true' ? centres.filter((x) => x.isActive) : centres);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://x');
    const path = url.pathname.replace(/^.*\/edp/, '');
    const method = init?.method ?? 'GET';
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const page = Number(url.searchParams.get('page') ?? 1);
    calls.push({ method, path, query: url.searchParams, body });
    if (path === '/manage/me') return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access(opts.role ?? CENTRE_ALL) } });
    if (path === '/manage/summary')
      return json(200, { data: { total: 3, counts: {}, stages: [], follow_ups: { NONE: 3, PENDING: 0, CALLED: 0, SECOND_CALL: 0, FORM_FILLED: 0 }, approvals: { BATCH: 3 } } });
    if (path === '/manage/filters') return json(200, { data: { districts: [], categories: [], centres: [], stages: [] } });
    if (path === '/manage/settings/batch-sizes')
      return json(200, { data: { centres: centres.map((c) => ({ centre_id: c.id, name: c.name, size: students.length })) } });
    if (path === '/manage/centres')
      return json(200, {
        data: active(url).slice((page - 1) * 100, page * 100),
        meta: { page, limit: 100, total: active(url).length, totalPages: Math.max(1, Math.ceil(active(url).length / 100)) },
      });
    if (path === '/options') return json(200, { data: { centre_technologies: CENTRE_TECHNOLOGIES } });
    if (path === '/manage/masters/TECHNOLOGY')
      return opts.technologies?.(page) ?? json(200, { data: TECHNOLOGIES, meta: { page, limit: 100, total: TECHNOLOGIES.length, totalPages: 1 } });
    if (path === '/manage/applicants') return json(200, { data: students, meta: { page: 1, limit: 25, total: students.length, totalPages: 1 } });
    if (path === '/manage/batches' && method === 'POST')
      return opts.create ? opts.create(body) : json(201, { data: { ...detail, name: (body as { name: string }).name, students: students.length } });
    if (path === '/manage/batches') {
      const items = opts.batches ?? [BATCH];
      return json(200, { data: items, meta: { page: 1, limit: 25, total: items.length, totalPages: 1, size: 30 } });
    }
    if (path === '/manage/batches/b1' && method === 'PATCH') return opts.patch ? opts.patch(body) : json(200, { data: detail });
    if (path === '/manage/batches/b1') return json(200, { data: detail });
    return json(404, { message: 'not mocked' });
  });
  return calls;
}
type Calls = ReturnType<typeof mockApi>;
const sent = (calls: Calls, method: string) => calls.filter((c) => c.method === method).map((c) => c.body);

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
const optionsOf = (select: HTMLElement) => [...(select as HTMLSelectElement).options].map((o) => o.text);
const row = (name: RegExp) => screen.getByRole('row', { name });

/* Ticks every student of the list and opens the dialog. */
async function openDialog() {
  renderAt('/manage');
  await screen.findByText(STUDENTS[0]!.name);
  const all = screen.getByRole('checkbox', { name: 'Select the students on this page for a batch (one district)' });
  await waitFor(() => expect(all).toBeEnabled());
  await userEvent.click(all);
  await userEvent.click(screen.getByRole('button', { name: /^Create batch/ }));
  return screen.getByRole('dialog');
}
const setDate = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
/* The name, as every batch needs one; the centre is the students' own (fixed). */
async function nameAndCentre(dialog: HTMLElement, centre = 'c1') {
  await userEvent.type(within(dialog).getByLabelText(/Batch name/), 'Pune Batch 1');
  await waitFor(() => expect(within(dialog).getByLabelText(/^Centre/)).toHaveValue(centre));
}
/* The date boxes of Create batch (both required: their labels end with "*"). */
const startBox = (dialog: HTMLElement) => within(dialog).getByLabelText(/^Start date/);
const endBox = (dialog: HTMLElement) => within(dialog).getByLabelText(/^End date/);
/* Both dates, as the user types them. */
function datesOf(dialog: HTMLElement, start = '2026-12-01', end = '2027-03-01') {
  setDate(startBox(dialog), start);
  setDate(endBox(dialog), end);
}

beforeEach(() => {
  localStorage.setItem('edp.manage.token', 'manage-token');
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Batch dates, delivery mode and technology (rules)', () => {
  it('three months later is the same day, or the last day of the month', () => {
    expect(plusMonths('2026-12-01', 3)).toBe('2027-03-01');
    expect(plusMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(plusMonths('2027-11-30', 3)).toBe('2028-02-29');
    expect(plusMonths('2026-01-31', 3)).toBe('2026-04-30');
    expect(plusMonths('2026-10-31', 3)).toBe('2027-01-31');
  });

  it('checks the dates only when they are given', () => {
    const plan = (start_date: string, end_date: string) => planIssues({ ...NO_PLAN, start_date, end_date });
    expect(plan('', '')).toEqual({});
    expect(plan('2026-12-01', '')).toEqual({});
    expect(plan('', '2027-03-01')).toEqual({});
    expect(plan('2026-12-01', '2026-12-02')).toEqual({});
    expect(plan('0026-12-01', '')).toEqual({ start_date: 'Enter a valid start date' });
    expect(plan('2026-02-30', '2026-03-01')).toEqual({ start_date: 'Enter a valid start date' });
    expect(plan('2026-12-01', '2026-12-01')).toEqual({ end_date: 'End date must be after the start date' });
    expect(plan('2026-12-01', '0027-03-01')).toEqual({ end_date: 'End date must be after the start date' });
    expect(plan('', '0027-03-01')).toEqual({ end_date: 'Enter a valid end date' });
    expect(plan('2026-12-01', '20270-03-01')).toEqual({ end_date: 'Enter a valid end date' });
    /* A date box only half filled in reads as empty. */
    expect(planIssues(NO_PLAN, { start_date: true, end_date: true })).toEqual({
      start_date: 'Enter a valid start date',
      end_date: 'Enter a valid end date',
    });
  });

  it('sends what is given for a new batch, and what changed of a saved one', () => {
    expect(JSON.parse(JSON.stringify(planBody(NO_PLAN)))).toEqual({});
    const plan = { start_date: '2026-12-01', end_date: '2027-03-01', delivery_mode: 'ONLINE', technology: 'T01' } as const;
    expect(planBody(plan)).toEqual(plan);
    expect(planChanges(plan, plan)).toEqual({});
    expect(planChanges(NO_PLAN, plan)).toEqual({ start_date: null, end_date: null, technology: null, delivery_mode: 'OFFLINE' });
  });

  it('reads the dates of a batch', () => {
    expect(batchDates(BATCH)).toBe('01/12/2026 – 01/03/2027');
    expect(batchDates({ ...BATCH, end_date: null })).toBe('From 01/12/2026');
    expect(batchDates({ ...BATCH, start_date: null })).toBe('Until 01/03/2027');
    expect(batchDates(OLD)).toBe('—');
  });

  it("warns of the students who chose another technology than the batch's, or none; not when an older API does not say", () => {
    const pick = (technology?: string | null) => ({ technology });
    const allowed = ' This is allowed: check that it is meant.';
    expect(otherTechnologyText([pick('Web Design'), pick(' web design ')], 'Web Design')).toBe('');
    expect(otherTechnologyText([pick('Web Design'), pick('Data Analytics'), pick('Data Analytics'), pick('Java')], 'Web Design')).toBe(
      `3 of 4 students chose another technology than Web Design: Data Analytics (2), Java (1).${allowed}`,
    );
    expect(otherTechnologyText([pick('Web Design'), pick(null)], 'Web Design')).toBe(`1 of 2 has no technology in the form.${allowed}`);
    expect(otherTechnologyText([pick('Java'), pick(null), pick(null)], 'Web Design')).toBe(
      `1 of 3 students chose another technology than Web Design: Java (1). 2 of 3 have no technology in the form.${allowed}`,
    );
    /* Not told (an older API), or no technology chosen for the batch yet: nothing to say. */
    expect(otherTechnologyText([pick(undefined)], 'Web Design')).toBe('');
    expect(otherTechnologyText([pick('Java')], null)).toBe('');
    expect(otherTechnologyText([], 'Web Design')).toBe('');
  });

  it('counts the students who chose another center: by its id, else by its name', () => {
    const centre = { id: 'c1', name: 'Pune Centre' };
    /* Of an older API: no centre ids. */
    const picks = STUDENTS.map((s) => toPick({ ...s, centre_id: undefined }));
    expect(choseOther(picks, centre)).toBe(1);
    /* By id when there is one. */
    expect(choseOther(addPicks(STUDENTS, [], { size: 3, sizes: { c1: 3 }, districtRequired: true }), centre)).toBe(0);
    expect(choseOther(picks, { id: 'c2', name: 'Baramati Centre' })).toBe(2);
    /* The same name in another district is another center; a student without a center chose none. */
    expect(choseOther([toPick(student('s1', 'A', { centre_id: 'c9' })), toPick(student('s2', 'B', { centre_id: 'c1', centre: 'Renamed' }))], centre)).toBe(1);
    expect(choseOther([toPick(student('s1', 'A', { centre: null }))], centre)).toBe(0);
  });
});

describe('Create batch: dates, delivery mode and technology', () => {
  it('offers the active technologies and the delivery modes; the mode is sent only when not offline', async () => {
    const calls = mockApi();
    const dialog = await openDialog();
    const mode = within(dialog).getByLabelText(/^Delivery mode/);
    expect(mode).toHaveValue('OFFLINE');
    expect(optionsOf(mode)).toEqual(['Offline (classroom)', 'Online', 'Blended']);
    const tech = within(dialog).getByLabelText(/^Technology/);
    await waitFor(() => expect(optionsOf(tech)).toEqual(['Select technology', 'Data Analytics (T01)', 'Web Design (T03)']));
    expect(Object.fromEntries(calls.find((c) => c.path === '/manage/masters/TECHNOLOGY')!.query)).toEqual({ page: '1', limit: '100', status: 'ACTIVE' });

    await nameAndCentre(dialog);
    datesOf(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(within(dialog).getByText('Please select a technology.')).toBeInTheDocument();
    expect(sent(calls, 'POST')).toEqual([]);
    await userEvent.selectOptions(tech, 'T01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(await screen.findByText(/Batch "Pune Batch 1" created with 3 students/)).toBeInTheDocument();
    expect(sent(calls, 'POST')).toEqual([
      { name: 'Pune Batch 1', centre_id: 'c1', ids: ['s1', 's2', 's3'], start_date: '2026-12-01', end_date: '2027-03-01', technology: 'T01' },
    ]);
  });

  it('requires both dates, empty at first and never filled in: the user types each', async () => {
    const calls = mockApi();
    const dialog = await openDialog();
    const start = startBox(dialog);
    const end = endBox(dialog);
    /* Marked required, and both empty. */
    expect(start).toHaveValue('');
    expect(end).toHaveValue('');
    expect(start).toBeRequired();
    expect(end).toBeRequired();
    expect(within(dialog).getByText('Start date')).toHaveTextContent('Start date *');
    expect(within(dialog).getByText('End date')).toHaveTextContent('End date *');
    /* A start date fills in nothing, however often it changes. */
    setDate(start, '2026-12-01');
    expect(end).toHaveValue('');
    setDate(start, '2026-12-15');
    expect(end).toHaveValue('');

    await nameAndCentre(dialog);
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Web Design (T03)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'T03');
    const create = within(dialog).getByRole('button', { name: 'Create batch' });
    /* Only the end date missing. */
    await userEvent.click(create);
    expect(end).toHaveAccessibleDescription('End date is required');
    expect(end).toHaveAttribute('aria-invalid', 'true');
    expect(start).not.toHaveAccessibleDescription();
    expect(sent(calls, 'POST')).toEqual([]);
    /* Only the start date missing. */
    setDate(start, '');
    setDate(end, '2027-02-28');
    await userEvent.click(create);
    expect(start).toHaveAccessibleDescription('Start date is required');
    expect(end).not.toHaveAccessibleDescription();
    expect(sent(calls, 'POST')).toEqual([]);
    /* Both missing. */
    setDate(end, '');
    await userEvent.click(create);
    expect(start).toHaveAccessibleDescription('Start date is required');
    expect(end).toHaveAccessibleDescription('End date is required');
    expect(sent(calls, 'POST')).toEqual([]);

    datesOf(dialog, '2026-11-30', '2027-02-28');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Delivery mode/), 'BLENDED');
    await userEvent.click(create);
    await screen.findByText(/Batch "Pune Batch 1" created/);
    expect(sent(calls, 'POST')).toEqual([
      {
        name: 'Pune Batch 1',
        centre_id: 'c1',
        ids: ['s1', 's2', 's3'],
        start_date: '2026-11-30',
        end_date: '2027-02-28',
        delivery_mode: 'BLENDED',
        technology: 'T03',
      },
    ]);
  });

  it.each([
    ['both past', '2020-01-06', '2020-04-06'],
    ['both far ahead', '2099-01-05', '2099-04-05'],
  ])('takes any dates, no day of the calendar closed: %s', async (_, from, to) => {
    const calls = mockApi();
    const dialog = await openDialog();
    for (const box of [startBox(dialog), endBox(dialog)]) {
      expect(box).not.toHaveAttribute('min');
      expect(box).not.toHaveAttribute('max');
    }
    await nameAndCentre(dialog);
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Web Design (T03)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'T03');
    datesOf(dialog, from, to);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    await screen.findByText(/Batch "Pune Batch 1" created/);
    expect(sent(calls, 'POST')).toMatchObject([{ start_date: from, end_date: to }]);
  });

  it('checks the dates before anything is sent', async () => {
    const calls = mockApi();
    const dialog = await openDialog();
    await nameAndCentre(dialog);
    const start = startBox(dialog);
    const end = endBox(dialog);
    const create = within(dialog).getByRole('button', { name: 'Create batch' });
    setDate(start, '0026-12-01');
    setDate(end, '2027-03-01');
    await userEvent.click(create);
    expect(within(dialog).getByText('Enter a valid start date')).toBeInTheDocument();
    expect(start).toHaveAccessibleDescription('Enter a valid start date');
    setDate(start, '2026-12-01');
    setDate(end, '2026-12-01');
    await userEvent.click(create);
    expect(within(dialog).queryByText('Enter a valid start date')).not.toBeInTheDocument();
    expect(within(dialog).getByText('End date must be after the start date')).toBeInTheDocument();
    expect(end).toHaveAttribute('aria-invalid', 'true');
    expect(sent(calls, 'POST')).toEqual([]);
    /* Neither date may be left empty. */
    setDate(start, '');
    setDate(end, '');
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'T01');
    await userEvent.click(create);
    expect(within(dialog).getByText('Start date is required')).toBeInTheDocument();
    expect(within(dialog).getByText('End date is required')).toBeInTheDocument();
    expect(sent(calls, 'POST')).toEqual([]);
    datesOf(dialog, '2026-12-01', '2026-12-02');
    await userEvent.click(create);
    await screen.findByText(/Batch "Pune Batch 1" created/);
    expect(sent(calls, 'POST')).toHaveLength(1);
  });

  it('shows what the API refuses at each field', async () => {
    const details = [
      { field: 'body.name', message: 'A batch with this name already exists' },
      { field: 'body.start_date', message: 'Start date is not a real date' },
      { field: 'body.end_date', message: 'The batch is too short' },
      { field: 'body.delivery_mode', message: 'Choose a delivery mode' },
      { field: 'body.technology', message: 'Choose a technology of the Technology master' },
    ];
    let answer = json(422, { message: 'Validation failed', error: { code: 'VALIDATION_ERROR', details } });
    mockApi({ create: () => answer });
    const dialog = await openDialog();
    await nameAndCentre(dialog);
    datesOf(dialog);
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'Data Analytics (T01)' })).toBeInTheDocument());
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Technology/), 'T01');
    const create = within(dialog).getByRole('button', { name: 'Create batch' });
    await userEvent.click(create);
    expect(await within(dialog).findByText('Please correct the highlighted fields.')).toBeInTheDocument();
    for (const [label, d] of [/Batch name/, /^Start date/, /^End date/, /^Delivery mode/, /^Technology/].map((l, i) => [l, details[i]!] as const))
      expect(within(dialog).getByLabelText(label)).toHaveAccessibleDescription(d.message);

    /* The name is taken: said at the field and on top. */
    answer = json(409, {
      message: 'A batch with this name already exists. Choose another name.',
      error: { code: 'CONFLICT', details: [{ field: 'body.name', message: 'Choose another name' }] },
    });
    await userEvent.click(create);
    expect(await within(dialog).findByText('A batch with this name already exists. Choose another name.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Batch name/)).toHaveAccessibleDescription('Choose another name');
    expect(startBox(dialog)).not.toHaveAccessibleDescription();
  });

  it('makes the batch at the students’ own centre, which cannot be changed', async () => {
    mockApi();
    const dialog = await openDialog();
    const centre = within(dialog).getByLabelText(/^Centre/);
    await waitFor(() => expect(centre).toHaveValue('c1'));
    expect(centre).toBeDisabled();
    expect(optionsOf(centre)).toEqual(['', 'Pune Centre (PUN) – Pune']);
    expect(centre).toHaveAccessibleDescription('The centre of the selected students.');
    /* Every student is of this centre. */
    expect(within(dialog).queryByText(/chose another center/)).not.toBeInTheDocument();
  });

  it('says so when the students’ centre is not active', async () => {
    mockApi({ centres: [{ ...CENTRES[0]!, isActive: false }, CENTRES[1]!] });
    const dialog = await openDialog();
    const centre = within(dialog).getByLabelText(/^Centre/);
    await waitFor(() => expect(optionsOf(centre)).toEqual(['The centre is inactive or unknown']));
  });

  it('finds the students’ centre among every active center, however many there are', async () => {
    const centres = Array.from({ length: 205 }, (_x, i) => ({ ...CENTRES[0]!, id: `c${i + 1}`, name: `Centre ${i + 1}`, code: `C${i + 1}`, isActive: i !== 203 }));
    const calls = mockApi({ centres, students: STUDENTS.map((s) => ({ ...s, centre_id: 'c205', centre: 'Centre 205' })) });
    const dialog = await openDialog();
    await waitFor(() => expect(within(dialog).getByLabelText(/^Centre/)).toHaveValue('c205'));
    expect(optionsOf(within(dialog).getByLabelText(/^Centre/))).toEqual(['', 'Centre 205 (C205) – Pune']);
    expect(calls.filter((c) => c.path === '/manage/centres').map((c) => Object.fromEntries(c.query))).toEqual(
      ['1', '2', '3'].map((page) => ({ page, limit: '100', isActive: 'true', sortBy: 'name', sortOrder: 'ASC' })),
    );
  });

  it('does not create a batch when the technologies cannot be loaded', async () => {
    const calls = mockApi({ technologies: () => json(500, { message: 'Server error' }) });
    const dialog = await openDialog();
    expect(await within(dialog).findByText('Could not load the technologies.')).toBeInTheDocument();
    expect(optionsOf(within(dialog).getByLabelText(/^Technology/))).toEqual(['Select technology']);
    await nameAndCentre(dialog);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create batch' }));
    expect(within(dialog).getByText('Please select a technology.')).toBeInTheDocument();
    expect(sent(calls, 'POST')).toHaveLength(0);
  });
});

describe('Batches: code, dates, delivery mode and technology', () => {
  it('shows the code under the name and the delivery mode in the list, no dates', async () => {
    const online: Batch = { ...BATCH, id: 'b2', name: 'Pune Batch 2', code: 'IPP-B-0008', end_date: null, delivery_mode: 'ONLINE' };
    mockApi({ batches: [BATCH, online, { ...OLD, id: 'b3', name: 'Old Batch' }] });
    renderAt('/manage/batches');
    const cells = (r: HTMLElement) => within(r).getAllByRole('cell').map((c) => c.textContent);
    expect(cells(await screen.findByRole('row', { name: /Pune Batch 1/ })).slice(1, 13)).toEqual([
      'Pune Batch 1IPP-B-0007',
      'Pune',
      'Pune CentrePUN',
      /* Capacity (an older answer: the size it was made with), students; remaining, approval status and status: absent. */
      '30',
      '30',
      '—',
      '—',
      '—',
      'Divisional Officer 30',
      /* Batch status: absent from this (older) answer. */
      '—',
      '—',
      'Blended',
    ]);
    expect(cells(row(/Pune Batch 2/)).slice(12, 13)).toEqual(['Online']);
    /* An older API leaves them out. */
    const old = cells(row(/Old Batch/));
    expect(old[1]).toBe('Old Batch');
    expect(old.slice(12, 13)).toEqual(['—']);
  });

  it('shows them on the batch page, with the technology each student chose', async () => {
    mockApi();
    renderAt('/manage/batches/b1');
    expect(await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' })).toBeInTheDocument();
    const line = screen.getByText('IPP-B-0007').closest('p')!;
    expect(line).toHaveTextContent(
      'Code: IPP-B-0007 · Delivery mode: Blended · Technology: Web Design (T03) · 2 of 30 students chose another center',
    );
    const technologyOf = (name: RegExp) => within(row(name)).getByText('Technology').nextElementSibling!.textContent;
    expect(technologyOf(/Asha Kulkarni/)).toBe('Data Analytics');
    expect(technologyOf(/Nikhil Deshpande/)).toBe('—');
  });

  it('an admin changes them; only what changed is sent, null clears', async () => {
    const calls = mockApi({
      patch: (body) => {
        const { technology: code, ...rest } = body as { technology?: string | null };
        return json(200, { data: { ...DETAIL, ...rest, ...(code === null ? { technology: null } : {}), updated_at: '2026-11-25T11:00:00Z' } });
      },
    });
    renderAt('/manage/batches/b1');
    const start = await screen.findByLabelText('Start date');
    const end = screen.getByLabelText('End date');
    expect(start).toHaveValue('2026-12-01');
    expect(end).toHaveValue('2027-03-01');
    expect(screen.getByLabelText(/^Delivery mode/)).toHaveValue('BLENDED');
    expect(screen.getByLabelText(/^Technology/)).toHaveValue('T03');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Nothing to save: the name and centre are unchanged.')).toBeInTheDocument();

    setDate(end, '2026-11-01');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('End date must be after the start date')).toBeInTheDocument();
    setDate(start, '0026-12-01');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Enter a valid start date')).toBeInTheDocument();
    expect(sent(calls, 'PATCH')).toEqual([]);

    /* A saved end date does not follow the start date. */
    setDate(end, '2027-03-01');
    setDate(start, '2026-12-08');
    expect(end).toHaveValue('2027-03-01');
    await userEvent.selectOptions(screen.getByLabelText(/^Delivery mode/), 'OFFLINE');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('Batch details saved.')).toBeInTheDocument();
    expect(screen.getByLabelText('Start date')).toHaveValue('2026-12-08');

    setDate(screen.getByLabelText('End date'), '');
    setDate(screen.getByLabelText('Start date'), '');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(sent(calls, 'PATCH')).toHaveLength(2));
    expect(sent(calls, 'PATCH')).toEqual([
      { start_date: '2026-12-08', delivery_mode: 'OFFLINE' },
      { start_date: null, end_date: null },
    ]);
  });

  const RUN = { ready: false, ready_reason: null, started_at: null, started_by: null, ended_at: null, ended_by: null };

  it('once an officer has approved students of it, the details cannot be changed', async () => {
    const calls = mockApi({ detail: { ...DETAIL, details_locked: true, run: { ...RUN, status: 'NOT_STARTED' } } });
    renderAt('/manage/batches/b1');
    expect(await screen.findByText('An officer has approved students of this batch: its details can no longer be changed. It can still be started.')).toBeInTheDocument();
    for (const field of [screen.getByLabelText(/Batch name/), screen.getByLabelText('Start date'), screen.getByLabelText('End date'), screen.getByLabelText(/^Delivery mode/), screen.getByLabelText(/^Technology/)])
      expect(field).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save details' })).not.toBeInTheDocument();
    expect(sent(calls, 'PATCH')).toEqual([]);
    /* Made and last changed by the same person: the name is told once. */
    expect(document.body).toHaveTextContent('Created by Program Auditor');
    expect(document.body).not.toHaveTextContent('Program Auditor by Program Auditor');
    expect(document.body).not.toHaveTextContent('Last updated by');
  });

  it('a started batch does not say it can still be started; a change by someone else is told', async () => {
    mockApi({
      detail: {
        ...DETAIL,
        details_locked: true,
        updated_by: 'Head Auditor',
        run: { ...RUN, status: 'ONGOING', started_at: '2026-12-14T09:00:00Z', started_by: 'Program Auditor' },
      },
    });
    renderAt('/manage/batches/b1');
    expect(await screen.findByText('An officer has approved students of this batch: its details can no longer be changed.')).toBeInTheDocument();
    expect(screen.queryByText(/It can still be started/)).not.toBeInTheDocument();
    expect(document.body).toHaveTextContent('Created by Program Auditor · Last updated by Head Auditor');
  });

  it('shows what the API refuses at the fields of the batch page', async () => {
    mockApi({
      patch: () =>
        json(422, {
          message: 'Validation failed',
          error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.technology', message: 'Technology not found or inactive' }] },
        }),
    });
    renderAt('/manage/batches/b1');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Data Analytics (T01)' })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText(/^Technology/), 'T01');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText('Please correct the highlighted fields.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Technology/)).toHaveAccessibleDescription('Technology not found or inactive');
  });

  it('requires an active replacement for an inactive batch technology', async () => {
    mockApi({ detail: { ...DETAIL, technology: { id: 'T09', code: 'T09', name: 'Old Track' } } });
    renderAt('/manage/batches/b1');
    const tech = await screen.findByLabelText(/^Technology/);
    await waitFor(() =>
      expect(optionsOf(tech)).toEqual(['Select technology', 'Data Analytics (T01)', 'Web Design (T03)']),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Please select a technology.')).toBeInTheDocument();
  });

  it('does not break when an older API leaves everything out', async () => {
    const calls = mockApi({ detail: { ...OLD, members: [OLD_MEMBER] }, patch: () => json(200, { data: { ...OLD, name: 'Pune Batch One', members: [OLD_MEMBER] } }) });
    renderAt('/manage/batches/b1');
    expect(await screen.findByRole('heading', { name: 'Batch Details - Pune Batch 1' })).toBeInTheDocument();
    expect(screen.getByText(/^Code:/)).toHaveTextContent('Code: — · Delivery mode: — · Technology: —');
    expect(screen.queryByText(/chose another center/)).not.toBeInTheDocument();
    expect(within(row(/Asha Kulkarni/)).getByText('Technology').nextElementSibling).toHaveTextContent('—');
    expect(screen.getByLabelText('Start date')).toHaveValue('');
    /* Batch details (unlike Create batch): the dates are optional, and a start date fills in an empty end date. */
    expect(screen.getByLabelText('Start date')).not.toBeRequired();
    setDate(screen.getByLabelText('Start date'), '2026-12-01');
    expect(screen.getByLabelText('End date')).toHaveValue('2027-03-01');
    expect(screen.getByLabelText(/^Delivery mode/)).toHaveValue('OFFLINE');
    expect(screen.getByLabelText(/^Technology/)).toHaveValue('');
    const name = screen.getByLabelText(/Batch name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Pune Batch One');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(screen.getByText('Please select a technology.')).toBeInTheDocument();
    expect(sent(calls, 'PATCH')).toEqual([]);
  });

  it('offers every active center on the batch page too', async () => {
    const centres = Array.from({ length: 101 }, (_x, i) => ({ ...CENTRES[0]!, id: `c${i + 1}`, name: `Centre ${i + 1}`, code: `C${i + 1}` }));
    mockApi({ centres });
    renderAt('/manage/batches/b1');
    await waitFor(() => expect(screen.getByRole('option', { name: /Centre 101/ })).toBeInTheDocument());
    expect(optionsOf(screen.getByLabelText(/^Centre/))).toHaveLength(101);
  });

  it('a view-only account sees them without the form, and no technologies are asked', async () => {
    const calls = mockApi({ role: 'VIEWER' });
    renderAt('/manage/batches/b1');
    expect(await screen.findByText('IPP-B-0007')).toBeInTheDocument();
    expect(screen.queryByLabelText('Start date')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save details' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === '/manage/masters/TECHNOLOGY')).toBe(false);
  });
});
