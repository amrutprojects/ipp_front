import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BatchRunCell, BatchRunHistory, endDay, EXECUTION_LABEL, endDayIssue, programToday, startDateIssues, startDates } from '../src/pages/manage/BatchRun';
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
  it('is Batch Created while some students are not final approved: Start is disabled, with why', () => {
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
    expect(screen.getByText('Batch Created')).toBeInTheDocument();
    expect(screen.getByText('Starts once all 2 students are final approved (1 now)')).toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Start batch' });
    expect(start).toBeDisabled();
    expect(start).toHaveAccessibleDescription('Starts once all 2 students are final approved (1 now)');
  });

  it('says why it cannot start (run.ready_reason) beside the disabled Start; a viewer sees why without a button', () => {
    const why = 'This batch contains 29 out of 30 candidates. Add 1 more candidate before starting it.';
    const batch = batchOf({ ...NOT_STARTED, ready: false, ready_reason: why });
    const { rerender } = render(<BatchRunCell batch={batch} canEdit onChanged={() => {}} />);
    expect(screen.getByText('Batch Created')).toBeInTheDocument();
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

  it('is Ready to Start once all are final approved, with no dates; a viewer gets no button', () => {
    const { rerender } = render(<BatchRunCell batch={batchOf(NOT_STARTED)} canEdit onChanged={() => {}} />);
    expect(screen.getByText('Ready to Start')).toBeInTheDocument();
    expect(screen.getByText('Every student is final approved: the batch can start.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start batch' })).toBeEnabled();
    rerender(<BatchRunCell batch={batchOf(NOT_STARTED)} canEdit={false} onChanged={() => {}} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is Batch Ongoing with when it started, and Batch Ended with both (from an older API without its execution status)', () => {
    const started = { started_at: '2026-11-28T04:30:00Z', started_by: 'Program Auditor' };
    const { rerender } = render(
      <BatchRunCell batch={batchOf({ ...NOT_STARTED, status: 'ONGOING', ...started })} canEdit onChanged={() => {}} />,
    );
    expect(screen.getByText('Batch Ongoing')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026 to 28/02/2027')).toBeInTheDocument();
    expect(screen.getByText('Started · Program Auditor')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End batch' })).toBeInTheDocument();
    rerender(
      <BatchRunCell
        batch={batchOf({ ...NOT_STARTED, status: 'ENDED', ...started, ended_at: '2027-02-28T11:30:00Z', ended_by: 'Program Auditor' })}
        canEdit
        onChanged={() => {}}
      />,
    );
    expect(screen.getByText('Batch Ended')).toBeInTheDocument();
    expect(screen.getByText('Ended · Program Auditor')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Batch Execution Status (from the API, by the batch dates)', () => {
  const started = { started_at: '2026-11-28T04:30:00Z', started_by: 'Program Auditor' };
  const cell = (run: Partial<BatchRun>, over: Partial<Batch> = {}) =>
    render(<BatchRunCell batch={batchOf({ ...NOT_STARTED, ...run }, over)} canEdit={false} onChanged={() => {}} />);

  it('names each status with the dates behind it', () => {
    const created = { created_at: '2026-11-20T06:00:00Z' };
    cell({ ready: false, execution: 'NOT_STARTED' }, created);
    expect(screen.getByText('Batch Created')).toHaveClass('run-NOT_STARTED');
    expect(screen.getByText('Created 20/11/2026')).toBeInTheDocument();
    cleanup();
    cell({ execution: 'READY' }, created);
    expect(screen.getByText('Ready to Start')).toHaveClass('run-READY');
    expect(screen.getByText('Created 20/11/2026')).toBeInTheDocument();
    cleanup();
    cell({ status: 'ONGOING', execution: 'SCHEDULED', ...started }, { start_date: '2027-01-04', end_date: '2027-04-03' });
    expect(screen.getByText('Batch Scheduled')).toHaveClass('run-SCHEDULED');
    expect(screen.getByText('Starts 04/01/2027')).toBeInTheDocument();
    cleanup();
    cell({ status: 'ONGOING', execution: 'ONGOING', ...started });
    expect(screen.getByText('Batch Ongoing')).toHaveClass('run-ONGOING');
    expect(screen.getByText('01/12/2026 to 28/02/2027')).toBeInTheDocument();
    cleanup();
    cell({ status: 'ONGOING', execution: 'END_DUE', ends_from: '2027-02-28', ...started });
    expect(screen.getByText('End Date Reached')).toHaveClass('run-END_DUE');
    expect(screen.getByText('End date 28/02/2027 reached: to be ended')).toBeInTheDocument();
    cleanup();
    cell({ status: 'ENDED', execution: 'ENDED', ...started, ended_at: '2027-03-02T05:30:00Z', ended_by: 'Program Auditor' });
    expect(screen.getByText('Batch Ended')).toHaveClass('run-ENDED');
    expect(screen.getByText('01/12/2026 to 28/02/2027')).toBeInTheDocument();
  });

  it('names the filter choices the same way', () => {
    expect(Object.values(EXECUTION_LABEL)).toEqual([
      'Batch Created',
      'Ready to Start',
      'Batch Scheduled',
      'Batch Ongoing',
      'End Date Reached',
      'Batch Ended',
    ]);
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

});

describe('ending a batch', () => {
  const today = programToday();
  /* Ran 90 days; its end date (set at the start) was 3 days ago. */
  const [ranFrom, planned] = [plusDays(today, -90), plusDays(today, -3)];
  const ongoing = (ends_from: string | null | undefined, over: Partial<Batch> = {}) =>
    batchOf(
      { ...NOT_STARTED, status: 'ONGOING', started_at: '2026-09-15T04:30:00Z', started_by: 'Program Auditor', ends_from },
      { start_date: ranFrom, end_date: planned, ...over },
    );
  const dmy = (day: string) => day.split('-').reverse().join('/');

  it('is not ended early: End waits for its end date, and says from when', () => {
    const later = plusDays(today, 30);
    render(<BatchRunCell batch={ongoing(later, { end_date: later })} canEdit onChanged={() => {}} />);
    const why = `This batch can be ended from ${dmy(later)}, its end date.`;
    const button = screen.getByRole('button', { name: 'End batch' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', why);
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription(why);
  });

  it('ends it on its end date, filled in and editable to a later day up to today; no time', async () => {
    const calls = mockApi(() => json(200, { data: { ...batchOf({ ...NOT_STARTED, status: 'ENDED' }), members: [], runs: [] } }));
    const onChanged = vi.fn();
    render(<BatchRunCell batch={ongoing(planned)} canEdit onChanged={onChanged} />);
    expect(screen.queryByText(/can be ended from/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'End batch' }));
    expect(screen.getByRole('alertdialog', { name: 'End batch IPP-B-0001?' })).toBeInTheDocument();
    await screen.findByRole('cell', { name: 'Asha' });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    await userEvent.type(screen.getByLabelText(/^Email/), 'auditor@example.test');
    await userEvent.type(screen.getByLabelText(/^Password/), 'Right-Pass1');
    expect(screen.queryByLabelText(/time/i)).toBeNull();
    const day = screen.getByLabelText(/^End date/) as HTMLInputElement;
    expect([day.type, day.value, day.min, day.max]).toEqual(['date', planned, planned, today]);
    expect(screen.getByText(`As set when the batch started (${dmy(planned)}); you can change it to a later day, up to today.`)).toBeInTheDocument();
    /* Before its end date, or after today: told at the field, not sent. */
    fireEvent.change(day, { target: { value: plusDays(planned, -1) } });
    expect(screen.getByText(`The end date cannot be before ${dmy(planned)}, the end date set when the batch started.`)).toBeInTheDocument();
    fireEvent.change(day, { target: { value: plusDays(today, 1) } });
    expect(screen.getByText('The end date cannot be after today.')).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End batch' }));
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
    /* A later day than planned: yesterday. */
    fireEvent.change(day, { target: { value: plusDays(today, -1) } });
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End batch' }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.url).toMatch(/\/manage\/batches\/b1\/end$/);
    expect(post.body).toEqual({ email: 'auditor@example.test', password: 'Right-Pass1', end_date: plusDays(today, -1) });
  });

  it('shows what the API says of the end date at its field', async () => {
    mockApi(() =>
      json(422, {
        message: 'Validation failed',
        error: { code: 'VALIDATION_ERROR', details: [{ field: 'body.end_date', message: 'The end date cannot be after today.' }] },
      }),
    );
    render(<BatchRunCell batch={ongoing(planned)} canEdit onChanged={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'End batch' }));
    await screen.findByRole('cell', { name: 'Asha' });
    await userEvent.click(screen.getByRole('button', { name: 'Yes, continue' }));
    await userEvent.type(screen.getByLabelText(/^Email/), 'auditor@example.test');
    await userEvent.type(screen.getByLabelText(/^Password/), 'Right-Pass1');
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End batch' }));
    expect(await screen.findByText('The end date cannot be after today.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^End date/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('opens with the batch end date, else the first day it may end, else today; checks the day', () => {
    expect(endDay(ongoing(planned), today)).toEqual({ day: planned, from: planned });
    expect(endDay(ongoing(plusDays(ranFrom, 1), { end_date: null }), today)).toEqual({ day: plusDays(ranFrom, 1), from: plusDays(ranFrom, 1) });
    /* An older API (no ends_from) and no end date. */
    expect(endDay(ongoing(undefined, { end_date: null }), today)).toEqual({ day: today, from: '' });
    expect(endDayIssue(planned, planned, true, today)).toBe('');
    expect(endDayIssue(today, planned, true, today)).toBe('');
    expect(endDayIssue('', planned, true, today)).toBe('End date is required');
    expect(endDayIssue('2027-02-30', planned, true, today)).toBe('Enter a valid end date');
    expect(endDayIssue(plusDays(today, 1), planned, true, today)).toBe('The end date cannot be after today.');
    expect(endDayIssue(ranFrom, plusDays(ranFrom, 1), false, today)).toBe('The end date must be after the start date.');
  });
});

describe('start and end history', () => {
  it('lists every start and end with the batch dates set then, when it was recorded, and who gave it', () => {
    render(
      <BatchRunHistory
        runs={[
          /* Recorded before the dates were kept: "—". */
          { action: 'START', at: '2026-09-01T04:30:00Z', by: 'Old Auditor', recorded_at: '2026-09-01T04:31:00Z', start_date: null, end_date: null },
          {
            action: 'START',
            at: '2026-11-28T04:30:00Z',
            by: 'Program Auditor',
            recorded_at: '2026-11-28T04:31:00Z',
            start_date: '2026-12-01',
            end_date: '2027-02-28',
          },
          {
            action: 'END',
            at: '2027-03-02T11:30:00Z',
            by: 'Program Auditor',
            recorded_at: '2027-03-02T11:30:00Z',
            start_date: '2026-12-01',
            end_date: '2027-03-01',
          },
        ]}
      />,
    );
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['What', 'Start date', 'End date', 'Recorded on', 'By']);
    const cells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    expect(cells.map((c) => [c[0], c[1], c[2], c[4]])).toEqual([
      ['Batch started', '—', '—', 'Old Auditor'],
      ['Batch started', '01/12/2026', '28/02/2027', 'Program Auditor'],
      ['Batch ended', '01/12/2026', '01/03/2027', 'Program Auditor'],
    ]);
    /* Recorded on: DD/MM/YYYY and the time in Asia/Kolkata (11:30 UTC = 5:00 pm). */
    expect(cells[2]![3]).toBe('02/03/2027, 05:00 pm');
  });

  it('says when the batch has not started yet', () => {
    render(<BatchRunHistory runs={[]} />);
    expect(screen.getByText('Not started yet.')).toBeInTheDocument();
  });
});
