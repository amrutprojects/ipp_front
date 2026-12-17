import { ddmmyyyy } from '../../components/ui';
import type { BatchApprovalStatus } from '../../types';

/*
 * Batch Approval Status, on the Batches list of every login (the centre's and the officers'): the latest level that has
 * approved every student of the batch, and the day, "COEP Approved – 20/01/2027" (the API works it out, the same for
 * everyone). Under it, a level after it that has approved some of them but not all yet: "Sarthi / Head Office: 12/30".
 * "—" for a batch without students, or from an older API.
 */
export function BatchApprovalCell({ status }: { status: BatchApprovalStatus | null | undefined }) {
  if (!status) return <>—</>;
  const next = status.next;
  return (
    <div style={{ minWidth: 150 }}>
      {/* The dash stays with the label: a narrow column puts the day alone on the next line. */}
      {`${status.label}\u00a0– ${ddmmyyyy(status.at)}`}
      {next ? (
        <div className="hint" title={`${next.name} has approved ${next.approved} of the ${next.students} students`}>
          {`${next.name}: ${next.approved}/${next.students}`}
        </div>
      ) : null}
    </div>
  );
}
