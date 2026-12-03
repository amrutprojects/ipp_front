import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../../api';
import { Field, fmtDate, Modal, Notice } from '../../components/ui';
import { FOLLOW_UP_NOTE_MAX, type Applicant, type FollowUp, type FollowUpChoice, type FollowUpStatus } from '../../types';

/*
 * Follow-up of one student: record a status (the ones switched on in Masters → Dropdown lists → Follow-up status) with an
 * optional note, and see every earlier follow-up (newest first, who recorded it and when). Each save adds to the history.
 */
export default function FollowUpDialog({
  applicant,
  onClose,
  onSaved,
  readOnly = false,
}: {
  applicant: Applicant;
  onClose: () => void;
  onSaved: () => void;
  /* A view-only account: the history without the form to add a follow-up. */
  readOnly?: boolean;
}) {
  const [history, setHistory] = useState<FollowUp[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  /* The statuses offered now (null = not loaded yet). */
  const [choices, setChoices] = useState<FollowUpChoice[] | null>(null);
  const [choicesFailed, setChoicesFailed] = useState(false);
  /* Starts from the list row; replaced by the latest saved status once the history arrives, unless already changed. */
  const [status, setStatus] = useState<FollowUpStatus>(applicant.follow_up?.status ?? '');
  /* The student's status while it is offered; else (none yet, or switched off or deleted since) the first one offered. */
  const chosen = choices?.some((c) => c.code === status) ? status : (choices?.[0]?.code ?? '');
  const touched = useRef(false);
  /* Once a save has started, its answer is the history; a slower first load must not overwrite it. */
  const saving = useRef(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = `/manage/applicants/${applicant.id}/follow-ups`;

  useEffect(() => {
    let live = true;
    api<FollowUp[]>(url, { realm: 'manage' })
      .then((r) => {
        if (!live || saving.current) return;
        setHistory(r.data);
        if (!touched.current) setStatus(r.data[0]?.status ?? '');
      })
      .catch(() => live && !saving.current && setHistoryFailed(true));
    return () => {
      live = false;
    };
  }, [url]);

  useEffect(() => {
    if (readOnly) return;
    let live = true;
    api<FollowUpChoice[]>('/manage/follow-up-statuses', { realm: 'manage' })
      .then((r) => live && setChoices(r.data ?? []))
      .catch(() => live && setChoicesFailed(true));
    return () => {
      live = false;
    };
  }, [readOnly]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !chosen) return;
    saving.current = true;
    setError('');
    setFieldErrors({});
    setSaved(false);
    setBusy(true);
    try {
      const res = await api<FollowUp[]>(url, { method: 'POST', realm: 'manage', body: { status: chosen, note: note.trim() || undefined } });
      setHistory(res.data);
      setHistoryFailed(false);
      setNote('');
      setSaved(true);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.details.length) setFieldErrors(err.fields());
      setError(err instanceof Error ? err.message : 'Could not save the follow-up');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Follow-up – ${applicant.name}`} onClose={() => !busy && onClose()}>
      <p className="fu-contact">
        <span className={`badge ${applicant.stage}`}>{applicant.stage_label}</span>{' '}
        <a href={`tel:${applicant.mobile_number}`}>{applicant.mobile_number}</a> ·{' '}
        <a href={`mailto:${applicant.email}`}>{applicant.email}</a>
      </p>
      {readOnly ? (
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose} data-autofocus>
            Close
          </button>
        </div>
      ) : (
        <form onSubmit={save} noValidate>
          {error ? <Notice tone="error">{error}</Notice> : null}
          {saved ? <Notice tone="ok">Follow-up saved.</Notice> : null}
          {choices?.length === 0 ? (
            <Notice tone="warn">
              No follow-up status is switched on. Add one, or switch one on, in Masters → Dropdown lists → Follow-up status.
            </Notice>
          ) : null}
          <div className="grid one">
            <Field
              id="fu-status"
              label="Follow-up status"
              error={
                fieldErrors.status ||
                (choicesFailed ? 'Could not load the follow-up statuses. Close and open the follow-up again.' : undefined)
              }
            >
              <select
                id="fu-status"
                className="inp"
                value={chosen}
                disabled={!choices?.length}
                onChange={(e) => {
                  touched.current = true;
                  setStatus(e.target.value);
                  setSaved(false);
                }}
                data-autofocus
              >
                {choices === null ? <option value="">{choicesFailed ? '—' : 'Loading…'}</option> : null}
                {(choices ?? []).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="fu-note"
              label="Note"
              required={false}
              error={fieldErrors.note}
              hint={`What was discussed, the next step, a callback time… (${note.length}/${FOLLOW_UP_NOTE_MAX})`}
            >
              <textarea
                id="fu-note"
                className="inp"
                rows={3}
                maxLength={FOLLOW_UP_NOTE_MAX}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setSaved(false);
                }}
                placeholder="e.g. Called at 11 am, will upload documents by Friday"
              />
            </Field>
          </div>
          <div className="actions">
            <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
              Close
            </button>
            <button type="submit" className="btn" disabled={busy || !chosen}>
              {busy ? 'Saving…' : 'Save follow-up'}
            </button>
          </div>
        </form>
      )}

      <section className="fu-history" aria-labelledby="fu-history-title">
        <h4 id="fu-history-title">History</h4>
        {history === null && historyFailed ? (
          <p className="err">Could not load the history. Close and open the follow-up again.</p>
        ) : history === null ? (
          <p className="muted">Loading…</p>
        ) : history.length === 0 ? (
          <p className="muted">No follow-up recorded yet.</p>
        ) : (
          <ol>
            {history.map((f, i) => (
              <li key={`${f.at}-${i}`}>
                <div className="row">
                  <span className={`badge fu-${f.status}`}>{f.status_label}</span>
                  <span className="hint">
                    {fmtDate(f.at)}
                    {f.by ? ` · ${f.by}` : ''}
                  </span>
                </div>
                {f.note ? <p className="fu-note-full">{f.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </Modal>
  );
}
