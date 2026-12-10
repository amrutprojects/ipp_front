import { useCallback, useEffect, useState } from 'react';
import { api, type PageMeta } from '../../api';
import { fmtDate, Notice } from '../../components/ui';
import type { ActivityItem } from '../../types';
import { ManageShell } from './ManageLayout';

/* "edp.user.create" → "User create". */
export const actionText = (action: string) => {
  const words = action.replace(/^edp\./, '').split(/[._]/);
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/* The activity log of the panel users, newest first (GET /manage/activity). */
/* A record id: the start of a UUID is enough to tell it; a name such as officer_chain is kept whole. */
const shortId = (id: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id) ? id.slice(0, 8) : id);

export function ActivityTable({ items, loading }: { items: ActivityItem[]; loading?: boolean }) {
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>When</th>
            <th>User</th>
            <th>Action</th>
            <th>Record</th>
            <th>IP</th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 ? (
            <tr>
              <td colSpan={5} className="center muted" style={{ padding: 28 }}>
                {loading ? 'Loading…' : 'No activity.'}
              </td>
            </tr>
          ) : (
            items.map((a) => (
              <tr key={a.id}>
                <td className="nowrap">{fmtDate(a.at)}</td>
                <td>
                  {a.user_name ?? '—'}
                  {a.username ? <span className="hint"> · {a.username}</span> : null}
                </td>
                <td>{actionText(a.action)}</td>
                <td className="mono fs13">
                  {a.resource}
                  {a.resource_id ? ` ${shortId(a.resource_id)}` : ''}
                </td>
                <td className="mono fs13">{a.ip ?? '—'}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function ActivityPage() {
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api<ActivityItem[]>('/manage/activity', {
        realm: 'manage',
        query: { page, limit: 50, search: search.trim() || undefined, from: from || undefined, to: to || undefined },
      });
      setItems(res.data);
      setMeta(res.meta ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the activity');
    } finally {
      setLoading(false);
    }
  }, [page, search, from, to]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <ManageShell wide>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Activity log</h2>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="toolbar">
        <input
          className="inp"
          placeholder="Search action, user"
          aria-label="Search the activity"
          value={search}
          onChange={(e) => {
            setPage(1);
            setSearch(e.target.value);
          }}
        />
        <label className="hint">
          From{' '}
          <input className="inp" type="date" value={from} onChange={(e) => (setPage(1), setFrom(e.target.value))} />
        </label>
        <label className="hint">
          To{' '}
          <input className="inp" type="date" value={to} onChange={(e) => (setPage(1), setTo(e.target.value))} />
        </label>
      </div>
      <ActivityTable items={items} loading={loading} />
      {meta && meta.totalPages > 1 ? (
        <div className="row mt8">
          <button className="btn ghost sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
            ← Newer
          </button>
          <span className="hint">
            Page {meta.page} of {meta.totalPages} · {meta.total} entries
          </span>
          <button className="btn ghost sm" disabled={page >= meta.totalPages || loading} onClick={() => setPage((p) => p + 1)}>
            Older →
          </button>
        </div>
      ) : null}
    </ManageShell>
  );
}
