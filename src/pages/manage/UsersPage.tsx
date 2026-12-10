import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { Field, fmtDate, Modal, Notice, PasswordInput } from '../../components/ui';
import { useManage } from '../../session';
import type { ManageUser, Role } from '../../types';
import { passwordIssue } from '../../validation';
import { ManageShell } from './ManageLayout';
import { ConfirmDelete, DetailsDialog, FormDialog, RowActions, whenText } from './masters/shared';

/* Reset password: the Super Admin sets a new one; the user is signed out everywhere. PUT /manage/users/:id/password. */
function ResetPasswordDialog({ user, onClose, onSaved }: { user: ManageUser; onClose: () => void; onSaved: () => void }) {
  const [password, setPassword] = useState('');
  return (
    <FormDialog
      title={`Reset the password of ${user.name}`}
      submit="Set password"
      check={() => ({ password: passwordIssue(password) ?? '' })}
      save={async () => {
        await api(`/manage/users/${encodeURIComponent(user.id)}/password`, { method: 'PUT', realm: 'manage', body: { password } });
        onSaved();
      }}
      onClose={onClose}
    >
      {(errors) => (
        <div className="grid one">
          <Field id="u-new-password" label="New password" error={errors.password} hint="8–72 characters, with at least one letter and one digit. The user is signed out everywhere.">
            <PasswordInput id="u-new-password" value={password} onChange={setPassword} invalid={!!errors.password} autoComplete="new-password" />
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

const centresText = (u: ManageUser) => (u.role.is_super || u.all_centres ? 'All centres' : u.centres.map((c) => c.code ?? c.name).join(', ') || '—');

/* "Activate / Deactivate this user?" — PATCH /manage/users/:id/status on Yes. */
function UserStatusDialog({ user, onClose, onDone }: { user: ManageUser; onClose: () => void; onDone: (updated: ManageUser) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const activate = !user.is_active;
  const verb = activate ? 'Activate' : 'Deactivate';

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api<ManageUser>(`/manage/users/${encodeURIComponent(user.id)}/status`, {
        method: 'PATCH',
        realm: 'manage',
        body: { is_active: activate },
      });
      onDone(res.data ?? { ...user, is_active: activate });
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not ${verb.toLowerCase()} the user`);
      setBusy(false);
    }
  };

  return (
    <Modal alert title={`${verb} ${user.name}?`} onClose={() => !busy && onClose()}>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <p>
        {activate
          ? 'The user will be able to log in to the tracking panel again.'
          : 'The user will no longer be able to log in to the tracking panel. Their follow-ups are kept.'}
      </p>
      <div className="actions">
        <button className="btn ghost" onClick={onClose} disabled={busy} data-autofocus>
          Cancel
        </button>
        <button className={activate ? 'btn' : 'btn danger'} onClick={() => void confirm()} disabled={busy}>
          {busy ? 'Saving…' : `Yes, ${verb.toLowerCase()}`}
        </button>
      </div>
    </Modal>
  );
}

/* Users of the tracking panel (the Super Admin's): who can log in, with which role and at which centres. */
export default function UsersPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);
  const [resetting, setResetting] = useState<ManageUser | null>(null);
  const { user: me } = useManage();
  const [flash, setFlash] = useState<string>(() => (location.state as { flash?: string } | null)?.flash ?? '');
  const [rows, setRows] = useState<ManageUser[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<ManageUser | null>(null);
  const [viewing, setViewing] = useState<ManageUser | null>(null);
  const [deleting, setDeleting] = useState<ManageUser | null>(null);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const res = await api<ManageUser[]>('/manage/users', {
        realm: 'manage',
        query: { search: search.trim() || undefined, role_id: roleFilter || undefined, status: statusFilter || undefined },
      });
      if (id === latest.current) setRows(res.data ?? []);
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : 'Could not load the users');
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [search, roleFilter, statusFilter]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    api<Role[]>('/manage/roles', { realm: 'manage' })
      .then((r) => setRoles(r.data))
      .catch(() => undefined);
  }, []);

  return (
    <ManageShell wide>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Users</h2>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
        <Link className="btn sm" to="/manage/users/new">
          + Add user
        </Link>
      </div>
      {flash ? <Notice tone="ok">{flash}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="toolbar">
        <input className="inp" placeholder="Search name, username, email, mobile" aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="inp" aria-label="Role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="">All roles</option>
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select className="inp" aria-label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">Active and inactive</option>
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </div>
      <div className="tbl-wrap">
        {/* stack: on phones each user is a card, each value under its column's name. */}
        <table className="tbl stack">
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Username</th>
              <th>Email</th>
              <th>Mobile</th>
              <th>Role</th>
              <th>Centres</th>
              <th>Status</th>
              <th>Last login</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="center muted" style={{ padding: 28 }}>
                  {loading ? 'Loading…' : 'No users yet.'}
                </td>
              </tr>
            ) : (
              rows.map((u, i) => {
                const self = u.id === me?.id;
                return (
                  <tr key={u.id}>
                    <td className="stack-no">{i + 1}</td>
                    <td className="stack-title">
                      <b>{u.name}</b>
                      {self ? <span className="muted fs13"> (you)</span> : null}
                    </td>
                    <td className="mono" data-label="Username">
                      {u.username}
                    </td>
                    <td data-label="Email">{u.email}</td>
                    <td className="nowrap" data-label="Mobile">
                      {u.mobile ?? '—'}
                    </td>
                    <td data-label="Role">
                      <span className={`badge ${u.role.is_super ? 'role-ADMIN' : 'role-VIEWER'}`}>{u.role.name}</span>
                    </td>
                    <td data-label="Centres">{centresText(u)}</td>
                    <td data-label="Status">
                      <span className={`badge ${u.is_active ? 'active' : 'inactive'}`}>{u.is_active ? 'Active' : 'Inactive'}</span>
                    </td>
                    <td className="nowrap" data-label="Last login">
                      {fmtDate(u.last_login_at)}
                    </td>
                    <td className="nowrap" data-label="Created">
                      {fmtDate(u.created_at)}
                    </td>
                    <td className="stack-actions">
                      {/* Not oneself: nobody deactivates or deletes their own account. */}
                      <RowActions
                        name={u.name}
                        canEdit
                        onView={() => setViewing(u)}
                        onEdit={() => navigate(`/manage/users/${encodeURIComponent(u.id)}/edit`)}
                        onDelete={
                          self
                            ? undefined
                            : () => {
                                setFlash('');
                                setDeleting(u);
                              }
                        }
                      >
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => {
                            setFlash('');
                            setResetting(u);
                          }}
                          aria-label={`Reset the password of ${u.name}`}
                        >
                          Reset password
                        </button>
                        {self ? null : (
                          <button
                            type="button"
                            className={u.is_active ? 'btn ghost sm' : 'btn sm'}
                            onClick={() => {
                              setFlash('');
                              setToggling(u);
                            }}
                            aria-label={`${u.is_active ? 'Deactivate' : 'Activate'} ${u.name}`}
                          >
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </RowActions>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="hint mt16">
        A user has one role (Roles) and works at their centres only; the Super Admin has every permission and every centre. At least one
        active Super Admin always remains.
      </p>
      {viewing ? (
        <DetailsDialog
          title={viewing.name}
          rows={[
            ['Name', viewing.name],
            ['Username', viewing.username],
            ['Email', viewing.email],
            ['Mobile', viewing.mobile ?? ''],
            ['Role', viewing.role.name],
            ['Centres', centresText(viewing)],
            [
              'Own permissions',
              viewing.permissions.map((p) => `${p.allowed ? '+' : '−'} ${p.permission}`).join(', ') || 'As the role',
            ],
            ['Status', viewing.is_active ? 'Active: can sign in' : 'Inactive: cannot sign in'],
            ['Last login', whenText(viewing.last_login_at)],
            ['Created', whenText(viewing.created_at)],
            ['Last changed', whenText(viewing.updated_at)],
          ]}
          onClose={() => setViewing(null)}
        />
      ) : null}
      {resetting ? (
        <ResetPasswordDialog
          user={resetting}
          onClose={() => setResetting(null)}
          onSaved={() => {
            setFlash(`The password of ${resetting.name} was changed.`);
            setResetting(null);
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDelete
          name={deleting.name}
          note="The user is signed out at once and can no longer sign in. What they did stays recorded under their name."
          remove={async () => {
            await api(`/manage/users/${encodeURIComponent(deleting.id)}`, { method: 'DELETE', realm: 'manage' });
            setRows((list) => list.filter((r) => r.id !== deleting.id));
            setFlash(`${deleting.name} deleted.`);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        />
      ) : null}
      {toggling ? (
        <UserStatusDialog
          user={toggling}
          onClose={() => setToggling(null)}
          onDone={(updated) => {
            setToggling(null);
            setRows((list) => list.map((r) => (r.id === updated.id ? updated : r)));
            setFlash(updated.is_active ? `${updated.name} activated.` : `${updated.name} deactivated.`);
          }}
        />
      ) : null}
    </ManageShell>
  );
}
