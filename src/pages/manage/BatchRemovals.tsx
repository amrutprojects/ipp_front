import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { Field, Modal, Notice } from '../../components/ui';
import { useCan, useIsSuper } from '../../session';
import type { BatchDetail, BatchMember, RemovalsSetting } from '../../types';

/*
 * Remove from batch and Dissolve batch (the Centre Auditor's, never the Super Admin's): students the officers sent back to the
 * Auditor are taken out of a batch that has not started, or the whole batch is dissolved once every student is back with the
 * Auditor. Both need a reason (3 to 500 characters), kept in the records the Super Admin shows or hides (Settings). The
 * approval flow does not change; the API checks every rule again.
 */

export const REMOVAL_REASON_MIN = 3;
export const REMOVAL_REASON_MAX = 500;
const errorText = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message || fallback : fallback);
const people = (n: number) => `${n} student${n === 1 ? '' : 's'}`;

/* Back with the Auditor: at no stage (sent back by the officers, or with the candidate for correction). */
export const backWithAuditor = (m: BatchMember) => !!m.approval && m.approval.stage === null;

/* Who may remove and dissolve: batches.remove, and never the Super Admin (the API refuses them too). */
export function useCanRemove(): boolean {
  const can = useCan('batches.remove');
  const isSuper = useIsSuper();
  return can && !isSuper;
}

/* Whether the records are shown (GET /manage/settings/batch-removals); null while loading or when the API has none. */
export function useRemovalsSetting() {
  const [setting, setSetting] = useState<RemovalsSetting | null>(null);
  const load = useCallback(() => {
    let live = true;
    api<RemovalsSetting>('/manage/settings/batch-removals', { realm: 'manage' })
      .then((r) => live && setSetting(r.data))
      .catch(() => live && setSetting(null));
    return () => {
      live = false;
    };
  }, []);
  useEffect(load, [load]);
  return { setting, setSetting };
}

/* The reason box both dialogs share. */
function ReasonField({ id, value, error, busy, onChange }: { id: string; value: string; error: string; busy: boolean; onChange: (v: string) => void }) {
  return (
    <Field
      id={id}
      label="Reason"
      error={error}
      hint={`Why, in a few words: kept in the records of removed students and dissolved batches. ${value.trim().length}/${REMOVAL_REASON_MAX}`}
    >
      <textarea
        id={id}
        className="inp"
        rows={3}
        maxLength={REMOVAL_REASON_MAX + 20}
        value={value}
        disabled={busy}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. Documents to be corrected; the batch starts without them"
        data-autofocus
      />
    </Field>
  );
}
const reasonIssue = (reason: string) => {
  const n = reason.trim().length;
  if (n < REMOVAL_REASON_MIN) return `Enter a reason (at least ${REMOVAL_REASON_MIN} characters)`;
  if (n > REMOVAL_REASON_MAX) return `At most ${REMOVAL_REASON_MAX} characters`;
  return '';
};

/* "Remove 2 students from Nashik Batch 1?" — POST /manage/batches/:id/remove. */
export function RemoveDialog({
  batch,
  members,
  onClose,
  onDone,
}: {
  batch: BatchDetail;
  members: BatchMember[];
  onClose: () => void;
  onDone: (b: BatchDetail, message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    const issue = reasonIssue(reason);
    setReasonError(issue);
    if (issue) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<BatchDetail>(`/manage/batches/${encodeURIComponent(batch.id)}/remove`, {
        method: 'POST',
        realm: 'manage',
        body: { ids: members.map((m) => m.id), reason: reason.trim() },
      });
      onDone(
        res.data,
        `${people(members.length)} removed from ${batch.name}. They stay with the Auditor (Applicants, sent back); approved again, they wait for a batch.`,
      );
    } catch (e) {
      if (e instanceof ApiError) setReasonError(e.fields().reason ?? '');
      setError(errorText(e, 'Could not remove the students'));
      setBusy(false);
    }
  };
  return (
    <Modal closeLabel="Close" alert title={`Remove ${people(members.length)} from ${batch.name}?`} onClose={() => !busy && onClose()}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p>
        {members.map((m) => m.name).join(', ')} {members.length === 1 ? 'leaves' : 'leave'} this batch. They stay with the Auditor
        with their rejection, history and documents; approved again, they wait for a batch and can go into another one. The others
        stay in the batch, which can start once every student in it is final approved.
      </p>
      <ReasonField
        id="remove-reason"
        value={reason}
        error={reasonError}
        busy={busy}
        onChange={(v) => {
          setReason(v);
          setReasonError('');
        }}
      />
      <div className="actions">
        <button className="btn ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button className="btn danger" onClick={() => void confirm()} disabled={busy}>
          {busy ? 'Removing…' : 'Yes, remove from batch'}
        </button>
      </div>
    </Modal>
  );
}

/* "Dissolve Nashik Batch 1?" — POST /manage/batches/:id/dissolve. */
export function DissolveDialog({
  batch,
  onClose,
  onDone,
}: {
  batch: BatchDetail;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    const issue = reasonIssue(reason);
    setReasonError(issue);
    if (issue) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ id: string; code: string; name: string; students: number }>(
        `/manage/batches/${encodeURIComponent(batch.id)}/dissolve`,
        { method: 'POST', realm: 'manage', body: { reason: reason.trim() } },
      );
      const n = res.data.students;
      onDone(
        `Batch ${res.data.name} (${res.data.code}) was dissolved.${n ? ` Its ${people(n)} stay with the Auditor; approved again, they wait for a batch.` : ''}`,
      );
    } catch (e) {
      if (e instanceof ApiError) setReasonError(e.fields().reason ?? '');
      setError(errorText(e, 'Could not dissolve the batch'));
      setBusy(false);
    }
  };
  const n = batch.members.length;
  return (
    <Modal closeLabel="Close" alert title={`Dissolve ${batch.name}?`} onClose={() => !busy && onClose()}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p>
        The batch <b>{batch.name}</b> ({batch.code}) is removed from every list
        {n ? `, and its ${people(n)} leave it. They stay with the Auditor with their rejection, history and documents; approved again, they wait for a batch` : ''}.
        This cannot be undone here.
      </p>
      <ReasonField
        id="dissolve-reason"
        value={reason}
        error={reasonError}
        busy={busy}
        onChange={(v) => {
          setReason(v);
          setReasonError('');
        }}
      />
      <div className="actions">
        <button className="btn ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button className="btn danger" onClick={() => void confirm()} disabled={busy}>
          {busy ? 'Dissolving…' : 'Yes, dissolve batch'}
        </button>
      </div>
    </Modal>
  );
}

/*
 * The Super Admin's switch (Settings): shows or hides the records of removed students and dissolved batches, for everybody.
 * The records are kept either way. Hidden from anyone else.
 */
export function RemovalRecordsSwitch() {
  const isSuper = useIsSuper();
  const { setting, setSetting } = useRemovalsSetting();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  if (!isSuper || !setting) return null;
  const flip = async () => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      const res = await api<RemovalsSetting>('/manage/settings/batch-removals', {
        method: 'PUT',
        realm: 'manage',
        body: { visible: !setting.visible },
      });
      setSetting(res.data);
      setDone(res.data.visible ? 'The removal records are shown.' : 'The removal records are hidden.');
    } catch (e) {
      setError(errorText(e, 'Could not save'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" aria-labelledby="removal-records-title">
      <h2 id="removal-records-title">Removed students and dissolved batches</h2>
      <p className="sub">
        On: the table of students removed from batches and of dissolved batches, with the reasons, is shown under Batches to the
        Centre Auditors (their centres) and to you. Off: the table and its link are hidden. The records are kept either way.
      </p>
      <div className="oa-chain-row">
        <b>Show the removal records</b>
        <button
          type="button"
          role="switch"
          aria-checked={setting.visible}
          aria-label="Show the removal records"
          className={setting.visible ? 'switch on' : 'switch'}
          disabled={busy}
          onClick={() => void flip()}
        >
          <span className="switch-track" aria-hidden="true" />
          {setting.visible ? 'On' : 'Off'}
        </button>
      </div>
      <div aria-live="polite">{done ? <Notice tone="ok">{done}</Notice> : null}</div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {setting.updated_by ? <p className="muted fs12">Last changed by {setting.updated_by}.</p> : null}
    </section>
  );
}
