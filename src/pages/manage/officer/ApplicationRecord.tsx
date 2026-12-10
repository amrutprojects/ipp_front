import { Link } from 'react-router-dom';
import { Card, KvList, Timeline, Wrap, type TimelineItem } from './common';
import { useShowNames } from './hooks';
import { auditorLabel, eventKind, eventLabel, isRejection, stageMove, whoLabel } from './labels';
import type { ApplicationDetail, ApplicationEdit, ApplicationField, ApprovalEvent } from './types';
import { batchPath, fieldText, fmtDateTime } from './utils';

/* The parts of an application's page that only show what was recorded (Sarthi's ApplicationRecord). */

export function SummaryCard({ application: a }: { application: ApplicationDetail }) {
  const names = useShowNames();
  return (
    <Card title="Application">
      <KvList
        rows={[
          { label: 'Registration ID', value: <span className="mono">{a.registrationId}</span> },
          { label: 'Registration number', value: <span className="mono">{a.registrationNumber ?? '—'}</span> },
          { label: 'Mobile', value: a.mobile },
          { label: 'Email', value: a.email },
          { label: 'Aadhaar', value: <span className="mono">{a.aadhaarMasked ?? '—'}</span> },
          { label: 'District of the batch', value: a.district.name },
          { label: 'District in the form', value: a.formDistrict ?? '—' },
          { label: 'Category', value: a.category ?? '—' },
          { label: 'Centre', value: a.centre ?? '—' },
          { label: 'Technology', value: a.technology ?? '—' },
          { label: 'Batch', value: <Link to={batchPath(a.batch.id)}>{`${a.batch.code} · ${a.batch.name}`}</Link> },
          { label: 'Submitted', value: fmtDateTime(a.submittedAt) },
          {
            label: 'Approved by the IPP Auditor',
            value: a.auditor.approvedAt ? `${fmtDateTime(a.auditor.approvedAt)}${names && a.auditor.by ? `, ${a.auditor.by}` : ''}` : '—',
          },
          { label: "Auditor's approval reason", value: a.auditor.reason ?? '—' },
        ]}
      />
    </Card>
  );
}

const STEPS: { step: ApplicationField['step']; title: string }[] = [
  { step: 1, title: 'Basic Details' },
  { step: 2, title: 'Main Form' },
];

/* The form as the student filled it (and the Auditor corrected it), one card per step. */
export function FormCards({ fields }: { fields: ApplicationField[] }) {
  return (
    <>
      {STEPS.map(({ step, title }) => {
        const rows = fields
          .filter((f) => f.step === step)
          .map((f) => ({ key: f.key, label: f.labelEn || f.labelMr || f.key, value: <span className="oa-pre">{fieldText(f)}</span> }));
        return (
          <Card key={step} title={title}>
            {rows.length ? <KvList rows={rows} /> : <span className="muted">No fields in this step.</span>}
          </Card>
        );
      })}
    </>
  );
}

export function EditsCard({ edits }: { edits: ApplicationEdit[] }) {
  const names = useShowNames();
  return (
    <Card title="Corrections by the IPP Auditor">
      {edits.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Before</th>
                <th scope="col">After</th>
                <th scope="col">Corrected</th>
              </tr>
            </thead>
            <tbody>
              {edits.flatMap((e, i) =>
                e.changes.map((c) => (
                  <tr key={`${i}-${c.key}`}>
                    <td>
                      <Wrap min={90}>{c.label}</Wrap>
                    </td>
                    <td className="muted">
                      <Wrap min={90}>{c.from}</Wrap>
                    </td>
                    <td>
                      <Wrap min={90}>{c.to}</Wrap>
                    </td>
                    <td className="fs12">
                      <Wrap min={110}>
                        {fmtDateTime(e.at)}
                        {e.by ? <div className="muted">by {auditorLabel(e.by, names)}</div> : null}
                      </Wrap>
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <span className="muted">The Auditor has corrected nothing in this form.</span>
      )}
    </Card>
  );
}

const STATE: Record<string, TimelineItem['state']> = { APPROVED: 'done', REJECTED: 'fail' };

/* Why: a rejection's reason (in red), or an approval's. */
function Reason({ event: e }: { event: ApprovalEvent }) {
  if (!e.reason) return null;
  const rejected = isRejection(e);
  return (
    <span className={rejected ? 'oa-block oa-danger' : 'oa-block'}>
      {rejected ? 'Rejection reason' : 'Approval reason'}: <em>“{e.reason}”</em>
    </span>
  );
}

/* Newest first, as the API sends it. */
export function HistoryCard({ history }: { history: ApprovalEvent[] }) {
  const names = useShowNames();
  return (
    <Card title="History">
      {history.length ? (
        <Timeline
          items={history.map((e) => ({
            title: `${eventLabel(e.event)} · ${stageMove(e)}`,
            state: STATE[eventKind(e.event)] ?? '',
            sub: (
              <>
                <Reason event={e} />
                {whoLabel(e, names)} · {fmtDateTime(e.at)}
              </>
            ),
          }))}
        />
      ) : (
        <span className="muted">Nothing is recorded yet.</span>
      )}
    </Card>
  );
}
