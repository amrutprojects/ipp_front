import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { api, datedName, downloadFile, type PageMeta } from '../../api';
import { Notice } from '../../components/ui';
import type { Batch, BatchPlace, ListFilterOptions } from '../../types';
import BatchFiltersBar, {
  anyBatchFilter,
  batchFiltersFromAddress,
  batchFiltersToAddress,
  batchListQuery,
  batchRangeIssue,
  type BatchFilters,
} from './BatchFilters';
import { BatchApprovalCell } from './BatchApprovalStatus';
import { CapacityBadge } from './BatchCapacity';
import { deliveryLabel } from './batchPlan';
import { BatchRunCell, useCanRun } from './BatchRun';
import { ManageShell } from './ManageLayout';
import { useCan } from '../../session';
import { useRemovalsSetting } from './BatchRemovals';
import { useExports } from './ExportButtons';

const LIMIT = 25;

/* Where a batch's students can be, in the order it is told; Sent back = to the Auditor. */
const PLACES: [BatchPlace, string][] = [
  ['DIVISION', 'Divisional Officer'],
  ['COEP', 'COEP'],
  ['HEAD_OFFICE', 'Head Office'],
  ['ADMIN', 'Super Admin'],
  ['APPROVED', 'Final approved'],
  ['AUDITOR', 'Sent back'],
];
/* "Divisional Officer 2 · COEP 27 · Sent back 1" (also used by the batch page). */
export const batchPlaces = (b: Batch) =>
  PLACES.filter(([code]) => b.stages[code])
    .map(([code, label]) => `${label} ${b.stages[code]}`)
    .join(' · ') || '—';

/*
 * Batches (/manage/batches): groups of students of one district, at a Center Master centre, that go through the approval
 * stages together. A batch is created from the Applicants list (select students waiting for a batch → Create batch) and is
 * viewed, or its name, centre, dates, delivery mode and technology changed, here. The list is searched and filtered
 * (BatchFilters.tsx); the filters are kept in the address.
 */
export default function BatchesPage() {
  const canEdit = useCanRun();
  /* The records of removed students and dissolved batches: while the Super Admin shows them, to batches.remove. */
  const canSeeRemovals = useCan('batches.remove');
  const { setting: removals } = useRemovalsSetting();
  /* What the batch page says after it dissolved a batch. */
  const notice = (useLocation().state as { notice?: string } | null)?.notice ?? '';
  const canSeeFinal = useCan('final_approved.view');
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => batchFiltersFromAddress(params), [params]);
  /* The page is of these filters: other filters start again at page 1. */
  const filterKey = batchFiltersToAddress(filters).toString();
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const setPage = (n: number) => setPaging({ key: filterKey, page: n });
  const [rows, setRows] = useState<Batch[]>([]);
  const [meta, setMeta] = useState<(PageMeta & { size?: number }) | null>(null);
  const [search, setSearch] = useState(filters.search);
  const [options, setOptions] = useState<ListFilterOptions | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const rangeIssue = batchRangeIssue(filters);

  /* The address as last set: two changes in a row (before the page shows the first) keep both. */
  const address = useRef(params);
  useEffect(() => {
    address.current = params;
  }, [params]);
  const change = useCallback(
    (patch: Partial<BatchFilters>) => {
      address.current = batchFiltersToAddress({ ...batchFiltersFromAddress(address.current), ...patch });
      setParams(address.current, { replace: true });
    },
    [setParams],
  );
  const clear = () => {
    setSearch('');
    address.current = new URLSearchParams();
    setParams(address.current, { replace: true });
  };

  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    /* A wrong date range is told at the filters (the API would refuse it). */
    if (rangeIssue) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api<Batch[]>('/manage/batches', { realm: 'manage', query: { page, limit: LIMIT, ...batchListQuery(filters) } });
      if (id !== latest.current) return;
      setRows(res.data);
      setMeta((res.meta as PageMeta & { size?: number }) ?? null);
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : 'Could not load the batches');
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [page, filters, rangeIssue]);
  useEffect(() => {
    void load();
  }, [load]);
  const loadOptions = useCallback(async () => {
    try {
      setOptions((await api<ListFilterOptions>('/manage/filters', { realm: 'manage' })).data);
      setOptionsFailed(false);
    } catch {
      setOptionsFailed(true);
    }
  }, []);
  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);
  /* What is typed goes into the address after a pause; an address changed otherwise (a link, Clear) shows its own. */
  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim() !== filters.search) change({ search: search.trim() });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on typing
  }, [search]);
  useEffect(() => {
    setSearch((s) => (s.trim() === filters.search ? s : filters.search));
  }, [filters.search]);

  /* Every batch of the list, over all its pages, with its filters, search and order: an Excel workbook or a PDF table. */
  const exports = useExports({
    what: 'the batches',
    check: () => rangeIssue,
    excel: () => downloadFile('/manage/batches/export.xlsx', 'manage', datedName('IPP_Batches', 'xlsx'), batchListQuery(filters)),
    pdfList: () =>
      downloadFile('/manage/batches/export.pdf', 'manage', datedName('IPP_Batches', 'pdf'), { ...batchListQuery(filters), layout: 'list' }),
  });

  return (
    <ManageShell wide>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Batches</h2>
        <span className="spacer" />
        {canSeeRemovals && removals?.visible ? (
          <Link className="btn ghost sm" to="/manage/batches/removals">
            Removed students and dissolved batches
          </Link>
        ) : null}
        <button
          className="btn ghost sm"
          onClick={() => {
            void load();
            if (optionsFailed) void loadOptions();
          }}
          disabled={loading}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      <p className="hint" style={{ marginTop: -4 }}>
        To create a batch, select students in <Link to="/manage?application_stage=BATCH">Applicants (waiting for a batch)</Link> and choose
        Create batch.
        {" A batch has exactly the centre's batch size of students (Settings → Batch size), all of one centre and one district."}
      </p>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="toolbar">
        <input
          className="inp"
          type="search"
          placeholder="Search batch, centre or district"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search batches"
        />
        <span className="muted">{meta && !rangeIssue ? `${meta.total} batch${meta.total === 1 ? '' : 'es'}` : ''}</span>
        <span className="spacer" />
        {exports.buttons}
      </div>
      {exports.problem}
      <BatchFiltersBar
        value={filters}
        options={options}
        failed={optionsFailed}
        canSeeFinal={canSeeFinal}
        onChange={change}
        onClear={clear}
      />
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Batch</th>
              <th>District</th>
              <th>Centre</th>
              <th>Capacity</th>
              <th>Students</th>
              <th>Remaining</th>
              <th>Batch Approval Status</th>
              <th>Status</th>
              <th>Where it is now</th>
              <th>Batch Execution Status</th>
              <th>Rejected</th>
              <th>Delivery</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={14} className="center muted" style={{ padding: 28 }}>
                  {loading ? 'Loading…' : anyBatchFilter(filters) ? 'No batches match.' : 'No batches yet.'}
                </td>
              </tr>
            ) : (
              rows.map((b, i) => (
                <tr key={b.id}>
                  <td>{(page - 1) * LIMIT + i + 1}</td>
                  <td>
                    <b>{b.name}</b>
                    {b.code ? <div className="hint mono">{b.code}</div> : null}
                  </td>
                  <td>{b.district?.name ?? '—'}</td>
                  <td>
                    {b.centre.name ?? '—'}
                    {b.centre.code ? <div className="hint mono">{b.centre.code}</div> : null}
                  </td>
                  {/* The saved capacity (an older API: the size the batch was made with). */}
                  <td>{b.capacity?.size ?? b.size}</td>
                  <td>{b.capacity?.students ?? b.students}</td>
                  <td>{b.capacity ? b.capacity.remaining : '—'}</td>
                  <td>
                    <BatchApprovalCell status={b.approval_status} />
                  </td>
                  <td>{b.capacity ? <CapacityBadge capacity={b.capacity} /> : '—'}</td>
                  <td>
                    {batchPlaces(b)}
                  </td>
                  <td>
                    <BatchRunCell batch={b} canEdit={canEdit} onChanged={() => void load()} />
                  </td>
                  <td>{b.rejected ? <span className="badge do-REJECTED">{b.rejected}</span> : '—'}</td>
                  <td>{deliveryLabel(b)}</td>
                  <td>
                    <Link className="btn ghost sm" to={`/manage/batches/${encodeURIComponent(b.id)}`} aria-label={`View ${b.name}`}>
                      View
                    </Link>
                  </td>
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
    </ManageShell>
  );
}
