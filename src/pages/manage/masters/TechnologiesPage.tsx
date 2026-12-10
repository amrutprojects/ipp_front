import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, apiAll } from '../../../api';
import { Field, Notice } from '../../../components/ui';
import { useCan, useIsSuper } from '../../../session';
import type { CentreTechnologies, MasterOption } from '../../../types';
import { MastersShell } from '../ManageLayout';
import MasterList from './MasterList';
import { messageOf, ViewOnlyNotice } from './shared';

/* POST /manage/technologies/centres/:id/technologies: the centre as it is now, the technology's code, and whether it is new. */
interface Added {
  centre: CentreTechnologies;
  code: string;
  new: boolean;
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
  /* What may be ticked: the user's choices (every one for the Super Admin), active ones, and what the centre has now. */
  const offered = technologies.filter(
    (t) => codes.includes(t.value) || (t.is_active && (choices === null || choices.includes(t.value))),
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
        Each centre offers its own technologies: a student of the centre, and its auditor filling in the form, chooses from these
        only. A centre with none offers none.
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
                    <label key={t.value} className="check-row">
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
    </section>
  );
}

/*
 * The Super Admin adds a technology under the Technology list: the centre first, then the names. Always a new one, that
 * centre's own; refused when that centre already has one of the name.
 */
function AddTechnology({ centres, onAdded }: { centres: CentreTechnologies[]; onAdded: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [centreId, setCentreId] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameMr, setNameMr] = useState('');
  const [issues, setIssues] = useState<{ centre?: string; name?: string }>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const centre = centres.find((c) => c.centre_id === centreId);
  const close = () => {
    setOpen(false);
    setCentreId('');
    setNameEn('');
    setNameMr('');
    setIssues({});
    setError('');
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found = { centre: centre ? undefined : 'Select the centre first.', name: nameEn.trim() ? undefined : 'Enter the name of the technology.' };
    setIssues(found);
    setError('');
    if (found.centre || found.name || !centre) return;
    setBusy(true);
    try {
      const res = await api<Added>(`/manage/technologies/centres/${encodeURIComponent(centre.centre_id)}/technologies`, {
        method: 'POST',
        realm: 'manage',
        body: { name_en: nameEn.trim(), ...(nameMr.trim() ? { name_mr: nameMr.trim() } : {}) },
      });
      const message = `"${nameEn.trim()}" (${res.data.code}) added to ${centre.centre}: it offers it now.`;
      close();
      onAdded(message);
    } catch (err) {
      setError(messageOf(err, 'Could not add the technology'));
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <div className="actions" style={{ marginTop: 12 }}>
        <span className="muted fs13">A technology is always added to a centre.</span>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          + Add technology
        </button>
      </div>
    );
  return (
    <form className="card" onSubmit={(e) => void add(e)} noValidate style={{ marginTop: 12 }} aria-labelledby="super-add-tech-title">
      <h3 id="super-add-tech-title" style={{ margin: '0 0 8px' }}>
        Add technology
      </h3>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid">
        <Field id="super-tech-centre" label="Centre" error={issues.centre} wide>
          <select
            id="super-tech-centre"
            className="inp"
            value={centreId}
            onChange={(e) => {
              setCentreId(e.target.value);
              setIssues({});
              setError('');
            }}
            aria-invalid={!!issues.centre || undefined}
          >
            <option value="">Select centre</option>
            {centres.map((c) => (
              <option key={c.centre_id} value={c.centre_id}>
                {c.centre} ({c.centre_code})
              </option>
            ))}
          </select>
        </Field>
        <Field id="super-tech-name-en" label="Name (English)" error={issues.name}>
          <input
            id="super-tech-name-en"
            className="inp"
            value={nameEn}
            maxLength={150}
            disabled={!centre}
            onChange={(e) => {
              setNameEn(e.target.value);
              setIssues({});
            }}
            aria-invalid={!!issues.name || undefined}
          />
        </Field>
        <Field id="super-tech-name-mr" label="Name (Marathi, optional)" required={false}>
          <input
            id="super-tech-name-mr"
            className="inp"
            value={nameMr}
            maxLength={150}
            disabled={!centre}
            onChange={(e) => setNameMr(e.target.value)}
          />
        </Field>
      </div>
      <div className="actions">
        <span className="muted fs13">
          {centre
            ? `${centre.centre} cannot have two technologies of the same name; another centre may have its own of that name.`
            : 'Choose the centre first: the technology becomes that centre\'s own.'}
        </span>
        <span className="row" style={{ gap: 8 }}>
          <button type="button" className="btn ghost" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={busy || !centre}>
            {busy ? 'Adding…' : 'Add technology'}
          </button>
        </span>
      </div>
    </form>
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
          {superAdds ? (
            <AddTechnology
              centres={centres}
              onAdded={(message) => {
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
