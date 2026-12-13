import { useEffect, useState, type ReactNode } from 'react';
import { Modal } from '../../../components/ui';
import { Callout } from './common';
import { REASON_MAX, reasonIssue } from './utils';

/* The reason box of a decision: its label, the problem with what is typed, and how many characters of 500. */
function ReasonBox({
  id,
  label,
  value,
  onChange,
  problem,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  problem: string | undefined;
}) {
  const length = value.trim().length;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className="inp"
        rows={4}
        data-autofocus
        aria-required="true"
        aria-invalid={!!problem || undefined}
        aria-describedby={`${id}-count ${id}-error`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="oa-reason-foot">
        <span id={`${id}-error`} className="err" role="alert">
          {problem}
        </span>
        <span id={`${id}-count`} className={length > REASON_MAX ? 'err' : 'muted'}>
          {length} / {REASON_MAX}
        </span>
      </div>
    </div>
  );
}

interface ApproveProps {
  title: string;
  /* What is approved and where it goes next. */
  message: ReactNode;
  confirmLabel: string;
  /*
   * A second approval (rejected before at my level, ApplicationRow.reasonRequired): the reason is asked. Also asked once the
   * API says so (422), e.g. for one of a whole batch.
   */
  askReason: boolean;
  /* Several applications at once: the one reason is kept for each. */
  several?: boolean;
  busy: boolean;
  /* The API's refusal, e.g. a 422 about the reason. */
  error?: string | null;
  onApprove: (reason: string | null) => void;
  onClose: () => void;
}

/*
 * Approves one or several applications (Sarthi's ApproveModal). A second approval needs a reason (as a rejection always
 * does): it is recorded in each application's history and shown to the next levels. A first approval asks for none.
 */
export function ApproveModal({ title, message, confirmLabel, askReason, several, busy, error, onApprove, onClose }: ApproveProps) {
  const [asked, setAsked] = useState(askReason);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  /* The API asked for the reason: the box stays from now on. */
  useEffect(() => {
    if (error) setAsked(true);
  }, [error]);
  const typed = reason.trim();
  const problem = asked ? reasonIssue(reason, 'an approval reason') : undefined;
  const submit = () => {
    if (problem) {
      setTouched(true);
      return;
    }
    onApprove(asked && typed ? typed : null);
  };

  return (
    <Modal closeLabel="Close" title={title} onClose={() => !busy && onClose()}>
      <form
        noValidate
        aria-label="Approve"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p>{message}</p>
        {error ? <Callout tone="err">{error}</Callout> : null}
        {asked ? (
          <ReasonBox
            id="approve-reason"
            label={
              <>
                Approval reason{' '}
                <span className="muted">(required: rejected before, so this is a second approval{several ? '; kept for each application' : ''})</span>
              </>
            }
            value={reason}
            onChange={(v) => {
              setReason(v);
              setTouched(true);
            }}
            problem={touched ? problem : undefined}
          />
        ) : null}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy} data-autofocus={asked ? undefined : true}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={!!problem || busy}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface RejectProps {
  name: string;
  registrationId: string;
  /* Where the rejection sends the application ("With Divisional Officer"). */
  returnsTo: string | null;
  busy: boolean;
  /* The API's refusal, e.g. a 422 about the reason. */
  error?: string | null;
  onReject: (reason: string) => void;
  onClose: () => void;
}

/* Rejects one application (Sarthi's RejectModal): the reason is recorded and shown to the level it returns to. */
export function RejectModal({ name, registrationId, returnsTo, busy, error, onReject, onClose }: RejectProps) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const problem = reasonIssue(reason, 'a reason');
  const submit = () => {
    if (problem) {
      setTouched(true);
      return;
    }
    onReject(reason.trim());
  };
  return (
    <Modal closeLabel="Close" title={`Reject — ${name}`} onClose={() => !busy && onClose()}>
      <form
        noValidate
        aria-label="Reject application"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p>
          Application <span className="mono">{registrationId}</span>.{' '}
          {returnsTo ? (
            <>
              After the rejection: <b>{returnsTo}</b>.{' '}
            </>
          ) : null}
          The other students of the batch go on.
        </p>
        {error ? <Callout tone="err">{error}</Callout> : null}
        <ReasonBox
          id="reject-reason"
          label={
            <>
              Reason <span className="muted">(required)</span>
            </>
          }
          value={reason}
          onChange={(v) => {
            setReason(v);
            setTouched(true);
          }}
          problem={touched ? problem : undefined}
        />
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn danger" disabled={!!problem || busy}>
            {busy ? 'Rejecting…' : 'Reject application'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
