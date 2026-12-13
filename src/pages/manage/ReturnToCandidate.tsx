import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { Notice } from '../../components/ui';
import { EMAIL_STATUS_TEXT, type Returns } from '../../returns';

/*
 * Forms sent back to the candidate. Sending one back was taken out (the centre fills in the forms and the students do not
 * sign in: the Auditor corrects a form with Edit form); only the history of a return made before is still shown.
 */

/* GET /manage/applicants/:id/returns, loaded once the student is; `reload` after a change. */
export function useReturns(id: string, ready: boolean) {
  const [data, setData] = useState<Returns | null>(null);
  const reload = useCallback(() => {
    api<Returns>(`/manage/applicants/${encodeURIComponent(id)}/returns`, { realm: 'manage' })
      .then((r) => setData(r.data))
      .catch(() => setData(null));
  }, [id]);
  useEffect(() => {
    if (ready) reload();
  }, [ready, reload]);
  return { data, reload };
}

/* The times the form was sent back: reason, who, when, the e-mail, and when the candidate resubmitted it. */
export function ReturnsCard({ returns }: { returns: Returns | null }) {
  if (!returns?.returns.length) return null;
  return (
    <section className="card" aria-label="Sent back to the candidate">
      <h3>Sent back to the candidate</h3>
      {returns.open ? (
        <Notice tone="warn">
          With the candidate for correction. It can be approved or edited once they save it, which resubmits it.
        </Notice>
      ) : null}
      <div className="fu-history approval-history">
        <ol>
          {returns.returns.map((r) => (
            <li key={r.seq}>
              <div className="row">
                <span className="badge do-REJECTED">Rejected by {r.by}</span>
                <span className="fs13">Sent back to the candidate</span>
              </div>
              <p className="fu-note-full">
                <b>Reason:</b> {r.reason}
              </p>
              <p className="hint" style={{ margin: 0 }}>
                {EMAIL_STATUS_TEXT[r.email_status]}
                {' · '}
                {r.resubmitted_at ? 'Corrected and resubmitted by the candidate' : 'Waiting for the candidate'}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
