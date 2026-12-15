import { createContext, Fragment, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '../../api';
import { Field, Notice } from '../../components/ui';
import { useCan } from '../../session';
import { type BatchSettings, type BatchSizes } from '../../types';
import { ManageShell } from './ManageLayout';
import { ApplyNowSettings } from './ApplyNowSettings';
import { RemovalRecordsSwitch } from './BatchRemovals';

/*
 * Settings (/manage/settings), one centre at a time: its batch size (GET/PUT /manage/centres/:id/settings/batch). The
 * centre's other settings (support contact, welcome message, Help button, sending forms back) are no longer edited here:
 * their saved values stay and keep working.
 */

/* The centre whose settings are shown. */
const SettingsCentre = createContext('');

interface Options<T, F> {
  /* The setting: /manage/centres/:id/settings/<key>, the same path for GET and PUT. */
  key: 'batch' | 'support' | 'welcome' | 'help' | 'rejection';
  blank: F;
  toForm: (saved: T) => F;
  toBody: (form: F) => unknown;
  issues: (form: F) => Record<string, string>;
  saved: string;
}

/*
 * One settings row as a form: loaded on mount, checked here before it is sent, and saved with PUT. Field errors from
 * the API are keyed as this form keys them (body.fields.0.label → fields.0.label), so a 422 highlights the same boxes.
 */
function useSettingsForm<T extends { updated_at: string | null; updated_by: string | null }, F>(o: Options<T, F>) {
  const [saved, setSaved] = useState<T | null>(null);
  const [form, setForm] = useState<F>(o.blank);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);
  /* The conversions change identity on every render; a ref keeps them out of the effect's dependencies. */
  const opts = useRef(o);
  opts.current = o;
  const centreId = useContext(SettingsCentre);
  const path = `/manage/centres/${encodeURIComponent(centreId)}/settings/${o.key}`;

  useEffect(() => {
    let live = true;
    api<T>(path, { realm: 'manage' })
      .then((r) => {
        if (!live) return;
        setSaved(r.data);
        setForm(opts.current.toForm(r.data));
      })
      .catch((e: Error) => live && setLoadError(e.message || 'Could not load the settings'));
    return () => {
      live = false;
    };
  }, [path]);

  /* Edits the form, drops the "Saved" flash and clears the errors of the boxes being edited. */
  const edit = (next: (f: F) => F, ...clear: string[]) => {
    setForm(next);
    setFlash('');
    if (clear.some((k) => errors[k])) setErrors((e) => ({ ...e, ...Object.fromEntries(clear.map((k) => [k, ''])) }));
  };

  const save = async () => {
    if (busy) return;
    const local = opts.current.issues(form);
    setErrors(local);
    setFlash('');
    if (Object.values(local).some(Boolean)) {
      setFailure('Please correct the highlighted fields.');
      return;
    }
    setBusy(true);
    setFailure('');
    try {
      const res = await api<T>(path, { method: 'PUT', realm: 'manage', body: opts.current.toBody(form) });
      setSaved(res.data);
      setForm(opts.current.toForm(res.data));
      setFlash(opts.current.saved);
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fields();
        if (Object.keys(fields).length) setErrors(fields);
        setFailure(err.status === 422 && Object.keys(fields).length ? 'Please correct the highlighted fields.' : err.message);
      } else setFailure('Could not save the settings');
    } finally {
      setBusy(false);
    }
  };

  return { saved, form, edit, errors, loadError, failure, flash, busy, save };
}

/*
 * Whether the user may change the section shown: "Settings: Edit" for every section; the batch size also with
 * "Batches: Set the batch size" (its BatchSection says so through this context).
 */
const SectionEdit = createContext<boolean | null>(null);
function useSectionEdit() {
  const section = useContext(SectionEdit);
  const settings = useCan('settings.edit');
  return section ?? settings;
}

/* The frame every section shares: heading, what it is for, the load state and the save messages. */
function SettingsCard<T extends { updated_at: string | null; updated_by: string | null }, F>({
  id,
  title,
  sub,
  state,
  extraAction,
  unsaved = 'Not saved yet: the portal is using its default wording.',
  children,
}: {
  id: string;
  title: string;
  sub: string;
  state: ReturnType<typeof useSettingsForm<T, F>>;
  /* A button beside Save, for whatever this section alone offers (e.g. Reset to default text). */
  extraAction?: ReactNode;
  /* Shown while the row has never been saved (the defaults are in use). */
  unsaved?: string;
  children: ReactNode;
}) {
  const canEdit = useSectionEdit();
  const { saved, loadError, failure, flash } = state;
  return (
    <section className="card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="sub">{sub}</p>
      {loadError ? <Notice tone="error">{loadError}</Notice> : null}
      {!saved && !loadError ? <div className="loading">Loading…</div> : null}
      {saved ? (
        <>
          {!canEdit ? <Notice tone="info">View only: your account can see these settings but not change them.</Notice> : null}
          {flash ? <Notice tone="ok">{flash}</Notice> : null}
          {failure ? <Notice tone="error">{failure}</Notice> : null}
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void state.save();
            }}
          >
            {children}
            {saved.updated_at ? (
              <p className="hint">
                Last updated{saved.updated_by ? ` by ${saved.updated_by}` : ''}
              </p>
            ) : (
              <p className="hint">{unsaved}</p>
            )}
            <SaveRow busy={state.busy}>{extraAction}</SaveRow>
          </form>
        </>
      ) : null}
    </section>
  );
}

/* Save (and any section-specific button beside it); nothing for a viewer, who cannot change these settings. */
function SaveRow({ busy, children }: { busy: boolean; children?: ReactNode }) {
  const canEdit = useSectionEdit();
  if (!canEdit) return null;
  return (
    <div className="actions">
      {children}
      <button type="submit" className="btn" disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}

/* ---------- Batch size: the exact number of students of a new batch (Batches), and the districts with another one ---------- */

interface SizeForm {
  size: string;
}
const sizeIssue = (text: string) => {
  const n = Number(text);
  return text.trim() && Number.isInteger(n) && n >= 1 && n <= 100 ? '' : 'Enter a whole number from 1 to 100';
};

function BatchSection() {
  const canEdit = useCan('settings.edit', 'batches.size');
  const state = useSettingsForm<BatchSettings, SizeForm>({
    key: 'batch',
    blank: { size: '' },
    toForm: (saved) => ({ size: String(saved.size) }),
    toBody: (form) => ({ size: Number(form.size) }),
    issues: (form) => ({ size: sizeIssue(form.size) }),
    saved: 'Batch size saved.',
  });
  const { form, errors } = state;
  return (
    <SectionEdit.Provider value={canEdit}>
      <SettingsCard
        id="batch"
        title="Batch size"
        sub="The number of students of every new batch of this centre: a batch is created with exactly this many. It starts once every student in it is final approved, also when a student was removed. Existing batches are not changed."
        state={state}
        unsaved="Not saved yet: batches use the default size."
      >
        <Field id="batch-size" label="Number of students in one batch (exact, 1–100)" error={errors.size}>
          <input
            id="batch-size"
            className="inp"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            step={1}
            style={{ maxWidth: 160 }}
            value={form.size}
            disabled={!canEdit}
            onChange={(e) => state.edit(() => ({ size: e.target.value }), 'size')}
            aria-invalid={!!errors.size || undefined}
          />
        </Field>
      </SettingsCard>
    </SectionEdit.Provider>
  );
}

const CENTRE_KEY = 'ipp.settings.centre';

export default function SettingsPage() {
  const [centres, setCentres] = useState<BatchSizes['centres'] | null>(null);
  const [error, setError] = useState('');
  const [centreId, setCentreId] = useState(() => sessionStorage.getItem(CENTRE_KEY) ?? '');
  useEffect(() => {
    let live = true;
    api<BatchSizes>('/manage/settings/batch-sizes', { realm: 'manage' })
      .then((r) => {
        if (!live) return;
        const list = r.data.centres;
        setCentres(list);
        setCentreId((c) => (list.some((x) => x.centre_id === c) ? c : (list[0]?.centre_id ?? '')));
      })
      .catch((e: Error) => live && setError(e.message || 'Could not load your centres'));
    return () => {
      live = false;
    };
  }, []);
  const choose = (id: string) => {
    setCentreId(id);
    sessionStorage.setItem(CENTRE_KEY, id);
  };

  return (
    <ManageShell>
      <RemovalRecordsSwitch />
      <ApplyNowSettings />
      <section className="card">
        <h2>Settings of a centre</h2>
        <p className="sub">Every centre has its own batch size: the number of students in a new batch.</p>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {!centres ? (
          error ? null : <div className="loading">Loading…</div>
        ) : centres.length === 1 ? (
          /* One centre (a centre's own login): nothing to choose, only its name. */
          <p>
            Centre: <strong>{centres[0]!.name}</strong>
          </p>
        ) : centres.length ? (
          <Field id="settings-centre" label="Centre">
            <select id="settings-centre" className="inp" style={{ maxWidth: 360 }} value={centreId} onChange={(e) => choose(e.target.value)}>
              {centres.map((c) => (
                <option key={c.centre_id} value={c.centre_id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Notice tone="info">You have no centre: there are no settings to show.</Notice>
        )}
      </section>
      {centreId ? (
        <SettingsCentre.Provider value={centreId}>
          {/* A new centre: every section loads afresh. */}
          <Fragment key={centreId}>
            <BatchSection />
          </Fragment>
        </SettingsCentre.Provider>
      ) : null}
    </ManageShell>
  );
}
