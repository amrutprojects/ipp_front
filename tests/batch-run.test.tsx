import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BatchRunCell, BatchRunHistory, programToday, startDateIssues, startDates } from '../src/pages/manage/BatchRun';
import { plusMonths } from '../src/pages/manage/batchPlan';
import type { Batch, BatchDetail, BatchMember, BatchRun } from '../src/types';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/* A day so many days after another (YYYY-MM-DD). */
const plusDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const NOT_STARTED: BatchRun = { status: 'NOT_STARTED', ready: true, started_at: null, started_by: null, ended_at: null, ended_by: null };
const batchOf = (run: BatchRun, over: Partial<Batch> = {}): Batch => ({
  id: 'b1',
  code: 'IPP-B-0001',
  name: 'Nashik Batch 1',
  start_date: '2026-12-01',
  end_date: '2027-02-28',
  centre: { id: 'c1', name: 'Nashik Center', code: 'NC-1' },
  district: { id: 'd1', name: 'Nashik' },
  students: 2,
  size: 2,
  stages: { AUDITOR: 0, DIVISION: 0, COEP: 0, HEAD_OFFICE: 0, ADMIN: 0, APPROVED: 2 },
  rejected: 0,
  created_at: '2026-11-26T04:15:00Z',
  created_by: 'Auditor',
  updated_at: '2026-11-26T04:15:00Z',
  updated_by: 'Auditor',
  run,
  ...over,
});
const member = (name: string, final: boolean): BatchMember => ({
  id: name,
  name,
  email: `${name}@example.test`,
  mobile_number: '9000000000',
  registration_id: `IPP-${name}`,
  register_id: null,
  district: 'Nashik',
  category: null,
  centre: 'Nashik Center',
  documents_verified: true,
  final_verified: final,
  approval: null,
});

function mockApi(answer: (url: string, body: unknown) => Response) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    if (method === 'GET' && url.endsWith('/manage/batches/b1')) {
      const detail: BatchDetail = { ...batchOf(NOT_STARTED), members: [member('Asha', true), member('Ravi', true)] };
      return json(200, { data: detail });
    }
    return answer(url, body);
  });
  return calls;
}

beforeEach(() => localStorage.setItem('edp.manage.token', 'manage-token'));
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('batch status (Batches, a batch page)', () => {
  it('is Not started while some students are not final approved: Start is disabled, with why', () => {
    render(
      <BatchRunCell
        batch={batchOf(
          { ...NOT_STARTED, ready: false },
          { stages: { AUDITOR: 0, DIVISION: 1, COEP: 0, HEAD_OFFICE: 0, ADMIN: 0, APPROVED: 1 } },
        )}
        canEdit
        onChanged={() => {}}
      />,
    );
    expect(screen.getByText('Not started')).toBeInTheDocument();
    expect(screen.getByText('Starts once all 2 students are final approved (1 now)')).toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Start batch' });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription('Starts once all 2 students are final approved (1 now)');
  });

  it('says why it cannot start (run.ready_reason) beside the disabled Start; a viewer sees why without a button', () => {
    const why = 'This batch contains 29 out of 30 candidates. Add 1 more candidate before starting it.';
    const batch = batchOf({ ...NOT_STARTED, ready: false, ready_reason: why });
    const { rerender } = render(<BatchRunCell batch={batch} canEdit onChanged={() => {}} />);
    expect(screen.getByText('Not started')).toBeInTheDocument();
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(screen.queryByText(/Starts once all/)).toBeNull();
    const start = screen.getByRole('button', { name: 'Start batch' });
    expect(start).toBeDisabled();
    expect(start).toHaveAttribute('title', why);
    expect(start).toHaveAccessibleDescription(why);
    rerender(<BatchRunCell batch={batch} canEdit={false} onChanged={() => {}} />);
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is Ready to start once all are final approved, with no dates; a viewer gets no button', () => {
    const { rerender } = render(<BatchRunCell batch={batchOf(NOT_STARTED)} canEdit onChanged={() => {}} />);
    expect(screen.getByText('Ready to start')).toBeInTheDocument();
    expect(screen.getByText('Every student is final approved: the batch can start.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start batch' })).toBeEnabled();
    rerender(<BatchRunCell batch={batchOf(NOT_STARTED)} canEdit={false} onChanged={() => {}} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is Ongoing with when it started, and Ended with both', () => {
    const started = { started_at: '2026-11-28T04:30:00Z', started_by: 'Program Auditor' };
    const { rerender } = render(
      <BatchRunCell batch={batchOf({ ...NOT_STARTED, status: 'ONGOING', ...started })} canEdit onChanged={() => {}} />,
    );
    expect(screen.getByText('Ongoing')).toBeInTheDocument();
    expect(screen.getByText('Started · Program Auditor')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End batch' })).toBeInTheDocument();
    rerender(
      <BatchRunCell
        batch={batchOf({ ...NOT_STARTED, status: 'ENDED', ...started, ended_at: '2027-02-28T11:30:00Z', ended_by: 'Program Auditor' })}
        canEdit
        onChanged={() => {}}
      />,
    );
    expect(screen.getByText('Ended')).toBeInTheDocument();
    expect(screen.getByText('Ended · Program Auditor')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('starting a batch', () => {
  it('asks "are you sure" with the students and their status; No goes back', async () => {
    mockApi(() => json(404, {}));
    render(<BatchRunCell batch={batchOf(NOT_STARTED)} canEdit onChanged={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start batch' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Start batch IPP-B-0001?' });
    expect(within(dialog).getByText(/Are you sure you want to start/)).toBeInTheDocument();
    expect(await within(dialog).findByRole('cell', { name: 'Asha' })).toBeInTheDocument();
    expect(within(dialog).getAllByText('Final approved')).toHaveLength(2);
    await userEvent.click(within(dialog).getByRole('button', { name: 'No' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('then asks the e-mail, password and the batch’s start and end dates (no time): a past saved start date is told at once and must be changed; a wrong password is shown; it starts', async () => {
    let wrong = true;
    const calls = mockApi(() =>
      wrong
        ? json(422, {
            message: 'Validation failed',
            error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.password', message: 'The email or password is not right.' }] },
          })
        : json(200, {
            data: { ...batchOf({ ...NOT_STARTED, status: 'ONGOING', started_at: '2026-11-28T04:30:00Z' }), members: [], runs: [] },
          }),
    );
    const onChanged = vi.fn();
    /* Its saved dates: 1 December 2026 – 28 February 2027 (the start is past). */
    render(<BatchRunCell batch={batchOf(NOT_STARTED)} canEdit onChanged={onChanged} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start batch' }));
    await screen.findByRole('cell', { name: 'Asha' });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    expect(screen.getByRole('alertdialog', { name: 'Start batch: please confirm' })).toBeInTheDocument();

    const dialog = () => screen.getByRole('alertdialog');
    /* Days only, the batch's own as saved; the past start date is told at once. */
    expect(screen.queryByLabelText(/date and time/)).toBeNull();
    const today = programToday();
    const from = screen.getByLabelText(/^Start date/) as HTMLInputElement;
    const to = screen.getByLabelText(/^End date/) as HTMLInputElement;
    expect([from.type, to.type]).toEqual(['date', 'date']);
    expect([from.value, to.value]).toEqual(['2026-12-01', '2027-02-28']);
    expect(from.min).toBe(today);
    expect(from).toHaveAccessibleDescription('The start date cannot be before today: choose today or a later date.');
    expect(from).toHaveAttribute('aria-invalid', 'true');

    /* Nothing is sent without the e-mail, the password and a start date of today or later. */
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Start batch' }));
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/^Email/), 'auditor@example.test');
    await userEvent.type(screen.getByLabelText(/^Password/), 'wrong');
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Start batch' }));
    expect(from).toHaveAccessibleDescription('The start date cannot be before today: choose today or a later date.');
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);

    /* A later start date: fine; the saved end date stays as it is. */
    const later = plusDays(today, 7);
    fireEvent.change(from, { target: { value: later } });
    expect(from).toHaveAccessibleDescription('As set for this batch; you can change it. Today or a later date.');
    expect(to.value).toBe('2027-02-28');
    fireEvent.change(to, { target: { value: later } });
    expect(to).toHaveAccessibleDescription('End date must be after the start date');
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Start batch' }));
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
    const until = plusDays(today, 100);
    fireEvent.change(to, { target: { value: until } });
    expect(to).toHaveAccessibleDescription('As set for this batch; you can change it. After the start date.');

    await userEvent.click(within(dialog()).getByRole('button', { name: 'Start batch' }));
    expect(await screen.findByText('The email or password is not right.')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/^Password/) as HTMLInputElement).value).toBe('');

    wrong = false;
    await userEvent.type(screen.getByLabelText(/^Password/), 'Right-Pass1');
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Start batch' }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const sent = calls.filter((c) => c.method === 'POST');
    expect(sent.map((c) => c.url.replace(/^.*\/manage/, '/manage'))).toEqual(['/manage/batches/b1/start', '/manage/batches/b1/start']);
    expect(sent[1]!.body).toEqual({
      email: 'auditor@example.test',
      password: 'Right-Pass1',
      start_date: later,
      end_date: until,
    });
  });

  it('sends the batch’s saved dates as they are when its start is today or later', async () => {
    const calls = mockApi(() => json(200, { data: { ...batchOf({ ...NOT_STARTED, status: 'ONGOING' }), members: [], runs: [] } }));
    const [from, to] = [plusDays(programToday(), 5), plusDays(programToday(), 95)];
    const onChanged = vi.fn();
    render(<BatchRunCell batch={batchOf(NOT_STARTED, { start_date: from, end_date: to })} canEdit onChanged={onChanged} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start batch' }));
    await screen.findByRole('cell', { name: 'Asha' });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    expect([(screen.getByLabelText(/^Start date/) as HTMLInputElement).value, (screen.getByLabelText(/^End date/) as HTMLInputElement).value]).toEqual([from, to]);
    expect(screen.getByLabelText(/^Start date/)).toHaveAccessibleDescription('As set for this batch; you can change it. Today or a later date.');
    await userEvent.type(screen.getByLabelText(/^Email/), 'auditor@example.test');
    await userEvent.type(screen.getByLabelText(/^Password/), 'Right-Pass1');
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Start batch' }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      email: 'auditor@example.test',
      password: 'Right-Pass1',
      start_date: from,
      end_date: to,
    });
  });

  it('a batch without dates: today and three months on, the end following the start until it is typed', async () => {
    mockApi(() => json(404, {}));
    render(<BatchRunCell batch={batchOf(NOT_STARTED, { start_date: null, end_date: null })} canEdit onChanged={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start batch' }));
    await screen.findByRole('cell', { name: 'Asha' });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    const today = programToday();
    const from = screen.getByLabelText(/^Start date/) as HTMLInputElement;
    const to = screen.getByLabelText(/^End date/) as HTMLInputElement;
    expect([from.value, to.value]).toEqual([today, plusMonths(today, 3)]);
    expect(from).toHaveAccessibleDescription('Not set for this batch: today is filled in.');
    expect(to).toHaveAccessibleDescription('Not set for this batch: three months after the start date is filled in.');
    const later = plusDays(today, 10);
    fireEvent.change(from, { target: { value: later } });
    expect(to.value).toBe(plusMonths(later, 3));
    const until = plusDays(today, 200);
    fireEvent.change(to, { target: { value: until } });
    fireEvent.change(from, { target: { value: plusDays(today, 11) } });
    expect(to.value).toBe(until);
  });

  it('opens with the batch’s own dates, as saved, also a past start date', () => {
    expect(startDates({ start_date: '2026-12-20', end_date: '2027-03-20' }, '2026-12-14')).toEqual({
      from: '2026-12-20',
      to: '2027-03-20',
      savedFrom: true,
      savedTo: true,
    });
    expect(startDates({ start_date: '2026-12-01', end_date: '2027-03-01' }, '2026-12-14')).toMatchObject({ from: '2026-12-01', to: '2027-03-01' });
    /* One it does not have: today for the start, three months after the start for the end. */
    expect(startDates({ start_date: '2026-12-14', end_date: null }, '2026-12-14')).toEqual({
      from: '2026-12-14',
      to: '2027-03-14',
      savedFrom: true,
      savedTo: false,
    });
    expect(startDates({ start_date: null, end_date: '2027-01-31' }, '2026-12-14')).toEqual({
      from: '2026-12-14',
      to: '2027-01-31',
      savedFrom: false,
      savedTo: true,
    });
    expect(startDates({ start_date: null, end_date: null }, '2026-11-30')).toEqual({
      from: '2026-11-30',
      to: '2027-02-28',
      savedFrom: false,
      savedTo: false,
    });
  });

  it('checks the start and end dates as the API does', () => {
    const today = '2026-12-14';
    expect(startDateIssues('2026-12-14', '2026-12-15', today)).toEqual({});
    expect(startDateIssues('2027-01-05', '2027-04-05', today)).toEqual({});
    expect(startDateIssues('2026-12-13', '2027-03-13', today)).toEqual({
      start_date: 'The start date cannot be before today: choose today or a later date.',
    });
    expect(startDateIssues('2026-12-20', '2026-12-20', today)).toEqual({ end_date: 'End date must be after the start date' });
    expect(startDateIssues('', '', today)).toEqual({ start_date: 'Start date is required', end_date: 'End date is required' });
    expect(startDateIssues('2026-02-30', '0026-01-01', today)).toEqual({ start_date: 'Enter a valid start date', end_date: 'Enter a valid end date' });
  });

  it('leaves the e-mail and password to be typed: nothing fills them in', async () => {
    mockApi(() => json(404, {}));
    render(<BatchRunCell batch={batchOf(NOT_STARTED)} canEdit onChanged={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Start batch' }));
    await screen.findByRole('cell', { name: 'Asha' });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    const email = screen.getByLabelText(/^Email/) as HTMLInputElement;
    const password = screen.getByLabelText(/^Password/) as HTMLInputElement;
    /* Empty, not a saved login, and read-only until the user goes into them (no browser fills a read-only field). */
    expect([email.value, password.value]).toEqual(['', '']);
    expect([email.autocomplete, password.autocomplete]).toEqual(['off', 'new-password']);
    expect([email.readOnly, password.readOnly]).toEqual([true, true]);
    expect(document.activeElement).not.toBe(email);
    await userEvent.type(email, 'auditor@example.test');
    await userEvent.type(password, 'Typed-Pass1');
    expect([email.value, password.value]).toEqual(['auditor@example.test', 'Typed-Pass1']);
  });

  it('ends an ongoing batch the same way', async () => {
    const calls = mockApi(() => json(200, { data: { ...batchOf({ ...NOT_STARTED, status: 'ENDED' }), members: [], runs: [] } }));
    const onChanged = vi.fn();
    render(
      <BatchRunCell
        batch={batchOf({ ...NOT_STARTED, status: 'ONGOING', started_at: '2026-11-28T04:30:00Z' })}
        canEdit
        onChanged={onChanged}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'End batch' }));
    expect(screen.getByRole('alertdialog', { name: 'End batch IPP-B-0001?' })).toBeInTheDocument();
    await screen.findByRole('cell', { name: 'Asha' });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    await userEvent.type(screen.getByLabelText(/^Email/), 'auditor@example.test');
    await userEvent.type(screen.getByLabelText(/^Password/), 'Right-Pass1');
    expect(screen.getByLabelText(/^End date and time/)).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End batch' }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls.find((c) => c.method === 'POST')!.url).toMatch(/\/manage\/batches\/b1\/end$/);
  });
});

describe('start and end history', () => {
  it('lists every start and end with its date and time and who gave it', () => {
    render(
      <BatchRunHistory
        runs={[
          { action: 'START', at: '2026-11-28T04:30:00Z', by: 'Program Auditor', recorded_at: '2026-11-28T04:31:00Z' },
          { action: 'END', at: '2027-02-28T11:30:00Z', by: 'Program Auditor', recorded_at: '2027-02-28T11:31:00Z' },
        ]}
      />,
    );
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual(['Batch started', 'Batch ended']);
    expect(rows.every((r) => r.textContent?.includes('Program Auditor'))).toBe(true);
  });

  it('says when the batch has not started yet', () => {
    render(<BatchRunHistory runs={[]} />);
    expect(screen.getByText('Not started yet.')).toBeInTheDocument();
  });
});
