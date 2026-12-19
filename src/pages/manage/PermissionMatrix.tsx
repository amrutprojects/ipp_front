import { useEffect, useState } from 'react';
import { api } from '../../api';
import { cmsEnabled } from '../../cmsEnabled';
import type { Permission, PermissionModule } from '../../types';

/* The permission catalogue (GET /manage/permissions, the Super Admin's), loaded once per page. */
export function usePermissionCatalogue() {
  const [modules, setModules] = useState<PermissionModule[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api<PermissionModule[]>('/manage/permissions', { realm: 'manage' })
      .then((r) => live && setModules(r.data))
      .catch((e: Error) => live && setError(e.message || 'Could not load the permissions'));
    return () => {
      live = false;
    };
  }, []);
  return { modules, error };
}

/*
 * The modules a person sees and counts: without the CMS while it is switched off. For display only: what is saved is checked
 * against the whole catalogue, so a role or a user keeps the CMS permissions they have.
 */
export const shownModules = (modules: PermissionModule[]): PermissionModule[] => (cmsEnabled() ? modules : modules.filter((m) => m.key !== 'cms'));

const ACTIONS = (modules: PermissionModule[]) => [...new Set(modules.flatMap((m) => m.actions.map((a) => a.action)))];

/*
 * A role's permissions: one row per module, one column per action (a cell only where the module has that action). "All" of a
 * row ticks or clears the module. Each module is a card, every box named by its action (data-label, styles.css): sixteen
 * actions are wider than any screen as table columns.
 */
export function PermissionMatrix({
  modules,
  value,
  onChange,
  disabled,
}: {
  modules: PermissionModule[];
  value: ReadonlySet<Permission>;
  onChange: (next: Set<Permission>) => void;
  disabled?: boolean;
}) {
  const shown = shownModules(modules);
  const actions = ACTIONS(shown);
  const toggle = (keys: Permission[], on: boolean) => {
    const next = new Set(value);
    for (const k of keys) if (on) next.add(k);
    else next.delete(k);
    onChange(next);
  };
  return (
    <div className="tbl-wrap">
      <table className="tbl perm-matrix perm-cards">
        <thead>
          <tr>
            <th>Module</th>
            <th>All</th>
            {actions.map((a) => (
              <th key={a} className="center">
                {a}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((m) => {
            const keys = m.actions.map((a) => a.key);
            const all = keys.every((k) => value.has(k));
            return (
              <tr key={m.key}>
                <td>
                  <b>{m.label}</b>
                  {m.centre_wise ? <span className="hint"> · own centres</span> : null}
                </td>
                <td className="center" data-label="All">
                  <input
                    type="checkbox"
                    aria-label={`All of ${m.label}`}
                    checked={all}
                    disabled={disabled}
                    onChange={(e) => toggle(keys, e.target.checked)}
                  />
                </td>
                {actions.map((a) => {
                  const action = m.actions.find((x) => x.action === a);
                  return (
                    <td key={a} className={action ? 'center' : 'center perm-none'} data-label={action ? action.label : undefined}>
                      {action ? (
                        <input
                          type="checkbox"
                          aria-label={`${m.label}: ${action.label}`}
                          title={action.label}
                          checked={value.has(action.key)}
                          disabled={disabled}
                          onChange={(e) => toggle([action.key], e.target.checked)}
                        />
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export type Override = 'ROLE' | 'GRANT' | 'DENY';

/*
 * A user's own permissions over their role's: each one as the role gives it, granted, or denied (a denial wins). Shown with
 * what the role gives, so the effect is plain.
 */
export function OverrideMatrix({
  modules,
  rolePermissions,
  value,
  onChange,
  disabled,
}: {
  modules: PermissionModule[];
  rolePermissions: ReadonlySet<Permission>;
  value: Record<string, Override>;
  onChange: (next: Record<string, Override>) => void;
  disabled?: boolean;
}) {
  return (
    <div className="tbl-wrap">
      <table className="tbl perm-matrix">
        <thead>
          <tr>
            <th>Module</th>
            <th>Permission</th>
            <th className="center">Role gives</th>
            <th>This user</th>
            <th className="center">Result</th>
          </tr>
        </thead>
        <tbody>
          {shownModules(modules).flatMap((m) =>
            m.actions.map((a, i) => {
              const own = value[a.key] ?? 'ROLE';
              const fromRole = rolePermissions.has(a.key);
              const result = own === 'GRANT' ? true : own === 'DENY' ? false : fromRole;
              return (
                <tr key={a.key}>
                  <td className={i === 0 ? undefined : 'perm-none'}>{i === 0 ? <b>{m.label}</b> : null}</td>
                  <td className="perm-name">{a.label}</td>
                  <td className="center" data-label="Role gives">{fromRole ? '✓' : '—'}</td>
                  <td data-label="This user">
                    <select
                      className="inp sm"
                      aria-label={`${m.label}: ${a.label}`}
                      value={own}
                      disabled={disabled}
                      onChange={(e) => onChange({ ...value, [a.key]: e.target.value as Override })}
                    >
                      <option value="ROLE">As the role</option>
                      <option value="GRANT">Allow</option>
                      <option value="DENY">Deny</option>
                    </select>
                  </td>
                  <td className="center" data-label="Result">
                    <span className={`badge ${result ? 'active' : 'inactive'}`}>{result ? 'Allowed' : 'No'}</span>
                  </td>
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
    </div>
  );
}
