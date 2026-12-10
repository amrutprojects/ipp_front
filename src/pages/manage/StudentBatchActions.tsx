import { useCallback, useEffect, useId, useState } from 'react';
import { api, ApiError } from '../../api';
import { Field, fmtDate, Modal, Notice } from '../../components/ui';
import type { ActionState, ApprovalActions, BatchOption, BatchOptions, BatchRef, BatchTransfer } from '../../types';

/*
 * Clear history and Change batch of one student (an ADMIN's; a VIEWER never sees them), on a batch's students and on the
 * student's page. Whether each one is on is decided by the API (approval.actions): an action that is off stays visible,
 * disabled, with the reason as its tooltip and as its description for screen readers. Every write is checked again by the API.
 */

/* A student's action button; off = disabled with why (tooltip and screen-reader text). */
export function ActionButton({ label, name, state, onClick }: { label: string; name: string; state: ActionState; onClick: () => void }) {
  const whyId = useId();
  const off = !state.allowed;
  const why = off ? (state.reason ?? undefined) : undefined;
  return (
    /* A disabled button takes no pointer events in every browser: the tooltip is also on the wrapper. */
    <span className={off ? 'act-wrap off' : 'act-wrap'} title={why}>
      <button
        type="button"
        className="btn ghost sm"
        disabled={off}
        title={why}
        aria-label={`${label} of ${name}`}
        aria-describedby={why ? whyId : undefined}
        onClick={onClick}
      >
        {label}
      </button>
      {why ? (
        <span id={whyId} className="sr-only">
          {why}
        </span>
      ) : null}
    </span>
  );
}

/* The two buttons and their dialogs. `onDone` gets the message to show once a change is saved (then the page reloads). */
export function StudentActions({
  id,
  name,
  actions,
  onDone,
}: {
  id: string;
  name: string;
  actions: ApprovalActions;
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState<'clear' | 'move' | null>(null);
  const done = (message: string) => {
    setOpen(null);
    onDone(message);
  };
  return (
    <>
      <ActionButton label="Clear history" name={name} state={actions.clear_history} onClick={() => setOpen('clear')} />
      <ActionButton label="Change batch" name={name} state={actions.change_batch} onClick={() => setOpen('move')} />
      {open === 'clear' ? <ClearHistoryDialog id={id} name={name} onClose={() => setOpen(null)} onDone={done} /> : null}
      {open === 'move' ? <ChangeBatchDialog id={id} name={name} onClose={() => setOpen(null)} onDone={done} /> : null}
    </>
  );
}

const errorText = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message || fallback : fallback);

/*
 * "Are you sure?" before clearing a student's approval and rejection history — POST /manage/applicants/:id/history/clear.
 * The records are kept for audit; the stage, the batch, the form and the documents do not change.
 */
export function ClearHistoryDialog({ id, name, onClose, onDone }: { id: string; name: string; onClose: () => void; onDone: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      await api<{ events: number; returns: number }>(`/manage/applicants/${encodeURIComponent(id)}/history/clear`, {
        method: 'POST',
        realm: 'manage',
        body: {},
      });
      onDone(`The approval history of ${name} was cleared.`);
    } catch (e) {
      setError(errorText(e, 'Could not clear the history'));
      setBusy(false);
    }
  };
  return (
    <Modal alert title={`Clear the approval history of ${name}?`} onClose={() => !busy && onClose()}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p>
        The approval and rejection history of <b>{name}</b> will be cleared, for the officers too. The records are kept for audit and this cannot be
        undone here. The student keeps the same stage, batch, details and documents.
      </p>
      <div className="actions">
        <button className="btn ghost" onClick={onClose} disabled={busy} data-autofocus>
          Cancel
        </button>
        <button className="btn danger" onClick={() => void confirm()} disabled={busy}>
          {busy ? 'Clearing…' : 'Yes, clear history'}
        </button>
      </div>
    </Modal>
  );
}

const places = (n: number) => `${n} place${n === 1 ? '' : 's'} free`;
/* "Batch 005 (IPP-B-0005) — 29 / 30 — 1 place free — 28 of 29 final approved". */
export const optionLabel = (b: BatchOption) =>
  `${b.name} (${b.code}) — ${b.students} / ${b.size} — ${places(b.remaining)} — ${b.final_approved} of ${b.students} final approved`;
const centreText = (b: BatchOption) => `${b.centre.name}${b.centre.code ? ` (${b.centre.code})` : ''}`;

/*
 * Move a student to another batch: the current batch, the batches it can go to (GET /manage/applicants/:id/batch-options: not
 * started, of the student's district — that of the form now, which may differ from the batch's — with a free place), then "Move … from … to …?" — POST /manage/applicants/:id/batch.
 */
export function ChangeBatchDialog({ id, name, onClose, onDone }: { id: string; name: string; onClose: () => void; onDone: (message: string) => void }) {
  const [data, setData] = useState<BatchOptions | null>(null);
  const [loadError, setLoadError] = useState('');
  const [chosen, setChosen] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    let live = true;
    setLoadError('');
    api<BatchOptions>(`/manage/applicants/${encodeURIComponent(id)}/batch-options`, { realm: 'manage' })
      .then((r) => {
        if (!live) return;
        setData(r.data);
        /* A batch no longer offered (it filled up meanwhile) is not kept as the choice. */
        setChosen((c) => (r.data.options.some((o) => o.id === c) ? c : ''));
      })
      .catch((e) => live && setLoadError(errorText(e, 'Could not load the batches')));
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(load, [load]);

  const to = data?.options.find((o) => o.id === chosen) ?? null;
  const confirm = async () => {
    if (!to) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<{ from: Pick<BatchRef, 'id' | 'name'>; to: Pick<BatchRef, 'id' | 'name'> }>(
        `/manage/applicants/${encodeURIComponent(id)}/batch`,
        { method: 'POST', realm: 'manage', body: { batch_id: to.id } },
      );
      onDone(`${name} was moved from ${res.data.from?.name ?? data?.current.name} to ${res.data.to?.name ?? to.name}.`);
    } catch (e) {
      setError(errorText(e, 'Could not change the batch'));
      setBusy(false);
    }
  };

  if (step === 2 && data && to)
    return (
      <Modal key="confirm" alert title={`Move ${name} from ${data.current.name} to ${to.name}?`} onClose={() => !busy && onClose()}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <p>
          <b>{name}</b> leaves {data.current.name} ({data.current.code}) and joins <b>{to.name}</b> ({to.code}), at {centreText(to)}. The
          stage and the approval history stay as they are; the officers see the new batch.
        </p>
        <div className="actions">
          <button
            className="btn ghost"
            onClick={() => {
              setStep(1);
              /* After a refusal the batches may have changed (e.g. the chosen one is full now). */
              if (error) {
                setError('');
                load();
              }
            }}
            disabled={busy}
          >
            Back
          </button>
          <button className="btn" onClick={() => void confirm()} disabled={busy} data-autofocus>
            {busy ? 'Moving…' : 'Yes, move'}
          </button>
        </div>
      </Modal>
    );

  const current = data?.current;
  return (
    <Modal key="choose" title={`Change the batch of ${name}`} onClose={onClose}>
      {loadError ? <Notice tone="error">{loadError}</Notice> : null}
      {!data && !loadError ? <p className="muted">Loading the batches…</p> : null}
      {current ? (
        <div className="change-batch-current" role="group" aria-label="Current batch">
          <b>Current batch</b>
          <div>
            {current.name} <span className="mono">({current.code})</span>
          </div>
          <div className="hint">
            Centre: {centreText(current)} · {current.students} / {current.size} students
          </div>
        </div>
      ) : null}
      {data && !data.options.length ? (
        <Notice tone="info">No other batch of {data.district?.name ?? 'this district'} has a free place.</Notice>
      ) : null}
      {data?.options.length ? (
        <Field
          id="change-batch-to"
          label="Move to batch"
          hint={`Batches of ${data.district?.name ?? current?.district?.name ?? 'the student’s district'} that have not started and have a free place.`}
        >
          <select id="change-batch-to" className="inp" value={chosen} onChange={(e) => setChosen(e.target.value)} data-autofocus>
            <option value="">Choose a batch</option>
            {data.options.map((o) => (
              <option key={o.id} value={o.id}>
                {optionLabel(o)}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {to ? (
        <p className="hint" style={{ marginTop: 8 }}>
          Centre: {centreText(to)} · {to.final_approved} of {to.students} final approved
          {to.students > 0 && to.final_approved === to.students
            ? `. Its other students are all final approved: it cannot start until ${name} is final approved too.`
            : ''}
        </p>
      ) : null}
      <div className="actions">
        <button className="btn ghost" onClick={onClose}>
          {data && !data.options.length ? 'Close' : 'Cancel'}
        </button>
        {data?.options.length ? (
          <button className="btn" onClick={() => setStep(2)} disabled={!to}>
            Continue
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

const batchCell = (b: BatchRef | null | undefined) =>
  b ? (
    <>
      {b.name}
      {b.code ? <div className="hint mono">{b.code}</div> : null}
    </>
  ) : (
    '—'
  );

/*
 * Every move of the student to another batch, oldest first (GET /manage/applicants/:id/batch-transfers). ADMIN only: the
 * caller renders it only for an ADMIN, so a VIEWER never asks for it. `version` changes after a move: it is loaded again.
 */
export function BatchTransfersCard({ id, version }: { id: string; version: number }) {
  const [rows, setRows] = useState<BatchTransfer[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    api<BatchTransfer[]>(`/manage/applicants/${encodeURIComponent(id)}/batch-transfers`, { realm: 'manage' })
      .then((r) => live && setRows(r.data ?? []))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [id, version]);
  return (
    <section className="card" aria-label="Batch transfer history">
      <h3>Batch transfer history</h3>
      {rows === null && failed ? (
        <p className="err">Could not load the batch transfers.</p>
      ) : rows === null ? (
        <p className="muted">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No batch transfers.</p>
      ) : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Original batch</th>
                <th>From</th>
                <th>To</th>
                <th>When</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>{batchCell(t.original_batch)}</td>
                  <td>{batchCell(t.from_batch)}</td>
                  <td>{batchCell(t.to_batch)}</td>
                  <td className="nowrap">{fmtDate(t.at)}</td>
                  <td>{t.by ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
