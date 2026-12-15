import { useEffect, useId, useRef, useState } from 'react';
import { api, ApiError } from '../../api';
import { ddmmyyyy, Field, fmtDate, Modal, Notice, PasswordInput } from '../../components/ui';
import { useCan, useIsSuper } from '../../session';
import type { Batch, BatchDetail, BatchExecution, BatchRunEntry } from '../../types';
import { isPlanDate, plusMonths } from './batchPlan';

/*
 * Where a batch is, and starting or ending it (POST /manage/batches/:id/start and /end). A batch starts once every student in
 * it now is final approved, however many of its saved capacity that is (run.ready; run.ready_reason says why
 * not, next to the disabled Start); the Auditor confirms with Yes, then with their e-mail and password and, to start it, the
 * batch's start and end dates (days, as saved for the batch and editable: the start today or later), or, to end it, the day
 * it ended: not before its end date (a batch is not ended early: End waits for run.ends_from), filled in with that end date
 * and editable up to today. Every start and end is kept with the batch's dates then (the batch's history).
 */

type Action = 'START' | 'END';

/* Who may start and end a batch: batches.run, and never the Super Admin (the API refuses them too). */
export function useCanRun(): boolean {
  const can = useCan('batches.run');
  const isSuper = useIsSuper();
  return can && !isSuper;
}

/* The Batch Execution Status, as the Batches list, its filter and the batch page name it. */
export const EXECUTION_LABEL: Record<BatchExecution, string> = {
  NOT_STARTED: 'Batch Created',
  READY: 'Ready to Start',
  SCHEDULED: 'Batch Scheduled',
  ONGOING: 'Batch Ongoing',
  END_DUE: 'End Date Reached',
  ENDED: 'Batch Ended',
};

/* The batch's execution status (from an older API without it: from whether it started, ended or may start). */
export function executionOf(b: Batch): BatchExecution {
  const run = b.run;
  if (run?.execution) return run.execution;
  if (!run || run.status === 'NOT_STARTED') return run?.ready ? 'READY' : 'NOT_STARTED';
  return run.status;
}

/* The batch's flag: its execution status, coloured by it. */
export function runLabel(b: Batch): { label: string; tone: string } {
  const execution = executionOf(b);
  return { label: EXECUTION_LABEL[execution], tone: execution };
}

/* The dates behind the execution status: when it was made, starts, runs, reached its end date or ended. */
export function executionDates(b: Batch): string {
  const execution = executionOf(b);
  if (execution === 'NOT_STARTED' || execution === 'READY') return `Created ${ddmmyyyy(b.created_at)}`;
  if (execution === 'SCHEDULED') return b.start_date ? `Starts ${ddmmyyyy(b.start_date)}` : '';
  if (execution === 'END_DUE') {
    const due = b.end_date ?? b.run?.ends_from;
    return due ? `End date ${ddmmyyyy(due)} reached: to be ended` : 'To be ended';
  }
  if (!b.start_date) return '';
  return `${ddmmyyyy(b.start_date)} to ${b.end_date ? ddmmyyyy(b.end_date) : '—'}`;
}

/* The batch's flag with when it started or ended, and the button that starts or ends it (an admin's). */
export function BatchRunCell({ batch, canEdit, onChanged }: { batch: Batch; canEdit: boolean; onChanged: (b: BatchDetail) => void }) {
  const [action, setAction] = useState<Action | null>(null);
  const whyId = useId();
  const endWhyId = useId();
  const run = batch.run;
  if (!run) return <span className="muted">—</span>;
  const { label, tone } = runLabel(batch);
  /* An ongoing batch before its end date: not ended early. */
  const endsLater = run.status === 'ONGOING' && !!run.ends_from && programToday() < run.ends_from;
  const endsLaterText = endsLater ? `This batch can be ended from ${ddmmyyyy(run.ends_from!)}, its end date.` : '';
  return (
    <div className="run-cell">
      <span className={`badge run-${tone}`}>{label}</span>
      {executionDates(batch) ? <div className="hint run-dates">{executionDates(batch)}</div> : null}
      {run.status === 'NOT_STARTED' ? (
        run.ready ? (
          <div className="hint">Every student is final approved: the batch can start.</div>
        ) : (
          <div className="hint" id={whyId}>
            {run.ready_reason ||
              `Starts once all ${batch.students} student${batch.students === 1 ? ' is' : 's are'} final approved (${batch.stages.APPROVED} now)`}
          </div>
        )
      ) : (
        <>
          <div className="hint">
            Started{run.started_by ? ` · ${run.started_by}` : ''}
          </div>
          {run.status === 'ENDED' ? (
            <div className="hint">
              Ended{run.ended_by ? ` · ${run.ended_by}` : ''}
            </div>
          ) : null}
        </>
      )}
      {/* Not ready: disabled, with why (the hint above, also its tooltip). */}
      {canEdit && run.status === 'NOT_STARTED' ? (
        <button
          type="button"
          className="btn sm"
          disabled={!run.ready}
          title={run.ready ? undefined : (run.ready_reason ?? undefined)}
          aria-describedby={run.ready ? undefined : whyId}
          onClick={() => setAction('START')}
        >
          Start batch
        </button>
      ) : null}
      {canEdit && run.status === 'ONGOING' ? (
        <>
          {endsLater ? (
            <div className="hint" id={endWhyId}>
              {endsLaterText}
            </div>
          ) : null}
          <button
            type="button"
            className="btn ghost sm"
            disabled={endsLater}
            title={endsLater ? endsLaterText : undefined}
            aria-describedby={endsLater ? endWhyId : undefined}
            onClick={() => setAction('END')}
          >
            End batch
          </button>
        </>
      ) : null}
      {action ? (
        <BatchRunDialog
          batch={batch}
          action={action}
          onClose={() => setAction(null)}
          onDone={(b) => {
            setAction(null);
            onChanged(b);
          }}
        />
      ) : null}
    </div>
  );
}

/* Today where the program is run (Asia/Kolkata, as the API counts it), YYYY-MM-DD. */
export const programToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/*
 * The dates the Start dialog opens with: the batch's own, as saved (when it was made, or edited since), also a start date that
 * is past (shown with its error, to be changed before it starts). One the batch does not have: today for the start, three
 * months after the start for the end (as a new batch's end date is filled in). saved = the batch had that date.
 */
export function startDates(
  b: Pick<Batch, 'start_date' | 'end_date'>,
  today: string = programToday(),
): { from: string; to: string; savedFrom: boolean; savedTo: boolean } {
  const savedFrom = !!b.start_date && isPlanDate(b.start_date);
  const savedTo = !!b.end_date && isPlanDate(b.end_date);
  const from = savedFrom ? b.start_date! : today;
  return { from, to: savedTo ? b.end_date! : plusMonths(from, 3), savedFrom, savedTo };
}

/* What is wrong with the From and To dates of a start ({} = fine). */
export function startDateIssues(from: string, to: string, today: string = programToday()): Record<string, string> {
  const e: Record<string, string> = {};
  if (!from) e.start_date = 'Start date is required';
  else if (!isPlanDate(from)) e.start_date = 'Enter a valid start date';
  else if (from < today) e.start_date = 'The start date cannot be before today: choose today or a later date.';
  if (!to) e.end_date = 'End date is required';
  else if (!isPlanDate(to)) e.end_date = 'Enter a valid end date';
  else if (isPlanDate(from) && to <= from) e.end_date = 'End date must be after the start date';
  return e;
}

/*
 * The day the End dialog opens with: the batch's end date as set at the start, else the first day it may end, else today.
 * from = the earliest end date it may be given (run.ends_from; '' when the API does not say).
 */
export function endDay(b: Pick<Batch, 'end_date' | 'run'>, today: string = programToday()): { day: string; from: string } {
  const from = b.run?.ends_from ?? '';
  const day = b.end_date && isPlanDate(b.end_date) ? b.end_date : from || today;
  return { day, from };
}

/* What is wrong with the day a batch ended ('' = fine): given, a day, not after today, not before its end date. */
export function endDayIssue(day: string, from: string, hasEndDate: boolean, today: string = programToday()): string {
  if (!day) return 'End date is required';
  if (!isPlanDate(day)) return 'Enter a valid end date';
  if (day > today) return 'The end date cannot be after today.';
  if (from && day < from)
    return hasEndDate
      ? `The end date cannot be before ${ddmmyyyy(from)}, the end date set when the batch started.`
      : 'The end date must be after the start date.';
  return '';
}

/*
 * Step 1: "Are you sure?" with the students of the batch and where each one is; No closes, Yes goes on. Step 2: the
 * signed-in user's e-mail and password and, to start, the batch's start and end dates, to end, the day it ended (days, no
 * time); a wrong password or date is shown at its field.
 */
export function BatchRunDialog({
  batch,
  action,
  onClose,
  onDone,
}: {
  batch: Batch;
  action: Action;
  onClose: () => void;
  onDone: (b: BatchDetail) => void;
}) {
  const verb = action === 'START' ? 'start' : 'end';
  const [step, setStep] = useState<1 | 2>(1);
  const [detail, setDetail] = useState<BatchDetail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /* The end: the batch's end date as set at the start, editable to a later day up to today. */
  const [ending] = useState(() => endDay(batch));
  const [ended, setEnded] = useState(ending.day);
  /*
   * The start: the batch's dates as saved, editable. An end date the batch did not have follows the start date (three
   * months on) until it is typed; a saved one stays as it is.
   */
  const [today] = useState(programToday);
  const [opened] = useState(() => startDates(batch, today));
  const [dates, setDates] = useState({ from: opened.from, to: opened.to });
  const filledTo = useRef(opened.savedTo ? '' : opened.to);
  /* A date changed: what the API said of the dates no longer holds. */
  const changeDates = (next: { from: string; to: string }) => {
    setDates(next);
    setErrors((e) => {
      const rest = { ...e };
      delete rest.start_date;
      delete rest.end_date;
      return rest;
    });
  };
  const setFrom = (from: string) => {
    if (!isPlanDate(from) || (dates.to && dates.to !== filledTo.current)) return changeDates({ ...dates, from });
    filledTo.current = plusMonths(from, 3);
    changeDates({ from, to: filledTo.current });
  };
  /* The e-mail is typed by the user: read-only (so no browser fills it) until they click or tab into it. */
  const [emailArmed, setEmailArmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /* Told as soon as the dialog shows them (a saved start date that is past), and again on Start. */
  const dateIssues = action === 'START' ? startDateIssues(dates.from, dates.to, today) : {};
  const endIssue = action === 'END' ? endDayIssue(ended, ending.from, !!batch.end_date, today) : '';

  useEffect(() => {
    let live = true;
    api<BatchDetail>(`/manage/batches/${encodeURIComponent(batch.id)}`, { realm: 'manage' })
      .then((res) => live && setDetail(res.data))
      .catch((e) => live && setLoadError(e instanceof Error ? e.message : 'Could not load the students of the batch'));
    return () => {
      live = false;
    };
  }, [batch.id]);

  const submit = async () => {
    const missing: Record<string, string> = {};
    if (!email.trim()) missing.email = 'Email is required';
    if (!password) missing.password = 'Password is required';
    if (action === 'START') Object.assign(missing, startDateIssues(dates.from, dates.to, today));
    else if (endIssue) missing.end_date = endIssue;
    setErrors(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    setError('');
    try {
      const res = await api<BatchDetail>(`/manage/batches/${encodeURIComponent(batch.id)}/${verb}`, {
        method: 'POST',
        realm: 'manage',
        body:
          action === 'START'
            ? { email: email.trim(), password, start_date: dates.from, end_date: dates.to }
            : { email: email.trim(), password, end_date: ended },
      });
      onDone(res.data);
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields() : {};
      if (Object.keys(fields).length) setErrors(fields);
      else setError(e instanceof Error ? e.message : `Could not ${verb} the batch`);
      setPassword('');
      setBusy(false);
    }
  };

  const title =
    step === 1
      ? `${action === 'START' ? 'Start' : 'End'} batch ${batch.code ?? batch.name}?`
      : `${action === 'START' ? 'Start' : 'End'} batch: please confirm`;
  return (
    <Modal closeLabel="Close" alert wide title={title} onClose={() => !busy && onClose()}>
      {step === 1 ? (
        <>
          <p>
            Are you sure you want to {verb} <b>{batch.name}</b>
            {batch.code ? ` (${batch.code})` : ''}? It has these students:
          </p>
          {loadError ? <Notice tone="error">{loadError}</Notice> : null}
          {!detail && !loadError ? <p className="muted">Loading the students…</p> : null}
          {detail ? (
            <div className="tbl-wrap run-students">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Student</th>
                    <th>Registration</th>
                    <th>Approval status</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.members.map((m, i) => (
                    <tr key={m.id}>
                      <td>{i + 1}</td>
                      <td>{m.name}</td>
                      <td className="mono">{m.registration_id ?? '—'}</td>
                      <td>
                        {m.final_verified ? (
                          <span className="badge run-READY">Final approved</span>
                        ) : (
                          <span className="badge">{m.approval?.stage_label ?? 'With the Auditor'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="actions">
            <button className="btn ghost" onClick={onClose} data-autofocus>
              No
            </button>
            <button className="btn" onClick={() => setStep(2)} disabled={!detail}>
              Yes, continue
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            {action === 'START'
              ? "To start the batch, confirm your login details: the e-mail and password you are signed in with, and the batch's start and end dates (as set for the batch; you can change them)."
              : "To end the batch, confirm your login details: the e-mail and password you are signed in with, and the batch's end date (as set when it started; you can change it to a later day, up to today)."}
          </p>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field id="run-email" label="Email" error={errors.email}>
            <input
              id="run-email"
              name="run-email-confirm"
              className="inp"
              type="text"
              inputMode="email"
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
          <Field id="run-password" label="Password" error={errors.password}>
            <PasswordInput
              id="run-password"
              noFill
              autoComplete="off"
              value={password}
              invalid={!!errors.password}
              onChange={(v) => setPassword(v)}
            />
          </Field>
          {action === 'START' ? (
            <>
              <Field
                id="run-start"
                label="Start date"
                hint={opened.savedFrom ? 'As set for this batch; you can change it. Today or a later date.' : 'Not set for this batch: today is filled in.'}
                error={errors.start_date || dateIssues.start_date}
              >
                <input
                  id="run-start"
                  className="inp"
                  type="date"
                  min={today}
                  value={dates.from}
                  disabled={busy}
                  aria-invalid={errors.start_date || dateIssues.start_date ? true : undefined}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </Field>
              <Field
                id="run-end"
                label="End date"
                hint={
                  opened.savedTo
                    ? 'As set for this batch; you can change it. After the start date.'
                    : 'Not set for this batch: three months after the start date is filled in.'
                }
                error={errors.end_date || dateIssues.end_date}
              >
                <input
                  id="run-end"
                  className="inp"
                  type="date"
                  min={isPlanDate(dates.from) ? dates.from : today}
                  value={dates.to}
                  disabled={busy}
                  aria-invalid={errors.end_date || dateIssues.end_date ? true : undefined}
                  onChange={(e) => changeDates({ ...dates, to: e.target.value })}
                />
              </Field>
            </>
          ) : (
            <Field
              id="run-end-date"
              label="End date"
              hint={
                batch.end_date
                  ? `As set when the batch started (${ddmmyyyy(batch.end_date)}); you can change it to a later day, up to today.`
                  : 'Not set for this batch: a day after its start date, up to today.'
              }
              error={errors.end_date || endIssue}
            >
              <input
                id="run-end-date"
                className="inp"
                type="date"
                min={ending.from || undefined}
                max={today}
                value={ended}
                disabled={busy}
                aria-invalid={errors.end_date || endIssue ? true : undefined}
                onChange={(e) => {
                  setEnded(e.target.value);
                  setErrors(({ end_date: _, ...rest }) => rest);
                }}
              />
            </Field>
          )}
          <div className="actions">
            <button className="btn ghost" onClick={() => setStep(1)} disabled={busy}>
              Back
            </button>
            <button className="btn" onClick={() => void submit()} disabled={busy}>
              {busy ? (action === 'START' ? 'Starting…' : 'Ending…') : action === 'START' ? 'Start batch' : 'End batch'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

/*
 * Every start and end of the batch, oldest first, with the batch's start and end dates as they were set then ("—" on the
 * ones recorded before those were kept), when it was recorded, and by whom.
 */
export function BatchRunHistory({ runs }: { runs: BatchRunEntry[] | undefined }) {
  if (!runs) return null;
  return (
    <section aria-labelledby="batch-runs-title">
      <h3 id="batch-runs-title" style={{ margin: '18px 0 8px' }}>
        Start and end history
      </h3>
      {runs.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>What</th>
                <th>Start date</th>
                <th>End date</th>
                <th>Recorded on</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r, i) => (
                <tr key={i}>
                  <td>
                    <span className={`badge run-${r.action === 'START' ? 'ONGOING' : 'ENDED'}`}>
                      {r.action === 'START' ? 'Batch started' : 'Batch ended'}
                    </span>
                  </td>
                  <td>{r.start_date ? ddmmyyyy(r.start_date) : '—'}</td>
                  <td>{r.end_date ? ddmmyyyy(r.end_date) : '—'}</td>
                  <td>{fmtDate(r.recorded_at)}</td>
                  <td>{r.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Not started yet.</p>
      )}
    </section>
  );
}
