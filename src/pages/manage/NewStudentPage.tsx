import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { Field, Notice, useOptions } from '../../components/ui';
import { useManage } from '../../session';
import type { Admin, Options } from '../../types';
import { emailIssue, mobileIssue, nameIssue } from '../../validation';
import { ManageShell } from './ManageLayout';

/* The answer of POST /manage/applicants/new: the student's account, and the centre it belongs to. */
export interface NewApplicant {
  id: string;
  centre_id: string | null;
}

export const fillPath = (id: string) => `/manage/students/${encodeURIComponent(id)}/fill`;

const EMPTY = { first_name: '', middle_name: '', last_name: '', email: '', mobile_number: '', centre_id: '' };
export type AccountValues = typeof EMPTY;

/* A centre the user may register a student at. */
interface CentreChoice {
  id: string;
  name: string;
}

/*
 * The centres of the signed-in user: their own, or every active centre (GET /edp/options) for a user of all centres. The
 * centre is asked only when this is not exactly one centre; with one, the server uses the user's own.
 */
export function centresOf(user: Admin | null, options: Options | null): { choices: CentreChoice[]; ask: boolean } {
  const every = !user || user.all_centres || !user.centres;
  const choices = every
    ? (options?.centres ?? []).map((c) => ({ id: c.id, name: c.district_name ? `${c.name} (${c.district_name})` : c.name }))
    : user!.centres!.map((c) => ({ id: c.id, name: c.name }));
  return { choices, ask: every || user!.centres!.length !== 1 };
}

/* The checks of the student's own sign-up (RegisterPage), without the password: the student never chooses one here. */
export function accountIssues(v: AccountValues, askCentre: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  const set = (k: keyof AccountValues, issue: string | null) => issue && (e[k] = issue);
  set('first_name', nameIssue('First name', v.first_name, 100, true));
  set('middle_name', nameIssue('Middle name', v.middle_name, 100, false));
  set('last_name', nameIssue('Last name', v.last_name, 100, true));
  set('email', emailIssue(v.email));
  set('mobile_number', mobileIssue(v.mobile_number));
  if (askCentre && !v.centre_id) e.centre_id = 'Please select the centre';
  return e;
}

/*
 * New student (/manage/students/new, students.create): a student who visits the centre. Step 0 makes the student's account
 * (name, email ID, mobile number, and the centre when the user has more than one); steps 1–3 are the student's own form,
 * filled here (/manage/students/:id/fill), which can be left and continued later.
 */
export default function NewStudentPage() {
  const { user } = useManage();
  const options = useOptions();
  const navigate = useNavigate();
  const [v, setV] = useState<AccountValues>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [serverFields, setServerFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const { choices, ask } = centresOf(user, options);
  const own = !ask ? choices[0] : undefined;
  const errors = { ...(submitted ? accountIssues(v, ask) : {}), ...serverFields };

  const set = (k: keyof AccountValues) => (value: string) => {
    setV((old) => ({ ...old, [k]: value }));
    setServerFields(({ [k]: _gone, ...rest }) => rest);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSubmitted(true);
    setServerFields({});
    setFailure('');
    if (Object.keys(accountIssues(v, ask)).length) return;
    setBusy(true);
    try {
      const body = {
        first_name: v.first_name.trim(),
        middle_name: v.middle_name.trim() || undefined,
        last_name: v.last_name.trim(),
        email: v.email.trim(),
        mobile_number: v.mobile_number.trim(),
        centre_id: ask ? v.centre_id : undefined,
      };
      const { data } = await api<NewApplicant>('/manage/applicants/new', { method: 'POST', realm: 'manage', body });
      /* The form's address: a reload or a later visit opens the same draft. */
      navigate(fillPath(data.id), { replace: true, state: { centreId: data.centre_id ?? (ask ? v.centre_id : own?.id) ?? null, created: true } });
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields() : {};
      if (Object.keys(fields).length) setServerFields(fields);
      setFailure(
        err instanceof ApiError && err.status === 409
          ? `${err.message || 'This email ID or mobile number is already registered.'} Search for the student in Student tracking to continue their form.`
          : err instanceof ApiError && err.status === 422 && Object.keys(fields).length
            ? 'Please correct the highlighted fields.'
            : err instanceof Error && err.message
              ? err.message
              : 'Could not create the student',
      );
    } finally {
      setBusy(false);
    }
  };

  const input = (k: keyof AccountValues, label: string, type = 'text', opts: { required?: boolean; hint?: string; autoFocus?: boolean } = {}) => (
    <Field id={`new-${k}`} label={label} error={errors[k]} required={opts.required ?? true} hint={opts.hint}>
      <input
        id={`new-${k}`}
        className="inp"
        type={type}
        value={v[k]}
        onChange={(e) => set(k)(e.target.value)}
        aria-invalid={!!errors[k] || undefined}
        autoComplete="off"
        autoFocus={opts.autoFocus}
        inputMode={k === 'mobile_number' ? 'tel' : undefined}
        maxLength={k === 'email' ? 254 : k === 'mobile_number' ? 15 : 100}
      />
    </Field>
  );

  return (
    <ManageShell>
      <p className="mt8">
        <Link to="/manage">← Back to Student tracking</Link>
      </p>
      <ol className="steps" aria-label="Steps">
        <li className="on">
          <button type="button" aria-current="step">
            <small>Step 0</small>
            Account details
          </button>
        </li>
        {['Basic Details', 'Main Form', 'Upload Documents'].map((s, i) => (
          <li key={s}>
            <button type="button" disabled>
              <small>Step {i + 1} of 3</small>
              {s}
            </button>
          </li>
        ))}
      </ol>
      <section className="card" aria-labelledby="new-student-title">
        <h2 id="new-student-title">New student – account details</h2>
        <p className="sub">
          For a student who visits the centre. Enter the student&apos;s name, email ID and mobile number; then fill in their form
          in three steps. The form is saved as you go, so it can be continued later from Student tracking.
        </p>
        <form onSubmit={submit} noValidate>
          {failure ? <Notice tone="error">{failure}</Notice> : null}
          <div className="grid three">
            {input('first_name', 'First Name', 'text', { autoFocus: true })}
            {input('middle_name', 'Middle Name', 'text', { required: false })}
            {input('last_name', 'Last Name')}
          </div>
          <div className="grid mt16">
            {input('email', 'Email ID', 'email', { hint: "The student's own email ID: it cannot be changed later." })}
            {input('mobile_number', 'Mobile Number', 'tel', { hint: 'A 10-digit Indian mobile number.' })}
            {ask ? (
              <Field id="new-centre_id" label="Centre" error={errors.centre_id} required hint="The centre the student trains at. The technologies in the form depend on it.">
                <select
                  id="new-centre_id"
                  className="inp"
                  value={v.centre_id}
                  onChange={(e) => set('centre_id')(e.target.value)}
                  aria-invalid={!!errors.centre_id || undefined}
                  disabled={!choices.length}
                >
                  <option value="">{choices.length ? 'Select a centre' : options ? 'No centre available' : 'Loading…'}</option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field id="new-centre" label="Centre" required={false} hint="The centre of your account: the student registers there.">
                <input id="new-centre" className="inp" type="text" value={own?.name ?? ''} disabled readOnly />
              </Field>
            )}
          </div>
          <div className="actions">
            <Link className="btn ghost" to="/manage">
              Cancel
            </Link>
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Create & fill the form →'}
            </button>
          </div>
        </form>
      </section>
    </ManageShell>
  );
}
