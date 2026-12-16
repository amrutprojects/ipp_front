import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ManagePage from '../src/pages/manage/ManagePage';
import { SessionProvider } from '../src/session';
import type { Applicant, Approval, BatchExecution } from '../src/types';
import { access, CENTRE_ALL } from './admins';

/* The badge beside a student's name in the Applicants list: forwarded for a batch, or how the student's batch is doing. */

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let n = 0;
const student = (name: string, over: Partial<Applicant> = {}): Applicant => {
  n += 1;
  const id = `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
  return {
    id,
    name,
    email: `s${n}@example.com`,
    mobile_number: '9000000000',
    stage: 'SUBMITTED',
    stage_label: 'Form submitted',
    account_created_at: '2026-10-24T11:30:00Z',
    otp_verified_at: '2026-10-24T11:55:00Z',
    last_login_at: null,
    basic_completed_at: '2026-10-24T11:57:00Z',
    main_completed_at: '2026-10-24T12:00:00Z',
    submitted_at: '2026-10-24T12:10:00Z',
    registration_id: null,
    registration_number: null,
    district_id: 'd1111111-1111-4111-8111-111111111111',
    district: 'Pune',
    category: 'Maratha',
    centre: 'Pune Centre',
    documents: { uploaded: 10, verified: 10 },
    documents_verified: true,
    final_verified: false,
    last_activity_at: '2026-10-24T12:10:00Z',
    follow_up: null,
    can_approve: false,
    can_batch: false,
    approval: null,
    ...over,
  };
};
const approval = (over: Partial<Approval>): Approval => ({
  stage: null,
  stage_label: null,
  stage_updated_at: null,
  approved_at: null,
  approved_by: null,
  last_event: null,
  register_id: null,
  batch: null,
  ...over,
});
const inBatch = (execution: BatchExecution | undefined, stage: Approval['stage'] = 'DIVISION') =>
  approval({ stage, stage_label: 'With Divisional Officer', batch: { id: 'b1', name: 'Pune Batch 1', ...(execution ? { execution } : {}) } });

function renderList(rows: Applicant[]) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/manage/me')) return json(200, { data: { id: 'm1', name: 'Program Auditor', email: 'a@example.com', ...access(CENTRE_ALL) } });
    if (url.endsWith('/manage/summary'))
      return json(200, {
        data: {
          total: rows.length,
          counts: {},
          stages: [],
          follow_ups: { NONE: rows.length, PENDING: 0, CALLED: 0, SECOND_CALL: 0, FORM_FILLED: 0 },
          approvals: { AWAITING: 0, RETURNED: 0, BATCH: 1, DIVISION: 0, COEP: 0, HEAD_OFFICE: 0, ADMIN: 0, APPROVED: 0 },
        },
      });
    if (url.endsWith('/manage/filters')) return json(200, { data: { districts: [], categories: [], centres: [], stages: [] } });
    if (url.endsWith('/manage/settings/batch-sizes')) return json(200, { data: { centres: [{ centre_id: 'c1', name: 'Pune Centre', size: 30 }] } });
    if (url.includes('/manage/applicants?')) return json(200, { data: rows, meta: { page: 1, limit: 20, total: rows.length, totalPages: 1 } });
    return json(200, { data: [] });
  });
  localStorage.setItem('edp.manage.token', 'manage-token');
  render(
    <MemoryRouter initialEntries={['/manage/applicants']}>
      <SessionProvider>
        <ManagePage />
      </SessionProvider>
    </MemoryRouter>,
  );
}

const rowOf = async (name: string) => (await screen.findByText(name)).closest('tr') as HTMLElement;
const badgeOf = async (name: string) => within(await rowOf(name)).queryByTestId('student-batch-badge');

describe('Applicants list: the batch badge beside a student\'s name', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('marks a student approved by the Auditor and in no batch as forwarded for batch creation', async () => {
    renderList([student('Asha Kulkarni', { can_batch: true, approval: approval({ stage: 'BATCH', stage_label: 'Approved: waiting for a batch' }) })]);
    expect(await badgeOf('Asha Kulkarni')).toHaveTextContent('Forwarded for batch creation');
  });

  it('shows the batch\'s status, as the Batches list names it, for a student in a batch', async () => {
    renderList([
      student('Created One', { approval: inBatch('NOT_STARTED') }),
      student('Ready One', { approval: inBatch('READY', 'APPROVED') }),
      student('Scheduled One', { approval: inBatch('SCHEDULED', 'APPROVED') }),
      student('Ongoing One', { approval: inBatch('ONGOING', 'APPROVED') }),
      student('Due One', { approval: inBatch('END_DUE', 'APPROVED') }),
      student('Ended One', { approval: inBatch('ENDED', 'APPROVED') }),
    ]);
    const expected: [string, string, string][] = [
      ['Created One', 'Batch Created', 'run-NOT_STARTED'],
      ['Ready One', 'Ready to Start', 'run-READY'],
      ['Scheduled One', 'Batch Scheduled', 'run-SCHEDULED'],
      ['Ongoing One', 'Batch Ongoing', 'run-ONGOING'],
      ['Due One', 'End Date Reached', 'run-END_DUE'],
      ['Ended One', 'Batch Ended', 'run-ENDED'],
    ];
    for (const [name, label, tone] of expected) {
      const badge = await badgeOf(name);
      expect(badge).toHaveTextContent(new RegExp(`^${label}$`));
      expect(badge).toHaveClass(tone);
      expect(badge).toHaveAttribute('title', 'In batch Pune Batch 1');
    }
  });

  it('keeps the badge for a student sent back to the Auditor who is still in the batch', async () => {
    renderList([student('Sent Back', { approval: inBatch('NOT_STARTED', null) })]);
    expect(await badgeOf('Sent Back')).toHaveTextContent('Batch Created');
  });

  it('says "In a batch" with an older API that sends no status', async () => {
    renderList([student('Old Api', { approval: inBatch(undefined) })]);
    expect(await badgeOf('Old Api')).toHaveTextContent(/^In a batch$/);
  });

  it('shows no badge for a student not yet approved by the Auditor, or not submitted', async () => {
    renderList([
      student('Waiting Auditor', { approval: approval({}) }),
      student('Draft Student', { stage: 'MAIN_DONE', stage_label: 'Step 2 filled (Main Form)', submitted_at: null, approval: null }),
    ]);
    expect(await badgeOf('Waiting Auditor')).toBeNull();
    expect(await badgeOf('Draft Student')).toBeNull();
  });
});
