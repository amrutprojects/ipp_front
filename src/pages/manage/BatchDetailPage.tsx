import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, downloadFile } from '../../api';
import { Field, Notice } from '../../components/ui';
import { useCan } from '../../session';
import type { ApplicantDetail, ApprovalEvent, BatchDetail } from '../../types';
import ApprovalHistory from './ApprovalHistory';
import ApprovalStageCell from './ApprovalStageCell';
import { batchPlaces } from './BatchesPage';
import { coepApprovedLabel } from './officer/labels';
import { deliveryLabel, NO_PLAN, otherCentreText, planChanges, planOf, technologyLabel } from './batchPlan';
import BatchPlanFields, { checkPlan, useTechnologies } from './BatchPlanFields';
import { CapacityBlock } from './BatchCapacity';
import { BatchRunCell, BatchRunHistory } from './BatchRun';
import { BATCH_FIELDS, useActiveCentres } from './CreateBatchDialog';
import { ManageShell } from './ManageLayout';
import { StudentActions } from './StudentBatchActions';
import { backWithAuditor, DissolveDialog, RemoveDialog, useCanRemove } from './BatchRemovals';

/* A student's whole approval history, loaded when it is opened (GET /manage/applicants/:id). */
function MemberHistory({ id }: { id: string }) {
  const [events, setEvents] = useState<ApprovalEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    api<ApplicantDetail>(`/manage/applicants/${encodeURIComponent(id)}`, { realm: 'manage' })
      .then((r) => live && setEvents(r.data.history ?? []))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id]);
  if (failed) return <p className="err">Could not load the history. Close and open it again.</p>;
  return events ? <ApprovalHistory events={events} /> : <p className="muted">Loading…</p>;
}

/*
 * One batch (/manage/batches/:id): where its students are now, each with the approval stage, a rejection's reason and the
 * whole history; an ADMIN account can change the name, the centre, the dates, the delivery mode and the technology. Its code
 * is fixed. Its capacity is the size saved on it; an ADMIN adds candidates while it is not started and not full, and clears a
 * student's history or moves the student to another batch while the API allows it (approval.actions). Before it starts, the
 * Centre Auditor (batches.remove, never the Super Admin) ticks students sent back to the Auditor and removes them from the
 * batch, or dissolves the whole batch once every student is back with the Auditor, each with a reason (BatchRemovals).
 */
export default function BatchDetailPage() {
  const { id = '' } = useParams();
  const canEdit = useCan('batches.edit');
  /* Export to Excel: only for a login the API lets export a batch (batches.export); others would get an error. */
  const canExport = useCan('batches.export');
  const canRun = useCan('batches.run');
  const canManageChanges = useCan('batch_changes.manage');
  const canRemove = useCanRemove();
  const navigate = useNavigate();
  const { centres } = useActiveCentres();
  const [batch, setBatch] = useState<BatchDetail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [centreId, setCentreId] = useState('');
  /* The centre's technologies; the batch's own too while it stays at its centre. */
  const { technologies, failed: technologiesFailed } = useTechnologies(
    canEdit,
    centreId,
    batch && centreId === batch.centre.id ? (batch.technology?.id ?? null) : null,
  );
  const [plan, setPlan] = useState(NO_PLAN);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  /* The students whose history is open. */
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  /* Goes up after a student's history is cleared or the student moved: open histories are loaded again. */
  const [changes, setChanges] = useState(0);
  /* The students ticked to be removed from the batch, and the open Remove / Dissolve dialog. */
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState<'remove' | 'dissolve' | null>(null);

  /* The batch as the API has it, also in the form. */
  const show = useCallback((b: BatchDetail) => {
    setBatch(b);
    setPicked(new Set());
    setName(b.name);
    setCentreId(b.centre.id);
    setPlan(planOf(b));
  }, []);
  const load = useCallback(async () => {
    try {
      const res = await api<BatchDetail>(`/manage/batches/${encodeURIComponent(id)}`, { realm: 'manage' });
      show(res.data);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load the batch');
    }
  }, [id, show]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!batch || busy) return;
    const local = checkPlan(e.currentTarget, 'batch-edit', plan, technologies);
    if (name.trim().length < 2) local.name = 'Enter a batch name (at least 2 characters)';
    if (!centreId) local.centre_id = 'Choose a centre';
    setErrors(local);
    setError('');
    setDone('');
    if (Object.keys(local).length) return;
    const body: Record<string, unknown> = planChanges(plan, planOf(batch));
    if (name.trim() !== batch.name) body.name = name.trim();
    if (centreId !== batch.centre.id) body.centre_id = centreId;
    if (!Object.keys(body).length) {
      setDone('Nothing to save: the name and centre are unchanged.');
      return;
    }
    setBusy(true);
    try {
      const res = await api<BatchDetail>(`/manage/batches/${encodeURIComponent(id)}`, { method: 'PATCH', realm: 'manage', body });
      show(res.data);
      setDone('Batch details saved.');
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fields();
        setErrors(fields);
        setError(err.status === 422 && BATCH_FIELDS.some((k) => fields[k]) ? 'Please correct the highlighted fields.' : err.message);
      } else setError('Could not save the batch');
    } finally {
      setBusy(false);
    }
  };

  if (loadError)
    return (
      <ManageShell wide>
        <p>
          <Link to="/manage/batches">← Batches</Link>
        </p>
        <Notice tone="error">{loadError}</Notice>
      </ManageShell>
    );
  if (!batch)
    return (
      <ManageShell wide>
        <div className="loading">Loading…</div>
      </ManageShell>
    );

  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  /* Remove and Dissolve: only before the batch starts. */
  const removable = canRemove && batch.run?.status === 'NOT_STARTED';
  const notBack = batch.members.filter((m) => !backWithAuditor(m)).length;
  const dissolveWhy = notBack
    ? `A batch can be dissolved only when every student in it is back with the Auditor: ${notBack} of ${batch.members.length} ${notBack === 1 ? 'is' : 'are'} not.`
    : undefined;
  const pick = (memberId: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  const pickedMembers = batch.members.filter((m) => picked.has(m.id));
  const columns = removable ? 8 : 7;
  const otherCentre = otherCentreText(batch.other_centre, batch.students);
  const coep = coepApprovedLabel(batch.coep_approved, batch.students);
  /* The centre may be inactive now: it still shows, so the current value stays selectable. */
  const centreOptions = [
    ...(centres ?? []),
    ...(centres && !centres.some((c) => c.id === batch.centre.id)
      ? [{ id: batch.centre.id, name: `${batch.centre.name ?? 'Current centre'} (inactive)`, code: batch.centre.code ?? '', districtName: '' }]
      : []),
  ];

  return (
    <ManageShell wide>
      <p style={{ margin: '0 0 8px' }}>
        <Link to="/manage/batches">← Batches</Link>
      </p>
      <div className="row" style={{ marginBottom: 6 }}>
        <h2 style={{ margin: 0 }}>Batch Details - {batch.name}</h2>
        {batch.rejected ? <span className="badge do-REJECTED">{batch.rejected} rejected</span> : null}
        {coep ? (
          <span className={`badge ${coep.all ? 'do-APPROVED' : 'do-PENDING'}`} title="COEP has approved these students of the batch">
            {coep.text}
          </span>
        ) : null}
        <span className="spacer" />
        <span className="muted">
          {batch.students} student{batch.students === 1 ? '' : 's'}
        </span>
      </div>
      <p style={{ margin: '0 0 4px' }}>
        Where it is now: <b>{batchPlaces(batch)}</b>
      </p>
      <p className="hint" style={{ marginTop: 0 }}>
        District: <b>{batch.district?.name ?? '—'}</b> · Centre: <b>{batch.centre.name ?? '—'}</b>
        {batch.centre.code ? ` (${batch.centre.code})` : ''}
        {batch.created_by ? ` · Created by ${batch.created_by}` : ''}
        {/* The last change is told only when someone else made it (the creator is its first updater). */}
        {batch.updated_by && batch.updated_by !== batch.created_by ? ` · Last updated by ${batch.updated_by}` : ''}
      </p>
      <p className="hint" style={{ marginTop: 0 }}>
        Code: <b className="mono">{batch.code || '—'}</b> · Delivery mode: <b>{deliveryLabel(batch)}</b> ·
        Technology: <b>{technologyLabel(batch)}</b>
        {otherCentre ? ` · ${otherCentre}` : ''}
      </p>
      <CapacityBlock
        batch={batch}
        canEdit={canEdit}
        onAdded={(b, message) => {
          show(b);
          setError('');
          setDone(message);
        }}
      />
      <div className="run-block">
        <b>Batch status</b>
        <BatchRunCell
          batch={batch}
          canEdit={canRun}
          onChanged={(b) => {
            show(b);
            setError('');
            setDone(b.run?.status === 'ENDED' ? 'The batch was ended.' : 'The batch was started.');
          }}
        />
      </div>
      {done ? <Notice tone="ok">{done}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      {canEdit ? (
        <section className="card" aria-labelledby="batch-details-title">
          <h3 id="batch-details-title" style={{ marginTop: 0 }}>
            Batch details
          </h3>
          {batch.details_locked ? (
            <p className="hint">
              An officer has approved students of this batch: its details can no longer be changed.
              {batch.run?.status === 'NOT_STARTED' ? ' It can still be started.' : ''}
            </p>
          ) : null}
          <form onSubmit={(e) => void save(e)} noValidate>
            <fieldset className="plain-fieldset" disabled={!!batch.details_locked}>
            <div className="grid">
              <Field id="batch-edit-name" label="Batch name" error={errors.name}>
                <input id="batch-edit-name" className="inp" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field id="batch-edit-centre" label="Centre" error={errors.centre_id}>
                <select id="batch-edit-centre" className="inp" value={centreId} onChange={(e) => setCentreId(e.target.value)}>
                  {centreOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.code ? ` (${c.code})` : ''}
                      {c.districtName ? ` – ${c.districtName}` : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <BatchPlanFields
                key={batch.updated_at}
                id="batch-edit"
                value={plan}
                onChange={setPlan}
                errors={errors}
                technologies={technologies}
                failed={technologiesFailed}
              />
            </div>
            {batch.details_locked ? null : (
              <div className="actions">
                <button type="submit" className="btn" disabled={busy}>
                  {busy ? 'Saving…' : 'Save details'}
                </button>
              </div>
            )}
            </fieldset>
          </form>
        </section>
      ) : null}

      <div className="row" style={{ margin: '18px 0 8px' }}>
        <h3 style={{ margin: 0 }}>Students in this batch</h3>
        <span className="spacer" />
        {removable ? (
          <>
            <button
              type="button"
              className="btn ghost sm"
              disabled={!pickedMembers.length}
              title={pickedMembers.length ? undefined : 'Tick the students sent back to the Auditor to remove them'}
              onClick={() => setRemoving('remove')}
            >
              Remove from batch ({pickedMembers.length})
            </button>
            <span className={dissolveWhy ? 'act-wrap off' : 'act-wrap'} title={dissolveWhy}>
              <button
                type="button"
                className="btn danger sm"
                disabled={!!dissolveWhy}
                title={dissolveWhy}
                onClick={() => setRemoving('dissolve')}
              >
                Dissolve batch
              </button>
            </span>
          </>
        ) : null}
        {/* The saved batch and every student of it, as the server has them now (the details form need not be saved first). */}
        {canExport ? (
          <button
            type="button"
            className="btn sm"
            disabled={exporting}
            onClick={() => {
              setExportError('');
              setExporting(true);
              void downloadFile(`/manage/batches/${encodeURIComponent(id)}/export.xlsx`, 'manage', `${batch.name}.xlsx`)
                .catch(() => setExportError('Could not export the batch to Excel. Please try again.'))
                .finally(() => setExporting(false));
            }}
          >
            {exporting ? 'Preparing Excel…' : 'Export to Excel'}
          </button>
        ) : null}
      </div>
      {exportError ? <Notice tone="error">{exportError}</Notice> : null}
      {removing === 'remove' && pickedMembers.length ? (
        <RemoveDialog
          batch={batch}
          members={pickedMembers}
          onClose={() => setRemoving(null)}
          onDone={(b, message) => {
            setRemoving(null);
            show(b);
            setError('');
            setDone(message);
            setChanges((n) => n + 1);
          }}
        />
      ) : null}
      {removing === 'dissolve' ? (
        <DissolveDialog
          batch={batch}
          onClose={() => setRemoving(null)}
          onDone={(message) => navigate('/manage/batches', { state: { notice: message } })}
        />
      ) : null}
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              {removable ? (
                <th>
                  <span className="sr-only">Remove from batch</span>
                </th>
              ) : null}
              <th>#</th>
              <th>Student</th>
              <th>Mobile</th>
              <th>Details</th>
              <th>Approval stage</th>
              <th>Registration</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {batch.members.map((m, i) => (
              <Fragment key={m.id}>
                <tr>
                  {removable ? (
                    <td className="sel-cell">
                      <input
                        type="checkbox"
                        aria-label={`Select ${m.name} to remove from the batch`}
                        checked={picked.has(m.id)}
                        disabled={!backWithAuditor(m)}
                        title={backWithAuditor(m) ? undefined : 'Only a student sent back to the Auditor can be removed'}
                        onChange={() => pick(m.id)}
                      />
                    </td>
                  ) : null}
                  <td>{i + 1}</td>
                  <td>
                    <b>{m.name}</b>
                    <div className="hint">{m.email}</div>
                  </td>
                  <td className="nowrap">{m.mobile_number}</td>
                  <td>
                    <dl className="row-facts">
                      <dt>District</dt>
                      <dd>{m.district ?? '—'}</dd>
                      <dt>Category</dt>
                      <dd>{m.category ?? '—'}</dd>
                      <dt>Centre</dt>
                      <dd>{m.centre ?? '—'}</dd>
                      <dt>Technology</dt>
                      <dd>{m.technology ?? '—'}</dd>
                      <dt>Documents</dt>
                      <dd>
                        <span className={m.documents_verified ? 'badge active' : 'badge'}>{m.documents_verified ? 'Verified' : 'Not verified'}</span>
                      </dd>
                    </dl>
                  </td>
                  <td>
                    <ApprovalStageCell approval={m.approval} waiting batch={false} />
                  </td>
                  <td className="mono nowrap">{m.registration_id ?? '—'}</td>
                  <td>
                    <div className="row-actions">
                      <Link className="btn ghost sm" to={`/manage/applicants/${encodeURIComponent(m.id)}`} aria-label={`View ${m.name}`}>
                        View
                      </Link>
                      <button
                        type="button"
                        className="btn ghost sm"
                        aria-expanded={open.has(m.id)}
                        aria-label={`History of ${m.name}`}
                        onClick={() => toggle(m.id)}
                      >
                        {open.has(m.id) ? 'Hide history' : 'History'}
                      </button>
                      {canManageChanges && m.approval?.actions ? (
                        <StudentActions
                          id={m.id}
                          name={m.name}
                          actions={m.approval.actions}
                          onDone={(message) => {
                            setError('');
                            setDone(message);
                            setChanges((n) => n + 1);
                            void load();
                          }}
                        />
                      ) : null}
                    </div>
                  </td>
                </tr>
                {open.has(m.id) ? (
                  <tr>
                    <td colSpan={columns} className="history-cell">
                      <MemberHistory key={changes} id={m.id} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint mt16">
        One student can be rejected without stopping the rest: a student sent back to the Auditor is approved again in{' '}
        <Link to="/manage?application_stage=RETURNED">Applicants (sent back)</Link> and goes straight back to the officers in this
        batch. While a student is back with the Auditor, an admin can clear the student&apos;s approval history or move the student to another
        batch of the district with a free place. Before the batch starts, the Centre Auditor can instead remove such students from the
        batch (the others start without them), or dissolve the whole batch once every student is back with the Auditor.
      </p>
      <BatchRunHistory runs={batch.runs} />
    </ManageShell>
  );
}
