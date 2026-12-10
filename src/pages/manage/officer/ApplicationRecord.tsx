import { Link } from 'react-router-dom';
import { Card, KvList, Wrap } from './common';
import { useShowNames } from './hooks';
import { auditorLabel } from './labels';
import type { ApplicationDetail, ApplicationEdit, ApplicationField } from './types';
import { batchPath, fieldText } from './utils';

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
          /* No dates or times on a student's page: who, not when. */
          { label: 'Approved by the IPP Auditor', value: a.auditor.approvedAt ? auditorLabel(a.auditor.by, names) : '—' },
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
                <th scope="col">Corrected by</th>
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
                      <Wrap min={110}>{auditorLabel(e.by, names)}</Wrap>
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
