import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, datedName, downloadFile, type PageMeta } from '../../api';
import { Notice } from '../../components/ui';
import type { BatchRemoval } from '../../types';
import { useExports } from './ExportButtons';
import { ManageShell } from './ManageLayout';

const LIMIT = 25;
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/*
 * The records of Remove from batch and Dissolve batch (/manage/batches/removals; GET /manage/batch-removals): one row per
 * student taken out, with the reason, who and when, newest first; of the user's centres. Shown only while the Super Admin has
 * them switched on (Settings): otherwise the API answers 403 RECORDS_OFF and the page says so. Exported, as searched, to Excel
 * or to a PDF table.
 */
export default function BatchRemovalsPage() {
  const [rows, setRows] = useState<BatchRemoval[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const res = await api<BatchRemoval[]>('/manage/batch-removals', {
        realm: 'manage',
        query: { page, limit: LIMIT, search: query || undefined },
      });
      if (id !== latest.current) return;
      setOff(false);
      setRows(res.data);
      setMeta(res.meta ?? null);
    } catch (e) {
      if (id !== latest.current) return;
      if (e instanceof ApiError && e.code === 'RECORDS_OFF') setOff(true);
      else setError(e instanceof Error ? e.message : 'Could not load the records');
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [page, query]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  /* Every record of the list, over all its pages, as searched: an Excel workbook or a PDF table. */
  const listQuery = { search: query || undefined };
  const exports = useExports({
    what: 'the records',
    excel: () => downloadFile('/manage/batch-removals/export.xlsx', 'manage', datedName('IPP_Batch_Removals', 'xlsx'), listQuery),
    pdfList: () =>
      downloadFile('/manage/batch-removals/export.pdf', 'manage', datedName('IPP_Batch_Removals', 'pdf'), { ...listQuery, layout: 'list' }),
  });

  return (
    <ManageShell wide>
      <p style={{ margin: '0 0 8px' }}>
        <Link to="/manage/batches">← Batches</Link>
      </p>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Removed students and dissolved batches</h2>
        <span className="spacer" />
        {off ? null : (
          <button className="btn ghost sm" onClick={() => void load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        )}
      </div>
      {off ? (
        <Notice tone="info">These records are switched off by the Super Admin.</Notice>
      ) : (
        <>
          <p className="hint" style={{ marginTop: -4 }}>
            Every student the Centre Auditor took out of a batch, and every dissolved batch, with the reason given.
          </p>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="toolbar">
            <input
              className="inp"
              type="search"
              placeholder="Search batch, centre, student or reason"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search the records"
            />
            <span className="muted">{meta ? `${meta.total} record${meta.total === 1 ? '' : 's'}` : ''}</span>
            <span className="spacer" />
            {exports.buttons}
          </div>
          {exports.problem}
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>When</th>
                  <th>Batch</th>
                  <th>Centre</th>
                  <th>What</th>
                  <th>Student</th>
                  <th>Reason</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="center muted" style={{ padding: 28 }}>
                      {loading ? 'Loading…' : query ? 'No records match.' : 'No student has been removed and no batch dissolved yet.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={r.id}>
                      <td>{(page - 1) * LIMIT + i + 1}</td>
                      <td className="nowrap">{when(r.at)}</td>
                      <td>
                        {r.batch.dissolved ? (
                          <b>{r.batch.name}</b>
                        ) : (
                          <Link to={`/manage/batches/${encodeURIComponent(r.batch.id)}`}>
                            <b>{r.batch.name}</b>
                          </Link>
                        )}
                        <div className="hint mono">{r.batch.code}</div>
                        {r.batch.dissolved ? <span className="badge do-REJECTED">Dissolved</span> : null}
                      </td>
                      <td>{r.centre.name}</td>
                      <td>{r.action === 'DISSOLVE' ? 'Batch dissolved' : 'Removed from batch'}</td>
                      <td>
                        {r.student ? (
                          <>
                            <Link to={`/manage/applicants/${encodeURIComponent(r.student.id)}`}>{r.student.name}</Link>
                            {r.student.registration_id ? <div className="hint mono">{r.student.registration_id}</div> : null}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ maxWidth: 360, whiteSpace: 'pre-wrap' }}>{r.reason}</td>
                      <td>{r.by}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {meta && meta.totalPages > 1 ? (
            <div className="pager">
              <button className="btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                ← Previous
              </button>
              <span>
                Page {meta.page} of {meta.totalPages}
              </span>
              <button className="btn ghost sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
                Next →
              </button>
            </div>
          ) : null}
        </>
      )}
    </ManageShell>
  );
}
