import { fmtDateTime24 } from '../../components/ui';
import type { BatchApprovalStatus } from '../../types';

/*
 * Batch Approval Status, on the Batches list of every login (the centre's and the officers'): a line for each level that has
 * approved students of the batch, in order (the API works it out, the same for everyone). The TP Auditor's first; then a
 * level that has approved them all, "COEP Approved – 20/01/2027, 14:35" (the day and 24-hour time of its latest approval, in
 * Asia/Kolkata), or some, "Sarthi / Head Office: 12/30" (small, no date).
 * "—" for a batch without students, or from an older API.
 */
export function BatchApprovalCell({ status }: { status: BatchApprovalStatus | null | undefined }) {
  const lines = status?.lines;
  if (!lines?.length) return <>—</>;
  return (
    <div style={{ minWidth: 150 }}>
      {lines.map((l) =>
        l.at ? (
          /* The dash stays with the label, the time with its day: a narrow column puts "20/01/2027, 14:35" on the next line. */
          <div key={l.level}>
            {`${l.name} Approved\u00a0– `}
            <span style={{ whiteSpace: 'nowrap' }}>{fmtDateTime24(l.at)}</span>
          </div>
        ) : (
          <div key={l.level} className="hint" title={`${l.name} has approved ${l.approved} of the ${l.students} students`}>
            {`${l.name}: ${l.approved}/${l.students}`}
          </div>
        ),
      )}
    </div>
  );
}
