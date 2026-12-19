import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { Field, Notice, PasswordInput } from '../../components/ui';
import type { ExternalIntegration, ManageUser } from '../../types';
import { EMAIL_RE } from '../../validation';
import { ManageShell } from './ManageLayout';
import { ConfirmDelete, DetailsDialog, FormDialog, messageOf, RowActions, StatusBadge, whenText } from './masters/shared';

/*
 * Super Admin → External Integration (docs/EXTERNAL_INTEGRATION.md of the API): the external applications (LMS Lite) each
 * panel user opens from the top bar with one click, signed in. Against a user: the button's name, the application's address,
 * the user's e-mail and password there, and Active / Inactive. A user may have several, each name once. The password is kept
 * encrypted and never shown: editing leaves it as it is unless a new one is typed. Students are not panel users.
 */

const APP_URL_HINT = 'The application’s address, starting with https://, for example https://lms.sarthi.coeptech.ac.in';

/* The address as the API takes it: https:// with a host that has a dot; no spaces, ? or #. */
export function appUrlIssue(v: string): string {
  const s = v.trim();
  if (!s) return 'Application URL is required';
  if (s.length > 500) return 'Application URL must be at most 500 characters';
  if (/\s/.test(s) || s.includes('?') || s.includes('#'))
    return 'Enter the application’s full address, starting with https://, with no spaces, ? or #';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return 'The address must start with https://';
    if (!u.hostname.includes('.') || u.username || u.password)
      return 'Enter the application’s full address, starting with https:// (for example https://lms.sarthi.coeptech.ac.in)';
  } catch {
    return 'Enter the application’s full address, starting with https:// (for example https://lms.sarthi.coeptech.ac.in)';
  }
  return '';
}

const userLabel = (u: Pick<ManageUser, 'name' | 'username'> & { role: string; is_active: boolean }) =>
  `${u.name} (${u.username}) · ${u.role}${u.is_active ? '' : ' · inactive'}`;

/* Add, or edit: every field but the password is filled in; a password typed replaces the saved one. */
function IntegrationDialog({
  editing,
  users,
  onClose,
  onSaved,
}: {
  editing: ExternalIntegration | null;
  users: ManageUser[];
  onClose: () => void;
  onSaved: (saved: ExternalIntegration, added: boolean) => void;
}) {
  const [userId, setUserId] = useState(editing?.user.id ?? '');
  const [name, setName] = useState(editing?.application_name ?? 'LMS');
  const [url, setUrl] = useState(editing?.application_url ?? '');
  const [email, setEmail] = useState(editing?.external_username ?? '');
  const [password, setPassword] = useState('');
  const [active, setActive] = useState(editing?.is_active ?? true);

  /* The user being edited stays offered even if they were deleted since (shown as such). */
  const options = editing && !users.some((u) => u.id === editing.user.id) ? [editing.user] : [];

  return (
    <FormDialog
      title={editing ? `Edit ${editing.application_name} of ${editing.user.name}` : 'Add an external application'}
      submit={editing ? 'Save' : 'Add'}
      check={() => ({
        panel_user_id: userId ? '' : 'Choose the staff user',
        application_name: !name.trim()
          ? 'Application name is required'
          : name.trim().length < 2
            ? 'Application name must be at least 2 characters'
            : name.trim().length > 60
              ? 'Application name must be at most 60 characters'
              : '',
        application_url: appUrlIssue(url),
        external_username: !email.trim()
          ? 'Username / Email is required'
          : EMAIL_RE.test(email.trim())
            ? ''
            : 'Enter the staff member’s email address in the application',
        password: !editing && !password.trim() ? 'Password is required' : password.length > 200 ? 'Password must be at most 200 characters' : '',
      })}
      save={async () => {
        const body = {
          panel_user_id: userId,
          application_name: name.trim(),
          application_url: url.trim(),
          external_username: email.trim(),
          is_active: active,
          /* Left empty on an edit: the saved password stays. */
          ...(password ? { password } : {}),
        };
        const res = editing
          ? await api<ExternalIntegration>(`/manage/integrations/${encodeURIComponent(editing.id)}`, { method: 'PATCH', realm: 'manage', body })
          : await api<ExternalIntegration>('/manage/integrations', { method: 'POST', realm: 'manage', body });
        onSaved(res.data, !editing);
      }}
      onClose={onClose}
    >
      {(errors) => (
        <div className="grid">
          <Field id="ei-user" label="User" error={errors.panel_user_id} hint="A panel user (staff). Students are not offered." wide>
            <select id="ei-user" className="inp" value={userId} onChange={(e) => setUserId(e.target.value)} aria-invalid={!!errors.panel_user_id}>
              <option value="">Choose a user…</option>
              {options.map((u) => (
                <option key={u.id} value={u.id}>
                  {`${userLabel(u)}${u.deleted ? ' · deleted' : ''}`}
                </option>
              ))}
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {userLabel({ ...u, role: u.role.name })}
                </option>
              ))}
            </select>
          </Field>
          <Field id="ei-name" label="External application name" error={errors.application_name} hint="The button’s name in the user’s top bar, e.g. LMS.">
            <input id="ei-name" className="inp" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.application_name} />
          </Field>
          <Field id="ei-url" label="External application URL" error={errors.application_url} hint={APP_URL_HINT}>
            <input
              id="ei-url"
              className="inp"
              type="url"
              inputMode="url"
              placeholder="https://lms.sarthi.coeptech.ac.in"
              value={url}
              maxLength={500}
              onChange={(e) => setUrl(e.target.value)}
              aria-invalid={!!errors.application_url}
            />
          </Field>
          <Field id="ei-email" label="Username / Email" error={errors.external_username} hint="The staff member’s email in the application (LMS Lite).">
            <input
              id="ei-email"
              className="inp"
              type="email"
              autoComplete="off"
              value={email}
              maxLength={254}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!errors.external_username}
            />
          </Field>
          <Field
            id="ei-password"
            label="Password"
            required={!editing}
            error={errors.password}
            hint={editing ? 'Saved, hidden. Leave it empty to keep it; type a new one to replace it.' : 'Their password in the application. Kept encrypted, never shown again.'}
          >
            <PasswordInput id="ei-password" value={password} onChange={setPassword} invalid={!!errors.password} autoComplete="new-password" />
          </Field>
          <Field id="ei-status" label="Status" hint="Only an active application is shown to the user.">
            <select id="ei-status" className="inp" value={active ? 'ACTIVE' : 'INACTIVE'} onChange={(e) => setActive(e.target.value === 'ACTIVE')}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

export default function IntegrationsPage() {
  const [rows, setRows] = useState<ExternalIntegration[]>([]);
  const [users, setUsers] = useState<ManageUser[]>([]);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ExternalIntegration | null>(null);
  const [viewing, setViewing] = useState<ExternalIntegration | null>(null);
  const [deleting, setDeleting] = useState<ExternalIntegration | null>(null);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const res = await api<ExternalIntegration[]>('/manage/integrations', {
        realm: 'manage',
        query: { search: search.trim() || undefined, user_id: userFilter || undefined, status: statusFilter || undefined },
      });
      if (id === latest.current) setRows(res.data ?? []);
    } catch (e) {
      if (id === latest.current) setError(messageOf(e, 'Could not load the external applications'));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [search, userFilter, statusFilter]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  /* The staff users to choose from: the panel users who are not deleted (GET /manage/users never lists students). */
  useEffect(() => {
    api<ManageUser[]>('/manage/users', { realm: 'manage' })
      .then((r) => setUsers((r.data ?? []).slice().sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => undefined);
  }, []);

  const replace = (saved: ExternalIntegration) => setRows((list) => list.map((r) => (r.id === saved.id ? saved : r)));
  const setStatus = async (row: ExternalIntegration, on: boolean) => {
    setFlash('');
    setError('');
    try {
      const res = await api<ExternalIntegration>(`/manage/integrations/${encodeURIComponent(row.id)}/status`, {
        method: 'PATCH',
        realm: 'manage',
        body: { is_active: on },
      });
      replace(res.data);
      setFlash(`${row.application_name} of ${row.user.name} is now ${on ? 'active' : 'inactive'}.`);
    } catch (e) {
      setError(messageOf(e, 'Could not change the status'));
    }
  };

  return (
    <ManageShell wide>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>External Integration</h2>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
        <button
          className="btn sm"
          onClick={() => {
            setFlash('');
            setAdding(true);
          }}
        >
          + Add integration
        </button>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        The external applications each staff user opens from their top bar with one click, signed in without typing their password there
        (LMS Lite).
      </p>
      {flash ? <Notice tone="ok">{flash}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="toolbar">
        <input
          className="inp"
          placeholder="Search user or application"
          aria-label="Search external applications"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="inp" aria-label="User" value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
          <option value="">All users</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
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
        {/* stack: on phones each row is a card, each value under its column's name. */}
        <table className="tbl stack">
          <thead>
            <tr>
              <th>#</th>
              <th>User</th>
              <th>Application</th>
              <th>Application URL</th>
              <th>Username / Email</th>
              <th>Password</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="center muted" style={{ padding: 28 }}>
                  {loading ? 'Loading…' : 'No external applications yet.'}
                </td>
              </tr>
            ) : (
              rows.map((r, i) => {
                const label = `${r.application_name} of ${r.user.name}`;
                return (
                  <tr key={r.id}>
                    <td className="stack-no">{i + 1}</td>
                    <td className="stack-title">
                      <b>{r.user.name}</b> <span className="muted fs13">({r.user.username})</span>
                      <div className="muted fs13">
                        {r.user.role}
                        {r.user.deleted ? (
                          <span className="badge inactive" style={{ marginLeft: 6 }}>
                            User deleted
                          </span>
                        ) : !r.user.is_active ? (
                          <span className="badge inactive" style={{ marginLeft: 6 }}>
                            User inactive
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td data-label="Application">
                      <b>{r.application_name}</b>
                    </td>
                    <td className="mono" data-label="Application URL" style={{ overflowWrap: 'anywhere' }}>
                      {r.application_url}
                    </td>
                    <td data-label="Username / Email" style={{ overflowWrap: 'anywhere' }}>
                      {r.external_username}
                    </td>
                    <td data-label="Password">
                      <span className="muted" aria-label="Password saved, hidden">
                        ••••••••
                      </span>
                    </td>
                    <td data-label="Status">
                      <StatusBadge on={r.is_active} />
                    </td>
                    <td className="stack-actions">
                      <RowActions
                        name={label}
                        canEdit
                        active={r.is_active}
                        onView={() => setViewing(r)}
                        onEdit={() => {
                          setFlash('');
                          setEditing(r);
                        }}
                        onStatus={(on) => setStatus(r, on)}
                        onDelete={() => {
                          setFlash('');
                          setDeleting(r);
                        }}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <p className="hint mt16">
        An active application shows as a button with its name in the user’s top bar; a click opens it in a new tab, signed in through
        the application’s sign-in link (LMS Lite: POST /api/auth/login-link). Passwords are kept encrypted and never shown. The link’s
        validity and the sign-in rate limits are LMS Lite’s own settings.
      </p>
      {adding || editing ? (
        <IntegrationDialog
          editing={editing}
          users={users}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onSaved={(saved, added) => {
            setAdding(false);
            setEditing(null);
            setFlash(`${saved.application_name} of ${saved.user.name} ${added ? 'added' : 'saved'}.`);
            void load();
          }}
        />
      ) : null}
      {viewing ? (
        <DetailsDialog
          title={`${viewing.application_name} of ${viewing.user.name}`}
          rows={[
            ['User', `${viewing.user.name} (${viewing.user.username})${viewing.user.deleted ? ', deleted' : viewing.user.is_active ? '' : ', inactive'}`],
            ['Role', viewing.user.role],
            ['External application name', viewing.application_name],
            ['External application URL', viewing.application_url],
            ['Username / Email', viewing.external_username],
            ['Password', viewing.has_password ? 'Saved (hidden)' : ''],
            ['Status', viewing.is_active ? 'Active: shown to the user' : 'Inactive: not shown to the user'],
            ['Added', [whenText(viewing.created_at), viewing.created_by].filter(Boolean).join(' by ')],
            ['Last changed', [whenText(viewing.updated_at), viewing.updated_by].filter(Boolean).join(' by ')],
          ]}
          onClose={() => setViewing(null)}
        />
      ) : null}
      {deleting ? (
        <ConfirmDelete
          name={`${deleting.application_name} of ${deleting.user.name}`}
          note={`${deleting.user.name} will no longer see the ${deleting.application_name} button, and the saved password is deleted. This cannot be undone.`}
          remove={async () => {
            await api(`/manage/integrations/${encodeURIComponent(deleting.id)}`, { method: 'DELETE', realm: 'manage' });
            setRows((list) => list.filter((r) => r.id !== deleting.id));
            setFlash(`${deleting.application_name} of ${deleting.user.name} deleted.`);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </ManageShell>
  );
}
