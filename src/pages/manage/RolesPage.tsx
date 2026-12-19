import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { Field, Modal, Notice } from '../../components/ui';
import type { Permission, PermissionModule, Role } from '../../types';
import { ManageShell } from './ManageLayout';
import { ConfirmDelete } from './masters/shared';
import { PermissionMatrix, shownModules, usePermissionCatalogue } from './PermissionMatrix';

/*
 * The keys of the catalogue. A role saved before a permission was retired (approval.return, on live) still lists it: it is
 * neither counted nor sent back, as an API that does not know it any more refuses the whole list.
 */
const catalogueKeys = (modules: PermissionModule[]) => new Set<string>(modules.flatMap((m) => m.actions.map((a) => a.key)));
const knownOf = (permissions: Permission[], known: Set<string>) => permissions.filter((p) => known.has(p));

/* Add or edit a role: its name, description, status and permissions. POST / PATCH /manage/roles. */
function RoleDialog({
  role,
  modules,
  onClose,
  onSaved,
}: {
  role: Role | null;
  modules: PermissionModule[];
  onClose: () => void;
  onSaved: (r: Role, added: boolean) => void;
}) {
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [active, setActive] = useState(role?.is_active ?? true);
  const [permissions, setPermissions] = useState<Set<Permission>>(() => new Set(knownOf(role?.permissions ?? [], catalogueKeys(modules))));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const local: Record<string, string> = {};
    if (name.trim().length < 2 || name.trim().length > 80) local.name = 'Role name must be 2–80 characters';
    if (description.trim().length > 300) local.description = 'Description must be at most 300 characters';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    setError('');
    const body = { name: name.trim(), description: description.trim() || null, is_active: active, permissions: [...permissions] };
    try {
      const res = role
        ? await api<Role>(`/manage/roles/${encodeURIComponent(role.id)}`, { method: 'PATCH', realm: 'manage', body })
        : await api<Role>('/manage/roles', { method: 'POST', realm: 'manage', body });
      onSaved(res.data, !role);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError) {
        setErrors(e.fields());
        setError(e.message);
      } else setError('Could not save the role');
    }
  };

  return (
    <Modal closeLabel="Close" title={role ? `Edit role ${role.name}` : 'Add role'} onClose={() => !busy && onClose()} wide>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid">
        <Field id="role-name" label="Role name" error={errors.name}>
          <input id="role-name" className="inp" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} data-autofocus />
        </Field>
        <Field id="role-description" label="Description" error={errors.description} required={false}>
          <input id="role-description" className="inp" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <label className="check mt8">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (an inactive role gives its users no
        permission)
      </label>
      <h3 className="mt16">Permissions</h3>
      <p className="hint">Modules marked “own centres” show and change only the data of the user’s centres.</p>
      {errors.permissions ? <Notice tone="error">{errors.permissions}</Notice> : null}
      <PermissionMatrix modules={modules} value={permissions} onChange={setPermissions} />
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => void save()} disabled={busy}>
          {busy ? 'Saving…' : role ? 'Save' : 'Add role'}
        </button>
      </div>
    </Modal>
  );
}

/* Roles (the Super Admin's): each a set of permissions; the Super Admin's own role has every one and cannot be changed. */
export default function RolesPage() {
  const { modules, error: catalogueError } = usePermissionCatalogue();
  const [rows, setRows] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRows((await api<Role[]>('/manage/roles', { realm: 'manage' })).data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the roles');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /* "5 of 30" counts what the matrix shows; the dialog gets the whole catalogue, so it sends back every permission it knows. */
  const shown = modules ? shownModules(modules) : null;
  const total = shown?.reduce((n, m) => n + m.actions.length, 0) ?? 0;
  const counted = shown ? catalogueKeys(shown) : null;
  return (
    <ManageShell wide>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Roles</h2>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
        <button
          className="btn sm"
          onClick={() => {
            setFlash('');
            setEditing('new');
          }}
          disabled={!modules}
        >
          + Add role
        </button>
      </div>
      {flash ? <Notice tone="ok">{flash}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {catalogueError ? <Notice tone="error">{catalogueError}</Notice> : null}
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Role</th>
              <th>Description</th>
              <th>Permissions</th>
              <th>Users</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="center muted" style={{ padding: 28 }}>
                  {loading ? 'Loading…' : 'No roles yet.'}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.name}</b>
                    {r.is_super ? <span className="hint"> · fixed</span> : null}
                  </td>
                  <td>{r.description ?? '—'}</td>
                  <td>{r.is_super ? 'All' : counted ? `${knownOf(r.permissions, counted).length} of ${total}` : '…'}</td>
                  <td>
                    {r.users} <span className="hint">({r.active_users} active)</span>
                  </td>
                  <td>
                    <span className={`badge ${r.is_active ? 'active' : 'inactive'}`}>{r.is_active ? 'Active' : 'Inactive'}</span>
                  </td>
                  <td>
                    {r.is_super ? (
                      <span className="hint">Cannot be changed</span>
                    ) : (
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setFlash('');
                            setEditing(r);
                          }}
                          disabled={!modules}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setFlash('');
                            setDeleting(r);
                          }}
                          disabled={r.users > 0}
                          title={r.users > 0 ? 'Give its users another role first' : undefined}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {editing && modules ? (
        <RoleDialog
          role={editing === 'new' ? null : editing}
          modules={modules}
          onClose={() => setEditing(null)}
          onSaved={(saved, added) => {
            setEditing(null);
            setFlash(`Role ${saved.name} ${added ? 'added' : 'saved'}.`);
            void load();
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDelete
          name={deleting.name}
          note="The role is removed. It has no users."
          remove={async () => {
            await api(`/manage/roles/${encodeURIComponent(deleting.id)}`, { method: 'DELETE', realm: 'manage' });
            setFlash(`Role ${deleting.name} deleted.`);
            setDeleting(null);
            void load();
          }}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </ManageShell>
  );
}
