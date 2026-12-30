import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Field, Modal, Notice, PasswordInput } from '../../components/ui';
import { dissolveApprovedBatchEnabled } from '../../dissolveApprovedBatch';
import type { BatchDetail } from '../../types';
import { useCanRemove } from './BatchRemovals';

/*
 * Dissolve approved batch (POST /manage/batches/:id/dissolve-approved): the Centre Auditor permanently deletes a batch every
 * student of which is final approved, before it starts, with the whole officer history of its students (earlier batches' too);
 * its students wait for a batch again. Not "Dissolve batch" (BatchRemovals), which is for a batch whose students were all sent
 * back. The signed-in user's e-mail and password confirm it. No reason is asked: nothing would keep it. The API checks every
 * rule again.
 */

const people = (n: number) => `${n} student${n === 1 ? '' : 's'}`;

/*
 * The button, next to Start batch: only for a final approved batch that has not started, only for who may use it, and only in a
 * build that has it switched on (src/dissolveApprovedBatch.ts).
 */
export function DissolveApproved({ batch }: { batch: BatchDetail }) {
  const allowed = useCanRemove();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  if (!dissolveApprovedBatchEnabled() || !allowed || batch.run?.status !== 'NOT_STARTED' || !batch.run.ready) return null;
  return (
    <>
      <button type="button" className="btn danger sm" onClick={() => setOpen(true)}>
        Dissolve approved batch
      </button>
      {open ? (
        <DissolveApprovedDialog
          batch={batch}
          onClose={() => setOpen(false)}
          onDone={(message) => navigate('/manage/batches', { state: { notice: message } })}
        />
      ) : null}
    </>
  );
}

export function DissolveApprovedDialog({
  batch,
  onClose,
  onDone,
}: {
  batch: BatchDetail;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [email, setEmail] = useState('');
  /* Typed by the user: read-only (so no browser fills it) until they click or tab into it. */
  const [emailArmed, setEmailArmed] = useState(false);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const n = batch.members.length;

  const confirm = async () => {
    const missing: Record<string, string> = {};
    if (!email.trim()) missing.email = 'Email or username is required';
    if (!password) missing.password = 'Password is required';
    setErrors(missing);
    setError('');
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      const res = await api<{ id: string; code: string; name: string; students: number }>(
        `/manage/batches/${encodeURIComponent(batch.id)}/dissolve-approved`,
        { method: 'POST', realm: 'manage', body: { email: email.trim(), password } },
      );
      const s = res.data.students;
      onDone(`Batch ${res.data.name} (${res.data.code}) was dissolved. Its ${people(s)} ${s === 1 ? 'waits' : 'wait'} for a batch again.`);
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields() : {};
      if (fields.email || fields.password) setErrors(fields);
      else setError(e instanceof Error && e.message ? e.message : 'Could not dissolve the batch');
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <Modal closeLabel="Close" alert title={`Dissolve approved batch ${batch.name}?`} onClose={() => !busy && onClose()}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p>
        The batch <b>{batch.name}</b> ({batch.code}) with its <b>{people(n)}</b> is permanently deleted, together with its approval
        history. <b>This cannot be undone.</b>
      </p>
      <p>
        Every earlier officer approval, rejection and rejection reason of these students is deleted too, also from the batches they
        were in before.
      </p>
      <p>
        The students keep their forms, documents and the Auditor&apos;s approval, and wait for a batch again. The officers must
        approve them again in a new batch.
      </p>
      <p>To confirm, enter the login details you are signed in with.</p>
      <Field id="dissolve-approved-email" label="Email or username" error={errors.email}>
        <input
          id="dissolve-approved-email"
          name="dissolve-approved-email-confirm"
          className="inp"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={!emailArmed}
          onFocus={() => setEmailArmed(true)}
          data-lpignore="true"
          data-1p-ignore="true"
          value={email}
          disabled={busy}
          aria-invalid={errors.email ? true : undefined}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field id="dissolve-approved-password" label="Password" error={errors.password}>
        <PasswordInput
          id="dissolve-approved-password"
          noFill
          autoComplete="off"
          value={password}
          invalid={!!errors.password}
          onChange={(v) => setPassword(v)}
        />
      </Field>
      <div className="actions">
        <button className="btn ghost" onClick={onClose} disabled={busy} data-autofocus>
          Cancel
        </button>
        <button className="btn danger" onClick={() => void confirm()} disabled={busy}>
          {busy ? 'Dissolving…' : 'Yes, delete permanently'}
        </button>
      </div>
    </Modal>
  );
}
