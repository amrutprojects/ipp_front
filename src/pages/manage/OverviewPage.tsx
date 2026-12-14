import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, datedName, downloadFile } from '../../api';
import { Notice } from '../../components/ui';
import type { Overview } from '../../types';
import { useExports } from './ExportButtons';
import { ManageShell } from './ManageLayout';

function Tile({ label, value, sub, to }: { label: string; value: number; sub?: string; to?: string }) {
  const body = (
    <>
      <div className="hint">{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700 }}>{value}</div>
      {sub ? <div className="hint">{sub}</div> : null}
    </>
  );
  return (
    <div className="card" style={{ margin: 0, minWidth: 180, flex: '1 1 180px' }}>
      {to ? (
        <Link to={to} style={{ color: 'inherit', textDecoration: 'none' }}>
          {body}
        </Link>
      ) : (
        body
      )}
    </div>
  );
}

/*
 * The Super Admin's dashboard (GET /manage/overview): centres, users, roles and students per centre. Exported to Excel or to
 * a PDF table (the server builds the file).
 */
export default function OverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    api<Overview>('/manage/overview', { realm: 'manage' })
      .then((r) => setData(r.data))
      .catch((e: Error) => setError(e.message || 'Could not load the overview'));
  }, []);
  useEffect(load, [load]);
  const exports = useExports({
    what: 'the overview',
    excel: () => downloadFile('/manage/overview/export.xlsx', 'manage', datedName('IPP_Overview', 'xlsx')),
    pdfList: () => downloadFile('/manage/overview/export.pdf', 'manage', datedName('IPP_Overview', 'pdf'), { layout: 'list' }),
  });

  return (
    <ManageShell wide>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Overview</h2>
        <span className="spacer" />
        {exports.buttons}
        <button className="btn ghost sm" onClick={load}>
          Refresh
        </button>
      </div>
      {exports.problem}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!data ? (
        error ? null : <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'stretch' }}>
            <Tile label="Centres" value={data.centres.total} sub={`${data.centres.active} active · ${data.centres.inactive} inactive`} to="/manage/centres" />
            <Tile label="Users" value={data.users.total} sub={`${data.users.active} active · ${data.users.inactive} inactive`} to="/manage/users" />
            <Tile label="Roles" value={data.roles.total} sub={`${data.roles.active} active`} to="/manage/roles" />
            <Tile label="Students" value={data.students_by_centre.reduce((n, c) => n + c.count, 0)} to="/manage" />
          </div>
          <div className="row mt16" style={{ gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <section className="card" style={{ flex: '1 1 320px', margin: 0 }}>
              <h3 style={{ marginTop: 0 }}>Users by role</h3>
              <table className="tbl">
                <tbody>
                  {data.users_by_role.map((r) => (
                    <tr key={r.id}>
                      <td>{r.name}</td>
                      <td className="right">{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="card" style={{ flex: '2 1 420px', margin: 0 }}>
              <h3 style={{ marginTop: 0 }}>Students by centre</h3>
              <table className="tbl">
                <tbody>
                  {data.students_by_centre.map((c) => (
                    <tr key={c.id ?? 'none'}>
                      <td>{c.id ? `${c.name} (${c.code})` : <span className="muted">No centre</span>}</td>
                      <td className="right">
                        {c.id ? <Link to={`/manage?centre_id=${encodeURIComponent(c.id)}`}>{c.count}</Link> : c.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}
    </ManageShell>
  );
}
