import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, apiUrl, tokens } from '../../api';
import { Notice, useOptions } from '../../components/ui';
import { useManage } from '../../session';
import type { Application } from '../../types';
import { FormWizard, type DraftEndpoints } from '../ApplicationPage';
import { ManageShell } from './ManageLayout';

/* The draft of a student the centre fills (GET /manage/applicants/:id/draft and the rest: as the student's /application). */
export const draftBase = (id: string) => `/manage/applicants/${encodeURIComponent(id)}/draft`;

/* Why the centre cannot be changed in the form: the server always keeps the account's. */
export const CENTRE_LOCKED = "The centre of the student's account: it cannot be changed here.";

/*
 * Opens an uploaded document of the draft in a new tab: fetched with the panel's sign-in (…/documents/:docType/file) and shown
 * from this browser. The tab is opened at once (a click may open one, a later promise may not).
 */
async function openDraftFile(path: string): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const res = await fetch(apiUrl(path), { headers: { Authorization: `Bearer ${tokens.get('manage') ?? ''}` } });
    if (!res.ok) throw new ApiError(`Could not open the file (${res.status})`, res.status);
    const url = URL.createObjectURL(await res.blob());
    if (tab) tab.location.replace(url);
    else window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/*
 * Fill the form (/manage/students/:id/fill, students.create): steps 1–3 of a student's form, filled at the centre — the
 * student portal's own form (fields, checks, documents, preview and declaration) on the panel's endpoints. Reopened later
 * (Continue form in Student tracking) it resumes where it stopped; once submitted, the student's panel page opens, where the
 * documents are verified and the form approved as usual.
 */
export default function FillStudentFormPage() {
  const { id = '' } = useParams();
  const { user } = useManage();
  const options = useOptions();
  const navigate = useNavigate();
  const arrived = (useLocation().state ?? {}) as { centreId?: string | null; created?: boolean };
  const [app, setApp] = useState<Application | null>(null);
  const [error, setError] = useState('');
  const base = draftBase(id);

  const load = useCallback(async () => {
    const { data } = await api<Application>(base, { realm: 'manage' });
    setApp(data);
    return data;
  }, [base]);
  useEffect(() => {
    setApp(null);
    setError('');
    load().catch((e: Error) =>
      setError(e instanceof ApiError && e.status === 404 ? 'This student was not found, or their form cannot be filled here.' : e.message || 'Could not load the form'),
    );
  }, [load]);

  /* The account's centre, for a draft that does not carry it yet: the one it was just created at, else the user's own. */
  const centreId = arrived.centreId || (user?.centres?.length === 1 ? user.centres[0]!.id : '');
  const shown = useMemo(
    () => (app && !app.form.centre_id && centreId ? { ...app, form: { ...app.form, centre_id: centreId } } : app),
    [app, centreId],
  );
  const endpoints = useMemo<DraftEndpoints>(
    () => ({ base, realm: 'manage', view: (code) => openDraftFile(`${base}/documents/${encodeURIComponent(code)}/file`) }),
    [base],
  );
  const student = `/manage/applicants/${encodeURIComponent(id)}`;
  const name = [app?.form.first_name, app?.form.last_name].filter(Boolean).join(' ');

  /* Submitted (here, or by the student): the student's page, where it is verified and approved. */
  if (app && !app.editable) return <Navigate to={student} replace />;

  return (
    <ManageShell>
      <p className="mt8">
        <Link to="/manage">← Back to Student tracking</Link>
      </p>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Fill the form{name ? ` – ${name}` : ''}</h2>
        <span className="spacer" />
        {app ? <span className="muted fs13">{app.form.email}</span> : null}
      </div>
      {arrived.created ? <Notice tone="ok">The student&apos;s account is created. Fill in the form with the student below.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!error && (!shown || !options) ? <div className="loading">Loading the form…</div> : null}
      {shown && options ? (
        <FormWizard
          key={id}
          app={shown}
          options={options}
          accountId={`manage.${id}`}
          endpoints={endpoints}
          locked={{ centre_id: CENTRE_LOCKED }}
          fixedLang="en"
          onApp={setApp}
          onDone={async (message) => {
            navigate(student, { replace: true, state: { flash: message } });
          }}
        />
      ) : null}
    </ManageShell>
  );
}
