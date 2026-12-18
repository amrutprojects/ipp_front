import { useEffect, useState } from 'react';
import { apiAll, api, ApiError, type RefusedStudent } from '../../api';
import { Modal, Notice } from '../../components/ui';
import type { Applicant, BatchCapacity, BatchDetail } from '../../types';
import { choseOther, toPick, type BatchPick } from './batchPicks';
import { otherCentreText, otherTechnologyText } from './batchPlan';
import RefusedNotice from './RefusedNotice';

/*
 * A batch's capacity is the size saved on it when it was made (from Settings then), never the current setting: changing the
 * setting later only applies to new batches. A batch that is not full can take more candidates until it starts (never required).
 */

/*
 * "This batch contains 29 out of 30 candidates: 1 place free. Adding candidates is optional; …" or "Batch is complete." A batch
 * with free places starts with the students it has once every one of them is final approved.
 */
export const capacityText = (c: BatchCapacity) =>
  c.complete
    ? 'Batch is complete.'
    : `This batch contains ${c.students} out of ${c.size} candidates: ${c.remaining} place${c.remaining === 1 ? '' : 's'} free. Adding candidates is optional; it can start once every student in it is final approved.`;

/* Complete / Incomplete (the Batches list). */
export const CapacityBadge = ({ capacity }: { capacity: BatchCapacity }) => (
  <span className={`badge ${capacity.complete ? 'run-READY' : 'run-NOT_STARTED'}`}>{capacity.complete ? 'Complete' : 'Incomplete'}</span>
);

/* The batch page's capacity line, and an ADMIN's Add candidates while the batch is not started and has a free place. */
export function CapacityBlock({ batch, canEdit, onAdded }: { batch: BatchDetail; canEdit: boolean; onAdded: (b: BatchDetail, message: string) => void }) {
  const [adding, setAdding] = useState(false);
  const c = batch.capacity;
  if (!c) return null;
  const canAdd = canEdit && batch.run?.status === 'NOT_STARTED' && c.remaining > 0;
  return (
    <div className="run-block" role="group" aria-label="Batch capacity">
      <b>Capacity</b>
      <div className="run-cell">
        <span className={c.complete ? '' : 'approve-why'} style={{ margin: 0 }}>
          {capacityText(c)}
        </span>
        {canAdd ? (
          <button type="button" className="btn sm" onClick={() => setAdding(true)}>
            Add candidates
          </button>
        ) : null}
      </div>
      {adding ? (
        <AddCandidatesDialog
          batch={batch}
          onClose={() => setAdding(false)}
          onDone={(b, message) => {
            setAdding(false);
            onAdded(b, message);
          }}
        />
      ) : null}
    </div>
  );
}

/*
 * Add candidates: the students approved by the Auditor and waiting for a batch (the student list filtered to stage BATCH, as
 * Create batch picks them), of the batch's district, with every document verified. At most the batch's free places can be
 * ticked; POST /manage/batches/:id/members sends them for officer approval in this batch. The API checks it all again.
 */
export function AddCandidatesDialog({
  batch,
  onClose,
  onDone,
}: {
  batch: BatchDetail;
  onClose: () => void;
  onDone: (b: BatchDetail, message: string) => void;
}) {
  const remaining = batch.capacity?.remaining ?? 0;
  const district = batch.district;
  const districtId = district?.id;
  const [rows, setRows] = useState<BatchPick[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState('');
  /* Whom the error is about, when the API names them. */
  const [about, setAbout] = useState<RefusedStudent[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    apiAll<Applicant>('/manage/applicants', {
      realm: 'manage',
      query: { application_stage: 'BATCH', district_id: districtId, documents: 'VERIFIED' },
    })
      .then(
        (all) =>
          live &&
          setRows(all.filter((r) => r.can_batch && r.documents_verified && (!districtId || r.district_id === districtId)).map(toPick)),
      )
      .catch((e) => live && setLoadError(e instanceof Error ? e.message : 'Could not load the students'));
    return () => {
      live = false;
    };
  }, [districtId]);

  const n = picked.length;
  const full = n >= remaining;
  const chosen = (rows ?? []).filter((r) => picked.includes(r.id));
  const otherCentre = n ? otherCentreText(choseOther(chosen, { id: batch.centre.id, name: batch.centre.name ?? '' }), n) : '';
  /* Who chose another technology in the form than the batch's (a warning only). */
  const otherTechnology = otherTechnologyText(chosen, batch.technology?.name);
  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : prev.length < remaining ? [...prev, id] : prev));

  const submit = async () => {
    if (!n || busy) return;
    setBusy(true);
    setError('');
    setAbout([]);
    try {
      const res = await api<BatchDetail>(`/manage/batches/${encodeURIComponent(batch.id)}/members`, {
        method: 'POST',
        realm: 'manage',
        body: { ids: picked },
      });
      onDone(
        res.data,
        `${n} candidate${n === 1 ? '' : 's'} added to ${res.data.name ?? batch.name} and sent for officer approval.`,
      );
    } catch (e) {
      setError(e instanceof ApiError ? (e.fields().ids ?? e.message) : 'Could not add the candidates');
      setAbout(e instanceof ApiError ? e.students : []);
      setBusy(false);
    }
  };

  const places = `${remaining} free place${remaining === 1 ? '' : 's'}`;
  return (
    <Modal closeLabel="Close" wide title={`Add candidates to ${batch.name}`} onClose={() => !busy && onClose()}>
      {error ? <RefusedNotice message={error} students={about} /> : null}
      <p>
        Students approved by the Auditor and waiting for a batch, of <b>{district?.name ?? 'its district'}</b>, with every document
        verified. The batch has {places}: tick up to {remaining}. They join this batch and go for officer approval.
      </p>
      {loadError ? <Notice tone="error">{loadError}</Notice> : null}
      {!rows && !loadError ? <p className="muted">Loading the students…</p> : null}
      {rows && !rows.length ? <Notice tone="info">No approved student of this district with verified documents is waiting for a batch.</Notice> : null}
      {rows?.length ? (
        <>
          <p className="hint" aria-live="polite" style={{ margin: '0 0 6px' }}>
            {n} of {remaining} selected
          </p>
          <div className="tbl-wrap run-students">
            <table className="tbl">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Select</span>
                  </th>
                  <th>Student</th>
                  <th>Registration</th>
                  <th>Centre</th>
                  <th>Technology</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const on = picked.includes(r.id);
                  const blocked = !on && full;
                  return (
                    <tr key={r.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={busy || blocked}
                          title={blocked ? `${remaining} of ${remaining} are selected` : undefined}
                          aria-label={`Add ${r.name}`}
                          onChange={() => toggle(r.id)}
                        />
                      </td>
                      <td>{r.name}</td>
                      <td className="mono">{r.registration_id ?? '—'}</td>
                      <td>{r.centre ?? '—'}</td>
                      <td>{r.technology ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {otherCentre ? (
            <p className="approve-why" role="status">
              {otherCentre}
            </p>
          ) : null}
          {otherTechnology ? (
            <p className="approve-why" role="status">
              {otherTechnology}
            </p>
          ) : null}
        </>
      ) : null}
      <div className="actions">
        <button className="btn ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {rows?.length ? (
          <button className="btn" onClick={() => void submit()} disabled={busy || !n}>
            {busy ? 'Adding…' : n ? `Add ${n} candidate${n === 1 ? '' : 's'}` : 'Add candidates'}
          </button>
        ) : null}
      </div>
    </Modal>
  );
}
