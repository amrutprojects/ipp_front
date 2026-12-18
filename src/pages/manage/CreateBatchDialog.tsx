import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, apiAll, ApiError, type RefusedStudent } from '../../api';
import { Field, Modal, Notice } from '../../components/ui';
import type { BatchDetail, BatchSizes, Centre } from '../../types';
import { choseOther, pickedDistrict, sizeFor, type BatchPick, type BatchRules } from './batchPicks';
import { NO_PLAN, otherCentreText, otherTechnologyText, planBody } from './batchPlan';
import BatchPlanFields, { checkPlan, useTechnologies } from './BatchPlanFields';
import { BatchProgress } from './BatchProgress';
import RefusedNotice from './RefusedNotice';

/* The boxes of a batch, which the API's errors are shown at (also on the batch page). */
export const BATCH_FIELDS = ['name', 'centre_id', 'start_date', 'end_date', 'delivery_mode', 'technology'];

/* Every active Center Master centre, for a batch's centre (also used by the batch page). */
export function useActiveCentres() {
  const [centres, setCentres] = useState<Centre[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    apiAll<Centre>('/manage/centres', { realm: 'manage', query: { isActive: 'true', sortBy: 'name', sortOrder: 'ASC' } })
      .then((rows) => live && setCentres(rows.filter((c) => c.isActive)))
      .catch((e: Error) => live && setError(e.message || 'Could not load the centres'));
    return () => {
      live = false;
    };
  }, []);
  return { centres, error };
}

/*
 * The batch size of each of the user's centres (Settings → Batch size, per centre; size null = not loaded), and whether each
 * student must have a district (the form requires it).
 */
export function useBatchSize(wanted: boolean) {
  const [loaded, setLoaded] = useState(false);
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [districtRequired, setDistrictRequired] = useState(true);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    if (!wanted) return;
    api<BatchSizes>('/manage/settings/batch-sizes', { realm: 'manage' })
      .then((r) => {
        setSizes(Object.fromEntries(r.data.centres.map((c) => [c.centre_id, c.size])));
        setDistrictRequired(r.data.district_required ?? true);
        setLoaded(true);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [wanted]);
  useEffect(load, [load]);
  return { size: loaded ? 0 : null, sizes, districtRequired, failed: failed && !loaded, reload: load };
}

/*
 * "Create batch": the selected students (approved by the Auditor, waiting for a batch, all of one district, exactly the
 * batch size of their centre) become a named batch at an active Center Master centre, which goes for officer
 * approval (the first officer level that is on) at once — POST /manage/batches. Its start and end dates (typed by the user,
 * never filled in) and its technology are required; the delivery mode is offline unless chosen. The API checks the number,
 * the district, the dates and that each student still waits for a batch.
 */
export default function CreateBatchDialog({
  students,
  rules,
  onClose,
  onDone,
}: {
  students: BatchPick[];
  rules: Pick<BatchRules, 'size' | 'sizes'>;
  /* `refused` = the API refused to create it (the list may be out of date). */
  onClose: (refused: boolean) => void;
  onDone: (message: string) => void;
}) {
  const { centres, error: centresError } = useActiveCentres();
  const [name, setName] = useState('');
  /* The students' centre: a batch is made at it (centres decide their own batches), with one of its technologies. */
  const centreId = students.find((s) => s.centre_id)?.centre_id ?? '';
  const { technologies, failed: technologiesFailed } = useTechnologies(true, centreId);
  const [plan, setPlan] = useState(NO_PLAN);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  /* Whom the error is about, when the API names them. */
  const [about, setAbout] = useState<RefusedStudent[]>([]);
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = students.length;
  const centre = centres?.find((c) => c.id === centreId);
  /* Of students without a district: the centre's. */
  const district = pickedDistrict(students) ?? centre?.districtName ?? null;
  const wanted = sizeFor(students, rules);
  const otherCentre = centre ? otherCentreText(choseOther(students, centre), n) : '';
  /* Once a technology is chosen: who chose another one in the form (a warning only). */
  const otherTechnology = otherTechnologyText(students, technologies?.find((t) => t.id === plan.technology)?.name);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const local = checkPlan(e.currentTarget, 'batch', plan, technologies);
    /* Both dates are required for a new batch (a half-typed one is already "Enter a valid … date"). */
    if (!plan.start_date && !local.start_date) local.start_date = 'Start date is required';
    if (!plan.end_date && !local.end_date) local.end_date = 'End date is required';
    if (name.trim().length < 2) local.name = 'Enter a batch name (at least 2 characters)';
    if (!centreId) local.centre_id = 'Choose a centre';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    setError('');
    setAbout([]);
    try {
      const res = await api<BatchDetail>('/manage/batches', {
        method: 'POST',
        realm: 'manage',
        body: { name: name.trim(), centre_id: centreId, ids: students.map((s) => s.id), ...planBody(plan) },
      });
      const { name: saved, students: count } = res.data;
      onDone(`Batch "${saved}" created with ${count} student${count === 1 ? '' : 's'} (${res.data.district?.name ?? district ?? '—'}) and sent for officer approval.`);
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fields();
        setErrors(fields);
        setError(fields.ids ?? (err.status === 422 && BATCH_FIELDS.some((k) => fields[k]) ? 'Please correct the highlighted fields.' : err.message));
        setAbout(err.students);
        setRefused(true);
      } else setError('Could not create the batch');
      setBusy(false);
    }
  };

  return (
    <Modal closeLabel="Close" title={`Create a batch of ${n} student${n === 1 ? '' : 's'}`} onClose={() => !busy && onClose(refused)}>
      {error ? <RefusedNotice message={error} students={about} /> : null}
      {centresError ? <Notice tone="error">{centresError}</Notice> : null}
      {centres && !centres.length ? <Notice tone="warn">No active centre yet: add one in Center Master first.</Notice> : null}
      <p>
        When it is created, the batch (district <b>{district ?? 'of its centre'}</b>) is sent for officer approval. Its capacity is saved
        with it; until it starts, only a student sent back to the Auditor can be moved out, and free places filled with Add candidates.
      </p>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <div className="grid one">
          <Field id="batch-name" label="Batch name" error={errors.name}>
            <input id="batch-name" className="inp" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} data-autofocus />
          </Field>
          <Field id="batch-centre" label="Centre" error={errors.centre_id} hint="The centre of the selected students.">
            <select id="batch-centre" className="inp" value={centreId} disabled>
              <option value="">{centres ? (centre ? '' : 'The centre is inactive or unknown') : 'Loading…'}</option>
              {(centres ?? []).filter((c) => c.id === centreId).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code}) – {c.districtName}
                </option>
              ))}
            </select>
          </Field>
          <div className="batch-progress-row">
            <BatchProgress added={n} size={wanted} />
          </div>
          {wanted !== null && n !== wanted ? (
            <p className="approve-why" role="alert">
              A batch of {centre?.name ?? 'this centre'} must have exactly {wanted} student{wanted === 1 ? '' : 's'} (Settings → Batch size); {n} selected.
            </p>
          ) : null}
          {otherCentre ? (
            <p className="approve-why" role="status">
              {otherCentre}
            </p>
          ) : null}
        </div>
        <div className="grid" style={{ marginTop: 14 }}>
          <BatchPlanFields id="batch" value={plan} onChange={setPlan} errors={errors} technologies={technologies} failed={technologiesFailed} newBatch />
        </div>
        {otherTechnology ? (
          <p className="approve-why" role="status">
            {otherTechnology}
          </p>
        ) : null}
        <p className="hint" style={{ margin: '10px 0 6px' }}>
          Students ({n}):
        </p>
        <ul className="approve-list">
          {students.map((s) => (
            <li key={s.id}>
              {s.name}
              {s.registration_id ? <span className="hint"> · {s.registration_id}</span> : null}
            </li>
          ))}
        </ul>
        <div className="actions">
          <button type="button" className="btn ghost" onClick={() => onClose(refused)} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy || (centres !== null && !centres.length) || (wanted !== null && n !== wanted)}>
            {busy ? 'Creating…' : 'Create batch'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
