import type { Approval } from '../../types';
import { EXECUTION_LABEL } from './BatchRun';

/*
 * Beside a student's name in the Applicants list: where the student is with batches, so the Auditor sees at once who still
 * has to be put into a batch and how the batch of the others is doing.
 * - Approved by the Auditor and in no batch: "Forwarded for batch creation" (to be put into a batch).
 * - In a batch: the batch's execution status, as the Batches list names it (Batch Created, Ready to Start, Batch Scheduled,
 *   Batch Ongoing, End Date Reached, Batch Ended); "In a batch" from an older API that does not send it.
 * Nothing for a student who is not that far yet.
 */
export default function StudentBatchBadge({ approval: a }: { approval: Approval | null }) {
  if (a?.batch) {
    const execution = a.batch.execution;
    return (
      <span
        className={`badge name-badge ${execution ? `run-${execution}` : 'run-NOT_STARTED'}`}
        title={`In batch ${a.batch.name}`}
        data-testid="student-batch-badge"
      >
        {execution ? EXECUTION_LABEL[execution] : 'In a batch'}
      </span>
    );
  }
  if (a?.stage === 'BATCH') {
    return (
      <span className="badge name-badge do-BATCH" title="Approved by the Auditor: waiting to be put into a batch" data-testid="student-batch-badge">
        Forwarded for batch creation
      </span>
    );
  }
  return null;
}
