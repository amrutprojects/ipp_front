import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, apiAll, ApiError } from '../../api';
import { Field, Notice, PasswordInput } from '../../components/ui';
import { useManage } from '../../session';
import type { Centre, ManageUser, Permission, Role } from '../../types';
import { manageUserIssues, type ManageUserForm } from '../../validation';
import { ManageShell } from './ManageLayout';
import DistrictPicker from './officer/DistrictPicker';
import { useOfficerDistricts } from './officer/hooks';
import { OFFICER_DISTRICTS_MAX } from './officer/types';
import { OverrideMatrix, usePermissionCatalogue, type Override } from './PermissionMatrix';

const EMPTY: ManageUserForm = {
  name: '',
  username: '',
  email: '',
  mobile: '',
  password: '',
  role_id: '',
  all_centres: false,
  centre_ids: [],
};

/*
 * Add user (/manage/users/new) and Edit user (/manage/users/:id/edit), the Super Admin's: details, one role, the centres
 * (or all of them) and the user's own grants and denials over the role. POST or PATCH /manage/users, then back to Users.
 */
export default function UserFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const { user: me } = useManage();
  const self = editing && id === me?.id;
  const { modules, error: catalogueError } = usePermissionCatalogue();
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [centres, setCentres] = useState<Centre[] | null>(null);
  const [form, setForm] = useState<ManageUserForm>(EMPTY);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [before, setBefore] = useState<ManageUser | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  /* A Divisional Officer's districts (officer.division): the forms of these districts' batches are theirs to decide. */
  const [districtIds, setDistrictIds] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    Promise.all([
      api<Role[]>('/manage/roles', { realm: 'manage' }),
      apiAll<Centre>('/manage/centres', { realm: 'manage', query: { sortBy: 'name', sortOrder: 'ASC' } }),
      editing ? api<ManageUser>(`/manage/users/${encodeURIComponent(id!)}`, { realm: 'manage' }) : null,
    ])
      .then(([r, c, u]) => {
        if (!live) return;
        setRoles(r.data);
        setCentres(c);
        if (u) {
          const x = u.data;
          setBefore(x);
          setForm({
            name: x.name,
            username: x.username,
            email: x.email,
            mobile: x.mobile ?? '',
            password: null,
            role_id: x.role.id,
            all_centres: x.all_centres,
            centre_ids: x.centres.map((c) => c.id),
          });
          setOverrides(Object.fromEntries(x.permissions.map((p) => [p.permission, p.allowed ? 'GRANT' : 'DENY'])));
          setDistrictIds((x.districts ?? []).map((d) => d.id));
        }
      })
      .catch((e: Error) => live && setLoadError(e.message || 'Could not load the form'));
    return () => {
      live = false;
    };
  }, [editing, id]);

  const role = roles?.find((r) => r.id === form.role_id);
  const rolePermissions = useMemo(() => new Set<Permission>(role?.permissions ?? []), [role]);
  /* A Divisional Officer: the role (or the user's own grant) gives officer.division, and the user is not denied it. */
  const division =
    !!role && !role.is_super && overrides['officer.division'] !== 'DENY' && (rolePermissions.has('officer.division') || overrides['officer.division'] === 'GRANT');
  const officerDistricts = useOfficerDistricts(division);

  const set = <K extends keyof ManageUserForm>(k: K, v: ManageUserForm[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };
  const toggleCentre = (centreId: string, on: boolean) =>
    set('centre_ids', on ? [...form.centre_ids, centreId] : form.centre_ids.filter((c) => c !== centreId));

  const save = async () => {
    if (busy) return;
    const local = manageUserIssues(form, !!role?.is_super);
    if (division && districtIds.length > OFFICER_DISTRICTS_MAX) local.district_ids = `Choose at most ${OFFICER_DISTRICTS_MAX} districts`;
    setErrors(local);
    if (Object.keys(local).length) {
      setFailure('Please correct the highlighted fields.');
      return;
    }
    setBusy(true);
    setFailure('');
    const permissions = Object.entries(overrides)
      .filter(([, o]) => o !== 'ROLE')
      .map(([permission, o]) => ({ permission, allowed: o === 'GRANT' }));
    const body: Record<string, unknown> = {
      name: form.name.trim(),
      username: form.username.trim().toLowerCase(),
      email: form.email.trim(),
      mobile: form.mobile.replace(/\s+/g, '') || null,
      ...(self ? {} : { role_id: form.role_id, all_centres: form.all_centres, centre_ids: form.centre_ids, permissions }),
      ...(!self && division ? { district_ids: districtIds } : {}),
    };
    if (!editing) body.password = form.password;
    if (self && before && form.role_id === before.role.id) delete body.role_id;
    try {
      const res = editing
        ? await api<ManageUser>(`/manage/users/${encodeURIComponent(id!)}`, { method: 'PATCH', realm: 'manage', body })
        : await api<ManageUser>('/manage/users', { method: 'POST', realm: 'manage', body });
      navigate('/manage/users', { state: { flash: `User ${res.data?.name ?? form.name.trim()} ${editing ? 'saved' : 'added'}.` } });
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError) {
        const fields = err.fields();
        if (Object.keys(fields).length) setErrors(fields);
        setFailure(err.status === 422 && Object.keys(fields).length ? 'Please correct the highlighted fields.' : err.message);
      } else setFailure(editing ? 'Could not save the user' : 'Could not add the user');
    }
  };

  const ready = roles && centres && (!editing || before);
  return (
    <ManageShell wide>
      <p className="mt8">
        <Link to="/manage/users">← Back to Users</Link>
      </p>
      <section className="card" aria-labelledby="user-form-title">
        <h2 id="user-form-title">{editing ? `Edit ${before?.name ?? 'user'}` : 'Add user'}</h2>
        <p className="sub">Fields marked * are mandatory.</p>
        {loadError ? <Notice tone="error">{loadError}</Notice> : null}
        {failure ? <Notice tone="error">{failure}</Notice> : null}
        {!ready ? (
          loadError ? null : <p className="muted">Loading…</p>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="grid">
              <Field id="u-name" label="Full name" error={errors.name}>
                <input id="u-name" className="inp" value={form.name} maxLength={150} autoComplete="off" onChange={(e) => set('name', e.target.value)} />
              </Field>
              <Field id="u-username" label="Username" error={errors.username} hint="3–60: letters, digits, dot, dash, underscore. Used to log in.">
                <input
                  id="u-username"
                  className="inp"
                  value={form.username}
                  maxLength={60}
                  autoComplete="off"
                  onChange={(e) => set('username', e.target.value.toLowerCase())}
                />
              </Field>
              <Field id="u-email" label="Email" error={errors.email} hint="Also used to log in.">
                <input id="u-email" className="inp" type="email" value={form.email} maxLength={254} autoComplete="off" onChange={(e) => set('email', e.target.value)} />
              </Field>
              <Field id="u-mobile" label="Mobile number" error={errors.mobile} required={false}>
                <input id="u-mobile" className="inp" inputMode="tel" value={form.mobile} maxLength={15} onChange={(e) => set('mobile', e.target.value)} />
              </Field>
              {editing ? null : (
                <Field id="u-password" label="Password" error={errors.password} hint="8–72 characters, with at least one letter and one digit.">
                  <PasswordInput
                    id="u-password"
                    value={form.password ?? ''}
                    onChange={(v) => set('password', v)}
                    invalid={!!errors.password}
                    autoComplete="new-password"
                  />
                </Field>
              )}
              <Field id="u-role" label="Role" error={errors.role_id} hint={self ? 'You cannot change your own role.' : undefined}>
                <select id="u-role" className="inp" value={form.role_id} onChange={(e) => set('role_id', e.target.value)} disabled={self}>
                  <option value="">Choose a role</option>
                  {roles!
                    .filter((r) => r.is_active || r.id === form.role_id)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.is_active ? '' : ' (inactive)'}
                      </option>
                    ))}
                </select>
              </Field>
            </div>

            <h3 className="mt16">Centres</h3>
            {role?.is_super ? (
              <p className="hint">The Super Admin has every centre.</p>
            ) : (
              <fieldset className="field" disabled={self} aria-describedby={errors.centre_ids ? 'u-centres-err' : undefined}>
                <label className="check">
                  <input type="checkbox" checked={form.all_centres} onChange={(e) => set('all_centres', e.target.checked)} /> All centres (also
                  centres added later)
                </label>
                {form.all_centres ? null : (
                  <div className="centre-picks">
                    {centres!.map((c) => (
                      <label key={c.id} className="check">
                        <input type="checkbox" checked={form.centre_ids.includes(c.id)} onChange={(e) => toggleCentre(c.id, e.target.checked)} />{' '}
                        {c.name} <span className="hint">({c.code})</span>
                        {c.isActive ? null : <span className="hint"> · inactive</span>}
                      </label>
                    ))}
                  </div>
                )}
                {errors.centre_ids ? (
                  <span className="err" role="alert" id="u-centres-err">
                    {errors.centre_ids}
                  </span>
                ) : null}
                {self ? <p className="hint">You cannot change your own centres.</p> : null}
              </fieldset>
            )}

            {division ? (
              <>
                <h3 className="mt16">Districts</h3>
                <p className="hint">
                  A Divisional Officer sees and decides the applications of the batches of these districts. Each district can be assigned to one
                  officer.
                </p>
                <DistrictPicker
                  id="u-districts"
                  label="Districts"
                  options={(officerDistricts.data ?? []).map((d) => ({ id: d.id, label: d.name, sub: d.code }))}
                  saved={officerDistricts.data ? (before?.districts ?? []).map((d) => ({ id: d.id, label: d.name })) : []}
                  value={districtIds}
                  onChange={(ids) => {
                    setDistrictIds(ids);
                    if (errors.district_ids) setErrors((e) => ({ ...e, district_ids: '' }));
                  }}
                  loading={officerDistricts.isPending}
                  error={officerDistricts.isError ? (officerDistricts.error as Error).message || 'Could not load the districts' : null}
                  onRetry={officerDistricts.refetch}
                  fieldError={errors.district_ids || undefined}
                  disabled={self}
                />
              </>
            ) : null}

            {role && !role.is_super ? (
              <>
                <h3 className="mt16">Permissions of this user</h3>
                <p className="hint">
                  The role gives the permissions marked ✓. Allow or deny one for this user only; a denial always wins.
                </p>
                {catalogueError ? <Notice tone="error">{catalogueError}</Notice> : null}
                {modules ? (
                  <OverrideMatrix modules={modules} rolePermissions={rolePermissions} value={overrides} onChange={setOverrides} disabled={self} />
                ) : null}
              </>
            ) : null}

            <div className="actions">
              <Link className="btn ghost" to="/manage/users">
                Cancel
              </Link>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? 'Saving…' : editing ? 'Save' : 'Add user'}
              </button>
            </div>
          </form>
        )}
      </section>
    </ManageShell>
  );
}
