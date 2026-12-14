import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, apiAll } from '../../../api';
import { Field, Notice } from '../../../components/ui';
import { useCan, useIsSuper } from '../../../session';
import type { CentreTechnologies, MasterOption } from '../../../types';
import { MastersShell } from '../ManageLayout';
import MasterList from './MasterList';
import { FormDialog, messageOf, ViewOnlyNotice } from './shared';

/* POST /manage/technologies/centres/:id/technologies: the centre as it is now, the technology's code, and whether it is new. */
interface Added {
  centre: CentreTechnologies;
  code: string;
  new: boolean;
}

/* PATCH /manage/technologies/centres/:id/technologies/:code: the centre as it is now, and the technology's new names. */
interface Renamed {
  centre: CentreTechnologies;
  code: string;
  name_en: string;
  name_mr: string | null;
}

/*
 * Centre-wise technologies: each centre offers its own, and a student of the centre (and its auditor filling in the form)
 * chooses from these only; a centre with none offers none. A user of some centres (an auditor) sees only their centres, ticks
 * only technologies their centres have, and adds new ones to a centre: always a new one, the centre's own, so two centres may
 * each have one of the same name (one centre never two). The Super Admin ticks a centre's technologies here, and adds one
 * with "Add technology" under the Technology list (centre first). `version` changes when the technologies themselves changed;
 * `onAdded` = a technology was added; `onCentres` = the centres as they are now (for the list's Centre column).
 */
function CentreTechnologiesSection({ version, onAdded }: { version: number; onAdded: () => void }) {
  const canEdit = useCan('technologies.edit');
  const isSuper = useIsSuper();
  /* A centre's login adds here, to its centre; the Super Admin under the Technology list. */
  const canAdd = canEdit && !isSuper;
  const [centres, setCentres] = useState<CentreTechnologies[] | null>(null);
  /* The codes the user may give a centre; null = every technology. */
  const [choices, setChoices] = useState<string[] | null>(null);
  const [technologies, setTechnologies] = useState<MasterOption[]>([]);
  const [centreId, setCentreId] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [nameEn, setNameEn] = useState('');
  const [nameMr, setNameMr] = useState('');
  const [error, setError] = useState('');
  const [nameIssue, setNameIssue] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  /* The technology whose name is being changed (Edit). */
  const [renaming, setRenaming] = useState<MasterOption | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, t] = await Promise.all([
        api<CentreTechnologies[]>('/manage/technologies/centres', {
          realm: 'manage',
        }),
        apiAll<MasterOption>('/manage/masters/TECHNOLOGY', { realm: 'manage' }),
      ]);
      setCentres(c.data);
      setChoices((c.meta as unknown as { choices?: string[] | null } | undefined)?.choices ?? null);
      setTechnologies(t);
      setError('');
      /* One centre (an auditor's): it is the one shown. */
      if (c.data.length === 1) {
        setCentreId(c.data[0].centre_id);
        setCodes(c.data[0].codes);
      }
    } catch (e) {
      setError(messageOf(e, 'Could not load the centre-wise technologies'));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, version]);

  const centre = centres?.find((c) => c.centre_id === centreId);
  const clearNotes = () => {
    setDone('');
    setNameIssue('');
  };
  const choose = (id: string) => {
    setCentreId(id);
    setCodes(centres?.find((c) => c.centre_id === id)?.codes ?? []);
    clearNotes();
  };
  const toggle = (code: string, on: boolean) => {
    setCodes((list) => (on ? [...list, code] : list.filter((x) => x !== code)));
    clearNotes();
  };
  /*
   * What may be ticked: every technology the centre has (ticked or not: unticking keeps it here), what is ticked now, and the
   * user's other active choices (every one for the Super Admin).
   */
  const own = centre?.own_codes ?? [];
  const offered = technologies.filter(
    (t) => codes.includes(t.value) || own.includes(t.value) || (t.is_active && (choices === null || choices.includes(t.value))),
  );
  const replaceCentre = (next: CentreTechnologies) =>
    setCentres((list) => list?.map((c) => (c.centre_id === next.centre_id ? next : c)) ?? null);

  const save = async () => {
    if (!centre || busy) return;
    setBusy(true);
    setError('');
    clearNotes();
    try {
      const res = await api<CentreTechnologies>(`/manage/technologies/centres/${encodeURIComponent(centre.centre_id)}`, {
        method: 'PUT',
        realm: 'manage',
        body: { codes },
      });
      replaceCentre(res.data);
      setCodes(res.data.codes);
      setDone(
        res.data.codes.length
          ? `Technologies of ${centre.centre} saved.`
          : `Saved: ${centre.centre} offers no technology now, so its students cannot choose one.`,
      );
    } catch (e) {
      setError(messageOf(e, 'Could not save the technologies'));
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!centre || busy) return;
    clearNotes();
    if (!nameEn.trim()) return setNameIssue('Enter the name of the technology.');
    setBusy(true);
    setError('');
    try {
      const res = await api<Added>(`/manage/technologies/centres/${encodeURIComponent(centre.centre_id)}/technologies`, {
        method: 'POST',
        realm: 'manage',
        body: {
          name_en: nameEn.trim(),
          ...(nameMr.trim() ? { name_mr: nameMr.trim() } : {}),
        },
      });
      const { centre: next, code } = res.data;
      replaceCentre(next);
      /* Ticked as saved, with what was ticked before and not saved yet. */
      setCodes((list) => [...new Set([...list, code])]);
      setChoices((list) => (list === null || list.includes(code) ? list : [...list, code]));
      setDone(`"${nameEn.trim()}" (${code}) added: ${centre.centre} offers it now.`);
      setNameEn('');
      setNameMr('');
      /* The new one is in the Technology master now: shown in the list to tick. */
      setTechnologies(
        await apiAll<MasterOption>('/manage/masters/TECHNOLOGY', {
          realm: 'manage',
        }),
      );
      onAdded();
    } catch (err) {
      setError(messageOf(err, 'Could not add the technology'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="centre-tech-title" style={{ marginTop: 24 }}>
      <h2 id="centre-tech-title">Centre-wise technologies</h2>
      <p className="sub">
        Each centre offers its own technologies: a student of the centre, and its auditor filling in the form, chooses from the
        ticked ones only. An unticked technology stays in the centre's list and can be ticked again.
      </p>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {done ? <Notice tone="ok">{done}</Notice> : null}
      {!centres && !error ? <div className="loading">Loading…</div> : null}
      {centres && !centres.length ? <Notice tone="info">You have no centre.</Notice> : null}
      {centres?.length ? (
        <>
          <div className="field" style={{ maxWidth: 420 }}>
            <label htmlFor="tech-centre">Centre</label>
            <select id="tech-centre" className="inp" value={centreId} onChange={(e) => choose(e.target.value)}>
              <option value="">Select centre</option>
              {centres.map((c) => (
                <option key={c.centre_id} value={c.centre_id}>
                  {c.centre} ({c.centre_code}) –{' '}
                  {c.codes.length === 1 ? '1 technology' : c.codes.length ? `${c.codes.length} technologies` : 'none'}
                </option>
              ))}
            </select>
          </div>
          {centre ? (
            <fieldset className="field" style={{ marginTop: 16 }} disabled={!canEdit || busy}>
              <legend className="label">Technologies of {centre.centre}</legend>
              {offered.length ? (
                <div className="check-list">
                  {offered.map((t) => (
                    <div key={t.value} className="tech-row">
                      <label className="check-row">
                        <input
                          type="checkbox"
                          checked={codes.includes(t.value)}
                          onChange={(e) => toggle(t.value, e.target.checked)}
                        />
                        <span>
                          <span className="mono muted fs13">{t.value}</span> {t.name_en}
                          {t.is_active ? null : <span className="muted"> (switched off: not offered)</span>}
                        </span>
                      </label>
                      {/* Only the centre's own (ticked or not) can be renamed here; its code stays. */}
                      {canEdit && own.includes(t.value) ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          aria-label={`Edit the name of ${t.name_en} (${t.value})`}
                          onClick={() => {
                            clearNotes();
                            setRenaming(t);
                          }}
                        >
                          Edit
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted fs13">No technology yet{canEdit ? ': add one below.' : '.'}</p>
              )}
            </fieldset>
          ) : null}
          {centre && canEdit ? (
            <>
              <div className="actions">
                <span />
                <button type="button" className="btn" onClick={() => void save()} disabled={busy}>
                  {busy ? 'Saving…' : 'Save'}
                </button>
              </div>
              {canAdd ? (
                <form onSubmit={(e) => void add(e)} noValidate style={{ marginTop: 20 }} aria-labelledby="add-tech-title">
                  <h3 id="add-tech-title" style={{ margin: '0 0 8px' }}>
                    Add technology to {centre.centre}
                  </h3>
                  <div className="grid">
                    <Field id="tech-name-en" label="Name (English)" error={nameIssue}>
                      <input
                        id="tech-name-en"
                        className="inp"
                        value={nameEn}
                        maxLength={150}
                        onChange={(e) => {
                          setNameEn(e.target.value);
                          clearNotes();
                        }}
                        aria-invalid={!!nameIssue || undefined}
                      />
                    </Field>
                    <Field id="tech-name-mr" label="Name (Marathi, optional)" required={false}>
                      <input
                        id="tech-name-mr"
                        className="inp"
                        value={nameMr}
                        maxLength={150}
                        onChange={(e) => setNameMr(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="actions">
                    <span className="muted fs13">
                      A centre cannot have two technologies of the same name; another centre may have its own of that name.
                    </span>
                    <button type="submit" className="btn" disabled={busy}>
                      {busy ? 'Adding…' : 'Add technology'}
                    </button>
                  </div>
                </form>
              ) : (
                <p className="muted fs13" style={{ marginTop: 16 }}>
                  To add a new technology, use Add technology under the Technology list above: choose the centre first.
                </p>
              )}
            </>
          ) : null}
        </>
      ) : null}
      {renaming && centre ? (
        <RenameTechnologyDialog
          centre={centre}
          technology={renaming}
          onClose={() => setRenaming(null)}
          onRenamed={(r) => {
            setRenaming(null);
            replaceCentre(r.centre);
            /* Only the names change: what is ticked and not saved yet stays as it is. */
            setTechnologies((list) => list.map((t) => (t.value === r.code ? { ...t, name_en: r.name_en, name_mr: r.name_mr } : t)));
            setDone(`Saved: ${r.code} is now named "${r.name_en}". Its code stays; forms and batches that have it show the new name.`);
            onAdded();
          }}
        />
      ) : null}
    </section>
  );
}

/*
 * Edit of a technology of the centre: its English and Marathi names only. Its code never changes, so every form, batch and
 * report that has it shows the new name. Refused when a centre that is not the user's has it too, or when the centre has
 * another technology of that name.
 */
function RenameTechnologyDialog({
  centre,
  technology,
  onClose,
  onRenamed,
}: {
  centre: CentreTechnologies;
  technology: MasterOption;
  onClose: () => void;
  onRenamed: (r: Renamed) => void;
}) {
  const [nameEn, setNameEn] = useState(technology.name_en);
  const [nameMr, setNameMr] = useState(technology.name_mr ?? '');
  const save = async () => {
    const res = await api<Renamed>(
      `/manage/technologies/centres/${encodeURIComponent(centre.centre_id)}/technologies/${encodeURIComponent(technology.value)}`,
      { method: 'PATCH', realm: 'manage', body: { name_en: nameEn.trim(), name_mr: nameMr.trim() } },
    );
    onRenamed(res.data);
  };
  return (
    <FormDialog
      title={`Edit ${technology.name_en}`}
      submit="Save"
      check={() => ({ name_en: !nameEn.trim() ? 'Enter the name of the technology.' : '' })}
      save={save}
      onClose={onClose}
    >
      {(errors) => (
        <div className="grid one">
          <p className="muted fs13" style={{ margin: 0 }}>
            Code <span className="mono">{technology.value}</span> stays the same: only the name changes.
          </p>
          <Field
            id="rename-tech-name-en"
            label="Name (English)"
            error={errors.name_en ?? errors['body.name_en']}
            hint={`${centre.centre} cannot have two technologies of the same name.`}
          >
            <input
              id="rename-tech-name-en"
              className="inp"
              value={nameEn}
              maxLength={150}
              onChange={(e) => setNameEn(e.target.value)}
              data-autofocus
            />
          </Field>
          <Field id="rename-tech-name-mr" label="Name (Marathi, optional)" required={false} error={errors['body.name_mr']}>
            <input
              id="rename-tech-name-mr"
              className="inp"
              lang="mr"
              value={nameMr}
              maxLength={150}
              onChange={(e) => setNameMr(e.target.value)}
            />
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

/*
 * The Super Admin's "Add technology" (beside the Technology list's title): the centre first, then the names. Always a new
 * one, that centre's own; refused when that centre already has one of the name.
 */
function AddTechnologyDialog({
  centres,
  onClose,
  onAdded,
}: {
  centres: CentreTechnologies[];
  onClose: () => void;
  onAdded: (message: string) => void;
}) {
  const [centreId, setCentreId] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameMr, setNameMr] = useState('');
  const centre = centres.find((c) => c.centre_id === centreId);
  const save = async () => {
    if (!centre) return;
    const res = await api<Added>(`/manage/technologies/centres/${encodeURIComponent(centre.centre_id)}/technologies`, {
      method: 'POST',
      realm: 'manage',
      body: { name_en: nameEn.trim(), ...(nameMr.trim() ? { name_mr: nameMr.trim() } : {}) },
    });
    onAdded(`"${nameEn.trim()}" (${res.data.code}) added to ${centre.centre}: it offers it now.`);
  };
  return (
    <FormDialog
      title="Add technology"
      submit="Add technology"
      check={() => ({
        centre: centre ? '' : 'Select the centre first.',
        name_en: !nameEn.trim() ? 'Enter the name of the technology.' : '',
      })}
      save={save}
      onClose={onClose}
    >
      {(errors) => (
        <div className="grid one">
          <Field id="super-tech-centre" label="Centre" error={errors.centre}>
            <select
              id="super-tech-centre"
              className="inp"
              value={centreId}
              onChange={(e) => setCentreId(e.target.value)}
              aria-invalid={!!errors.centre || undefined}
              data-autofocus
            >
              <option value="">Select centre</option>
              {centres.map((c) => (
                <option key={c.centre_id} value={c.centre_id}>
                  {c.centre} ({c.centre_code})
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="super-tech-name-en"
            label="Name (English)"
            error={errors.name_en ?? errors['body.name_en']}
            hint={
              centre
                ? `${centre.centre} cannot have two technologies of the same name; another centre may have its own of that name.`
                : 'Choose the centre first: the technology becomes that centre’s own.'
            }
          >
            <input
              id="super-tech-name-en"
              className="inp"
              value={nameEn}
              maxLength={150}
              disabled={!centre}
              onChange={(e) => setNameEn(e.target.value)}
            />
          </Field>
          <Field id="super-tech-name-mr" label="Name (Marathi, optional)" required={false}>
            <input
              id="super-tech-name-mr"
              className="inp"
              lang="mr"
              value={nameMr}
              maxLength={150}
              disabled={!centre}
              onChange={(e) => setNameMr(e.target.value)}
            />
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

/*
 * Masters → Technologies: the Technology master (masters.view / masters.edit: rename, switch off, delete), with each
 * technology's centres, and the technologies of each centre (technologies.view / technologies.edit). A technology is added
 * to a centre: by the centre's login in its section, by the Super Admin under the list (centre first).
 */
export default function TechnologiesPage() {
  const canEdit = useCan('masters.edit', 'technologies.edit');
  const seesMaster = useCan('masters.view', 'masters.edit');
  const isSuper = useIsSuper();
  const editsTechnologies = useCan('technologies.edit');
  const superAdds = isSuper && editsTechnologies;
  const [version, setVersion] = useState(0);
  const [added, setAdded] = useState(0);
  const [done, setDone] = useState('');
  const [adding, setAdding] = useState(false);
  const seesCentres = useCan('technologies.view', 'technologies.edit');
  const [centres, setCentres] = useState<CentreTechnologies[]>([]);
  /* The centres and their technologies, for the list's Centre column and the add form. */
  useEffect(() => {
    if (!seesMaster || !seesCentres) return;
    let live = true;
    api<CentreTechnologies[]>('/manage/technologies/centres', { realm: 'manage' })
      .then((r) => live && setCentres(r.data))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [seesMaster, seesCentres, version]);
  /* The centres that offer a technology, A to Z. */
  const centresOf = (code: string) =>
    centres
      .filter((c) => c.codes.includes(code))
      .map((c) => `${c.centre} (${c.centre_code})`)
      .sort((a, b) => a.localeCompare(b));
  return (
    <MastersShell>
      {!canEdit ? <ViewOnlyNotice /> : null}
      {seesMaster ? (
        <>
          <Notice tone="info">
            Each technology belongs to a centre. Two centres may each have one of the same name (each with its own code); one
            centre never has two of the same name.
          </Notice>
          {done ? <Notice tone="ok">{done}</Notice> : null}
          <MasterList
            key={added}
            kind="TECHNOLOGY"
            title="Technologies"
            showCode
            canAdd={false}
            headerAction={
              superAdds ? (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    setDone('');
                    setAdding(true);
                  }}
                >
                  + Add technology
                </button>
              ) : null
            }
            extraColumn={
              seesCentres
                ? {
                    label: 'Centre',
                    cell: (r) => {
                      const names = centresOf(r.code || r.value);
                      return names.length ? names.join(', ') : <span className="muted">None</span>;
                    },
                  }
                : undefined
            }
            onChanged={() => {
              setDone('');
              setVersion((v) => v + 1);
            }}
          />
          {adding ? (
            <AddTechnologyDialog
              centres={centres}
              onClose={() => setAdding(false)}
              onAdded={(message) => {
                setAdding(false);
                setDone(message);
                setAdded((n) => n + 1);
                setVersion((v) => v + 1);
              }}
            />
          ) : null}
        </>
      ) : null}
      {/* A centre's login (no Technology master) ticks and adds its centre's technologies here; the master list's users do it above. */}
      {seesMaster ? null : <CentreTechnologiesSection version={version} onAdded={() => setAdded((n) => n + 1)} />}
    </MastersShell>
  );
}
