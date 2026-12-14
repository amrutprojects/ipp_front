import { useCallback, useEffect, useState } from 'react';
import { api, datedName, downloadFile, type PageMeta } from '../../api';
import { Notice } from '../../components/ui';
import { useCan } from '../../session';
import type { Applicant } from '../../types';
import ApprovalStageCell from './ApprovalStageCell';
import { useExports } from './ExportButtons';

/*
 * The records moved to trash (GET /manage/applicants/trash), searched; `canEdit` restores one. Exported to Excel or PDF (a
 * table, or each record's details) with the search, by whoever sees the Trash (students.delete).
 */
export default function TrashSection({ canEdit, onRestored }: { canEdit: boolean; onRestored: () => void }) {
  const [rows, setRows] = useState<Applicant[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const canExport = useCan('students.delete');
  /* The trash as searched, without its page: what the exports download whole. */
  const trashQuery = { search: term || undefined };
  const exports = useExports({
    what: 'the trash',
    excel: () => downloadFile('/manage/applicants/trash/export.xlsx', 'manage', datedName('IPP_Trash', 'xlsx'), trashQuery),
    pdfList: () => downloadFile('/manage/applicants/trash/export.pdf', 'manage', datedName('IPP_Trash', 'pdf'), { ...trashQuery, layout: 'list' }),
    pdfDetails: () =>
      downloadFile('/manage/applicants/trash/export.pdf', 'manage', datedName('IPP_Trash_Details', 'pdf'), { ...trashQuery, layout: 'details' }),
  });
  useEffect(() => { const t = setTimeout(() => { setTerm(search.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [search]);
  const load = useCallback(async (signal: { cancelled: boolean }) => {
    setLoading(true);
    setError('');
    try {
      const result = await api<Applicant[]>('/manage/applicants/trash', { realm: 'manage', query: { page, limit: 25, search: term || undefined } });
      if (signal.cancelled) return;
      if (result.meta && result.meta.page > result.meta.totalPages) { setPage(result.meta.totalPages); return; }
      setRows(result.data);
      setMeta(result.meta ?? null);
    } catch (e) { if (!signal.cancelled) setError(e instanceof Error ? e.message : 'Could not load trash.'); }
    finally { if (!signal.cancelled) setLoading(false); }
  }, [page, term]);
  useEffect(() => { const signal = { cancelled: false }; void load(signal); return () => { signal.cancelled = true; }; }, [load]);
  const restore = async (r: Applicant) => {
    setBusy(r.id); setError(''); setDone('');
    try {
      await api(`/manage/applicants/${encodeURIComponent(r.id)}/restore`, { method: 'POST', realm: 'manage' });
      setDone(`${r.name}'s record restored.`);
      onRestored();
      await load({ cancelled: false });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not restore the record.'); }
    finally { setBusy(''); }
  };
  return <section aria-label="Trash">
    <h2>Trash</h2>
    {error ? <Notice tone="error">{error}</Notice> : null}
    {done ? <Notice tone="ok">{done}</Notice> : null}
    <div className="toolbar"><input className="inp" type="search" aria-label="Search trash" placeholder="Search name, email, mobile or registration ID" value={search} onChange={(e) => setSearch(e.target.value)} /><span className="muted">{meta ? `${meta.total} records` : ''}</span>{canExport ? exports.buttons : null}</div>
    {canExport ? exports.problem : null}
    <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Student</th><th>Mobile</th><th>District</th><th>Centre</th><th>Stage</th><th>Approval stage</th><th>Registration</th>{canEdit ? <th>Actions</th> : null}</tr></thead>
      <tbody>{rows.length ? rows.map((r) => <tr key={r.id}><td><b>{r.name}</b><div className="hint">{r.email}</div></td><td>{r.mobile_number}</td><td>{r.district ?? '—'}</td><td>{r.centre ?? '—'}</td><td>{r.stage_label}</td><td><ApprovalStageCell approval={r.approval} waiting={r.stage === 'SUBMITTED'} /></td><td>{r.registration_id ?? '—'}</td>{canEdit ? <td><button type="button" className="btn sm" aria-label={`Restore ${r.name}`} disabled={!!busy} onClick={() => void restore(r)}>{busy === r.id ? 'Restoring…' : 'Restore'}</button></td> : null}</tr>) : <tr><td colSpan={canEdit ? 8 : 7} className="center muted">{loading ? 'Loading…' : 'No records in trash.'}</td></tr>}</tbody></table></div>
    {meta && meta.totalPages > 1 ? <div className="pager"><button type="button" className="btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button><span>Page {meta.page} of {meta.totalPages}</span><button type="button" className="btn ghost sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>Next →</button></div> : null}
  </section>;
}
