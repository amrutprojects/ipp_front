import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, downloadFile, type PageMeta } from '../../api';
import { Notice } from '../../components/ui';
import { type Applicant, type FollowUpStatus, type ListFilterOptions, type Summary } from '../../types';
import { useCan, useIsSuper } from '../../session';
import ApprovalStageCell from './ApprovalStageCell';
import ApproveDialog, { type ApproveTarget } from './ApproveDialog';
import { addPicks, isBatch, pickBlocked, pickedCentre, pickedDistrict, sizeFor, toPick, type BatchPick } from './batchPicks';
import CreateBatchDialog, { useBatchSize } from './CreateBatchDialog';
import FollowUpDialog from './FollowUpDialog';
import { ManageShell } from './ManageLayout';
import TrashSection from './TrashSection';
import DeleteRecordDialog from './DeleteRecordDialog';
import { fillPath } from './NewStudentPage';

/* A form not submitted yet (any stage before Submitted): the centre can fill and submit it. */
const isDraft = (r: Applicant) => r.stage !== 'SUBMITTED' && !r.submitted_at;
import StudentFilters, { dateRangeIssue, filtersFromAddress, NO_FILTERS, sortQuery, type ListFilters } from './StudentFilters';

const LIMIT = 25;
const places = (n: number) => `${n} place${n === 1 ? '' : 's'}`;
/* What is typed into the search, as applied (once typing stops). */
const NO_TEXT = { search: '' };

/*
 * The list's search, filters and order, without its page: what the list shows a page at a time, and what Export to Excel
 * downloads whole. The Submitted tile covers every approval stage; all other stages are stages of application.
 */
function listQuery(f: ListFilters, followUp: FollowUpStatus, search: string) {
  return {
    stage: f.stage === 'SUBMITTED' ? f.stage : undefined,
    application_stage: f.stage === 'SUBMITTED' ? undefined : f.stage || undefined,
    district_id: f.district_id || undefined,
    caste_id: f.caste_id || undefined,
    technology_id: f.technology_id || undefined,
    gender_id: f.gender_id || undefined,
    disability: f.disability || undefined,
    documents: f.documents || undefined,
    centre_id: f.centre_id || undefined,
    final: f.final || undefined,
    created_from: f.created_from || undefined,
    created_to: f.created_to || undefined,
    follow_up: followUp || undefined,
    search: search || undefined,
    ...sortQuery(f.sort),
  };
}

/* The name of the export when the server gives none: IPP_All_Applicants_YYYY-MM-DD.xlsx, today here. */
const exportName = (d = new Date()) =>
  `IPP_All_Applicants_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.xlsx`;

/* A phone with an arrow: "follow up this student". */
function FollowUpIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
      <path d="M15 3h6v6" />
      <path d="M21 3l-7 7" />
    </svg>
  );
}

/* The EDP tracking panel: every portal account and how far it got (account → step 1 → step 2 → submitted). */
export default function ManagePage() {
  const isSuper = useIsSuper();
  /* The Super Admin oversees the forms: never approves one, nor fills one in (the API refuses it too). */
  const canApprove = useCan('approval.approve') && !isSuper;
  /* Approve selected and Create batch are the centre's work: not offered to the Super Admin. */
  const canApproveSelected = canApprove;
  const canCreateBatch = useCan('batches.create') && !isSuper;
  /* "Waiting for a batch" is a filter: for whoever may make batches, the Super Admin too. */
  const canSeeWaiting = useCan('batches.create');
  const canDelete = useCan('students.delete');
  /* Follow-ups need their view permission (the API refuses their history and statuses without it), e.g. not a centre login. */
  const canSeeFollowUps = useCan('followups.view');
  /* Final approval only with "Final approved candidates: View": its tile and filter too. */
  const canSeeFinal = useCan('final_approved.view');
  const canFollowUp = useCan('followups.create') && canSeeFollowUps;
  /* Fill a new form (at the centre): New student, and Continue form for a form not submitted yet; never the Super Admin. */
  const canFill = useCan('students.create') && !isSuper;
  /* Export to Excel: only for a login the API lets export the list (students.export); others would get an error. */
  const canExport = useCan('students.export');
  /* A new student is added by their centre's login, never by the Super Admin. */
  const canAdd = canFill;
  /* The rows' checkboxes serve Approve selected and Create batch only. */
  const canSelect = canApproveSelected || canCreateBatch;
  const [trash, setTrash] = useState(false);
  const [deleting, setDeleting] = useState<Applicant | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rows, setRows] = useState<Applicant[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  /* ?application_stage=BATCH (from Batches), ?district_id=… (from the Dashboard): the list opens with those filters. */
  const [params] = useSearchParams();
  const [filters, setFilters] = useState<ListFilters>(() => filtersFromAddress(params));
  /* The choices of the filters; null = not loaded. */
  const [options, setOptions] = useState<ListFilterOptions | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  /* A status of Masters → Dropdown lists → Follow-up status; NONE = not followed up yet; '' = all. */
  const [followUp, setFollowUp] = useState<FollowUpStatus>('');
  const [following, setFollowing] = useState<Applicant | null>(null);
  /* The form(s) being approved (one row, or the ticked rows); null = no dialog. */
  const [approving, setApproving] = useState<ApproveTarget | null>(null);
  /* Ticked rows (account ids) for "Approve selected": only submitted forms not approved yet, on the page shown. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /* Students ticked for a new batch (approved, waiting for one): kept while the list is paged or filtered. */
  const [picks, setPicks] = useState<BatchPick[]>([]);
  const [batching, setBatching] = useState(false);
  const { size: defaultSize, sizes, districtRequired, failed: batchSizeFailed, reload: reloadBatchSize } = useBatchSize(canCreateBatch);
  const batchRules = { size: defaultSize, sizes, districtRequired };
  /* Of the district of the picks; the default before the first one. */
  const batchSize = sizeFor(picks, batchRules);
  const batchReady = isBatch(picks, batchRules);
  const [done, setDone] = useState('');
  const [search, setSearch] = useState('');
  const [text, setText] = useState(NO_TEXT);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  /* Export to Excel: one at a time (the ref stops a second click before the button shows it is busy), and why it failed. */
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportBusy = useRef(false);
  const { stage, district_id, caste_id, technology_id, gender_id, disability, documents, centre_id, final, created_from, created_to, sort } = filters;

  /* Only the newest request's answer is shown (a quicker filter change can overtake an older request). */
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    /* An end date before the start date: the filters say so; the list stays as it is until it is fixed. */
    if (dateRangeIssue({ created_from, created_to })) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [s, list] = await Promise.all([
        api<Summary>('/manage/summary', { realm: 'manage' }),
        api<Applicant[]>('/manage/applicants', {
          realm: 'manage',
          query: {
            page,
            limit: LIMIT,
            ...listQuery({ stage, district_id, caste_id, technology_id, gender_id, disability, documents, centre_id, final, created_from, created_to, sort }, followUp, text.search),
          },
        }),
      ]);
      if (id !== latest.current) return;
      /* The page emptied (e.g. its last student left the filter after a follow-up): go to the new last page. */
      if (list.meta && list.meta.page > list.meta.totalPages) {
        setPage(list.meta.totalPages);
        return;
      }
      setSummary(s.data);
      setRows(list.data);
      /* Keep only ticks still on this page and still waiting for approval. */
      setSelected((prev) => new Set(list.data.filter((r) => r.can_approve && prev.has(r.id)).map((r) => r.id)));
      /* Of the batch ticks, only a student seen to be no longer waiting for a batch is dropped. */
      setPicks((prev) => prev.filter((p) => list.data.find((r) => r.id === p.id)?.can_batch !== false));
      setMeta(list.meta ?? null);
    } catch (e) {
      if (id === latest.current) setError(e instanceof Error ? e.message : 'Could not load the list');
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [page, stage, district_id, caste_id, technology_id, gender_id, disability, documents, centre_id, final, created_from, created_to, sort, followUp, text]);

  /* Every student of the list, over all its pages, with its search, filters and order: one Excel workbook (the server checks the login). */
  const exportList = () => {
    if (exportBusy.current) return;
    const issue = dateRangeIssue(filters);
    if (issue) {
      setExportError(issue);
      return;
    }
    exportBusy.current = true;
    setExporting(true);
    setExportError('');
    void downloadFile('/manage/applicants/export.xlsx', 'manage', exportName(), listQuery(filters, followUp, text.search))
      .catch((e: unknown) =>
        /* The server's own reason (too many rows, a filter refused, the session ended, no connection); never its internals. */
        setExportError(e instanceof ApiError && e.status < 500 ? e.message : 'Could not export the students to Excel. Please try again.'),
      )
      .finally(() => {
        exportBusy.current = false;
        setExporting(false);
      });
  };
  /* A row has one checkbox: for a form the Auditor can approve, or for one that waits for a batch. */
  const approvable = rows.filter((r) => r.can_approve);
  const selectedRows = approvable.filter((r) => selected.has(r.id));
  const picked = new Set(picks.map((p) => p.id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const togglePick = (r: Applicant) => setPicks((prev) => (prev.some((p) => p.id === r.id) ? prev.filter((p) => p.id !== r.id) : [...prev, toPick(r)]));
  /* Why a student who waits for a batch cannot be ticked now. */
  const blocked = (r: Applicant) => (canCreateBatch && r.can_batch ? pickBlocked(r, picks, batchRules) : null);
  /* The checkbox in the heading: the forms to approve; on a page without any, the students waiting for a batch. */
  const headFor = approvable.length ? 'approve' : 'batch';
  const withPage = addPicks(rows, picks, batchRules);
  const pickedHere = rows.some((r) => picked.has(r.id));
  const allTicked = headFor === 'approve' ? selectedRows.length === approvable.length : pickedHere && withPage.length === picks.length;
  const toggleAll = () => {
    if (headFor === 'approve') setSelected(allTicked ? new Set() : new Set(approvable.map((r) => r.id)));
    else setPicks(allTicked ? picks.filter((p) => !rows.some((r) => r.id === p.id)) : withPage);
  };
  const headLabel =
    headFor === 'approve' ? 'Select every form on this page that can be approved' : 'Select the students on this page for a batch (one district)';
  useEffect(() => {
    void load();
  }, [load]);
  const loadOptions = useCallback(async () => {
    setOptionsFailed(false);
    try {
      const res = await api<ListFilterOptions>('/manage/filters', { realm: 'manage' });
      setOptions(res.data);
    } catch {
      setOptionsFailed(true);
    }
  }, []);
  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);
  /* The search: applied after typing stops. */
  useEffect(() => {
    const next = { search: search.trim() };
    if (next.search === text.search) return;
    const t = setTimeout(() => {
      setText(next);
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [search, text]);
  const changeFilters = (patch: Partial<ListFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  /* Everything that narrows the list, the search and the follow-up filter included. */
  const clearFilters = () => {
    setFilters(NO_FILTERS);
    setFollowUp('');
    setSearch('');
    setText(NO_TEXT);
    setPage(1);
  };

  /*
   * Closing the dialog returns focus to the row's icon. If a filtered list no longer holds that student, focus goes to the
   * icon now in the same place, else to the filter, instead of the top of the page.
   */
  const filterRef = useRef<HTMLSelectElement>(null);
  const closeFollowUp = () => {
    const index = rows.findIndex((r) => r.id === following?.id);
    setFollowing(null);
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const icons = document.querySelectorAll<HTMLButtonElement>('.tbl .icon-btn');
      (icons[Math.min(Math.max(index, 0), icons.length - 1)] ?? filterRef.current)?.focus();
    });
  };

  return (
    <ManageShell wide>
        <div className="row" style={{ marginBottom: 12 }}>
          <button type="button" className={trash ? 'btn ghost sm' : 'btn sm'} aria-pressed={!trash} onClick={() => setTrash(false)}>Active records</button>
          {canDelete ? (<button type="button" className={trash ? 'btn sm' : 'btn ghost sm'} aria-pressed={trash} onClick={() => setTrash(true)}>Trash</button>) : null}
        </div>
        {trash ? <TrashSection canEdit={canDelete} onRestored={() => void load()} /> : <>
        <div className="row" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Student tracking</h2>
          <span className="spacer" />
          {canAdd ? (
            <Link className="btn sm" to="/manage/students/new" title="Fill the form of a student who visits the centre">
              + New student
            </Link>
          ) : null}
          {canApproveSelected ? (
            <button
              className="btn sm"
              onClick={() => {
                setDone('');
                setApproving({ kind: 'selected', applicants: selectedRows });
              }}
              disabled={!selectedRows.length}
              title={selectedRows.length ? 'Approve the ticked forms' : 'Tick submitted forms in the list to approve them together'}
            >
              Approve selected ({selectedRows.length})
            </button>
          ) : null}
          {canSeeWaiting ? (
            <button
              className="btn ghost sm"
              aria-pressed={stage === 'BATCH'}
              onClick={() => changeFilters({ stage: stage === 'BATCH' ? '' : 'BATCH' })}
              title="Show the approved students who wait for a batch"
            >
              Waiting for a batch{summary?.approvals?.BATCH === undefined ? '' : ` (${summary.approvals.BATCH})`}
            </button>
          ) : null}
          {canCreateBatch ? (
            <>
              <button
                className="btn sm"
                onClick={() => {
                  setDone('');
                  setBatching(true);
                }}
                disabled={!batchReady}
                title={
                  defaultSize === null
                    ? 'The batch size is not loaded'
                    : batchSize === null
                      ? 'Select students of one centre and one district who wait for a batch'
                      : batchSize === 1
                        ? 'Select 1 student who waits for a batch'
                        : `Select 1 to ${batchSize} students of one centre and one district who wait for a batch`
                }
              >
                Create batch ({picks.length}
                {batchSize === null ? '' : ` of ${batchSize}`})
              </button>
            </>
          ) : null}
          <button
            className="btn ghost sm"
            onClick={() => {
              void load();
              if (!options) void loadOptions();
              reloadBatchSize();
            }}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
        {canCreateBatch && batchSizeFailed ? (
          <Notice tone="warn">Could not load the batch size, so no batch can be created. Choose Refresh to try again.</Notice>
        ) : null}
        {canCreateBatch && picks.length ? (
          <div className="batch-bar" role="group" aria-label="Selected for a batch">
            <span aria-live="polite">
              <b>
                {picks.length} of {batchSize ?? '…'} selected
              </b>{' '}
              {batchSize === null
                ? null
                : batchReady
                  ? picks.length < batchSize
                    ? `– you can choose Create batch now: ${places(batchSize - picks.length)} will stay free, to fill with Add candidates before it can start.`
                    : '– ready: choose Create batch.'
                  : `– unselect ${picks.length - batchSize}.`}
            </span>
            <span className="hint">
              A batch has one centre: {pickedCentre(picks) ?? '—'}; one district: {pickedDistrict(picks) ?? 'the one of its centre'}
            </span>
            <span className="spacer" />
            <button type="button" className="link-btn" onClick={() => setPicks([])}>
              Clear selection
            </button>
          </div>
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        {done ? <Notice tone="ok">{done}</Notice> : null}
        {summary ? (
          <div className="stats" role="group" aria-label="Filter by stage">
            <button className={stage === '' ? 'stat on' : 'stat'} onClick={() => changeFilters({ stage: '' })}>
              <b>{summary.total}</b>
              <span>All students</span>
            </button>
            {summary.stages.map((s) => (
              <button
                key={s.code}
                className={stage === s.code ? 'stat on' : 'stat'}
                onClick={() => changeFilters({ stage: s.code })}
                aria-pressed={stage === s.code}
              >
                <b>{s.count}</b>
                <span>{s.label}</span>
              </button>
            ))}
            {/* Finally approved (Head Office, or the Super Admin): next to Form submitted, it shows only those. */}
            {canSeeFinal ? (
              <button
                className={stage === 'APPROVED' ? 'stat on' : 'stat'}
                onClick={() => changeFilters({ stage: 'APPROVED' })}
                aria-pressed={stage === 'APPROVED'}
              >
                <b>{summary.approvals?.APPROVED ?? 0}</b>
                <span>Final Approved Students</span>
              </button>
            ) : null}
          </div>
        ) : null}
        <StudentFilters
          showFinal={canSeeFinal}
          value={filters}
          options={options}
          failed={optionsFailed}
          summary={summary}
          onChange={changeFilters}
          onClear={clearFilters}
        />
        <div className="toolbar">
          <input
            className="inp"
            type="search"
            placeholder="Search name, email, mobile or registration ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search"
          />
          <select
            ref={filterRef}
            className="inp"
            style={{ maxWidth: 260 }}
            aria-label="Filter by follow-up"
            value={followUp}
            onChange={(e) => {
              setFollowUp(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All follow-ups</option>
            <option value="NONE">Not followed up yet{summary ? ` (${summary.follow_ups.NONE ?? 0})` : ''}</option>
            {(options?.follow_ups ?? []).map((s) => (
              <option key={s.code} value={s.code}>
                {s.label}
                {summary ? ` (${summary.follow_ups[s.code] ?? 0})` : ''}
              </option>
            ))}
          </select>
          <span className="muted">{meta ? `${meta.total} student${meta.total === 1 ? '' : 's'}` : ''}</span>
          {/* Every student of the list (all pages, as filtered, searched and sorted), with "Students: Export". */}
          {canExport ? (
            <button type="button" className="btn sm" disabled={exporting} aria-busy={exporting} onClick={exportList}>
              {exporting ? 'Preparing Excel…' : 'Export to Excel'}
            </button>
          ) : null}
        </div>
        {exportError ? <Notice tone="error">{exportError}</Notice> : null}
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                {canSelect ? (
                  <th className="sel-cell">
                    <input
                      type="checkbox"
                      aria-label={headLabel}
                      title={headLabel}
                      checked={allTicked}
                      disabled={headFor === 'batch' && !pickedHere && withPage.length === picks.length}
                      onChange={toggleAll}
                    />
                  </th>
                ) : null}
                <th>#</th>
                <th>Student</th>
                <th>Mobile</th>
                <th>Details</th>
                <th>Stage</th>
                <th>Approval stage</th>
                <th>Registration</th>
                <th className="sticky-end">Follow-up</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={canSelect ? 15 : 14} className="center muted" style={{ padding: 28 }}>
                    {loading ? 'Loading…' : 'No students match.'}
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={r.id} className={selected.has(r.id) || picked.has(r.id) ? 'row-selected' : undefined}>
                    {canSelect ? (
                      <td className="sel-cell">
                        {r.can_approve ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${r.name}'s form for approval`}
                            checked={selected.has(r.id)}
                            onChange={() => toggle(r.id)}
                          />
                        ) : r.can_batch ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${r.name} for a batch`}
                            title={blocked(r)?.reason}
                            checked={picked.has(r.id)}
                            disabled={!!blocked(r)}
                            onChange={() => togglePick(r)}
                          />
                        ) : null}
                      </td>
                    ) : null}
                    <td>{(page - 1) * LIMIT + i + 1}</td>
                    <td>
                      <b>{r.name}</b>
                      <div className="hint">{r.email}</div>
                    </td>
                    <td className="nowrap">{r.mobile_number}</td>
                    <td>
                      <dl className="row-facts">
                        <dt>District</dt>
                        <dd>{r.district ?? '—'}</dd>
                        <dt>Category</dt>
                        <dd>{r.category ?? '—'}</dd>
                        <dt>Technology</dt>
                        <dd>{r.technology ?? '—'}</dd>
                        <dt>Centre</dt>
                        <dd>{r.centre ?? '—'}</dd>
                        <dt>Documents</dt>
                        <dd>
                          {r.documents?.uploaded ? (
                            <span className={r.documents.verified === r.documents.uploaded ? 'badge active' : 'badge'}>
                              {r.documents.verified}/{r.documents.uploaded} verified
                            </span>
                          ) : (
                            '—'
                          )}
                        </dd>
                      </dl>
                    </td>
                    <td>
                      <span className={`badge ${r.stage}`}>{r.stage_label}</span>
                    </td>
                    <td>
                      <ApprovalStageCell approval={r.approval} waiting={r.stage === 'SUBMITTED'} />
                      {blocked(r)?.show ? <div className="hint">{blocked(r)!.reason}</div> : null}
                    </td>
                    <td className="nowrap mono">{r.registration_id ?? '—'}</td>
                    <td className="sticky-end">
                      <div className="fu-cell">
                        <Link className="btn ghost sm" to={`/manage/applicants/${encodeURIComponent(r.id)}`} aria-label={`View ${r.name}`}>
                          View
                        </Link>
                        {canFill && isDraft(r) ? (
                          <Link className="btn sm" to={fillPath(r.id)} aria-label={`Continue the form of ${r.name}`}>
                            Continue form
                          </Link>
                        ) : null}
                        {canDelete ? (
                          /* Not once the Auditor has approved the form, at any later stage too (the API refuses it as well). */
                          (r as typeof r & { can_delete?: boolean }).can_delete === false ? (
                            <button
                              type="button"
                              className="btn ghost sm locked"
                              aria-label={`Delete ${r.name}`}
                              disabled
                              title="Approved by the Auditor: it can no longer be deleted"
                            >
                              Delete
                            </button>
                          ) : (
                            <button type="button" className="btn ghost sm" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)}>
                              Delete
                            </button>
                          )
                        ) : null}
                        {canApprove && r.can_approve ? (
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => {
                              setDone('');
                              setApproving({ kind: 'one', applicant: r });
                            }}
                            aria-label={r.approval?.batch ? `Resubmit ${r.name}'s form to the officers` : `Approve ${r.name}'s form`}
                          >
                            {/* Rejected back by an officer, still in its batch: approving it resubmits it to the officers. */}
                            {r.approval?.batch ? 'Resubmit' : 'Approve'}
                          </button>
                        ) : canApprove && r.stage === 'SUBMITTED' && !r.approval?.stage ? (
                          /* With the Auditor, but not every uploaded document is verified: Approve is there, and locked. */
                          <div className="approve-locked">
                            <button
                              type="button"
                              className="btn sm locked"
                              disabled
                              aria-label={r.approval?.batch ? `Resubmit ${r.name}'s form to the officers` : `Approve ${r.name}'s form`}
                              aria-describedby={`verify-first-${r.id}`}
                            >
                              {r.approval?.batch ? 'Resubmit' : 'Approve'}
                            </button>
                            <Link
                              id={`verify-first-${r.id}`}
                              className="verify-first"
                              to={`/manage/applicants/${encodeURIComponent(r.id)}`}
                              aria-label={`Verify the documents of ${r.name} first`}
                            >
                              First verify all documents, then approve
                            </Link>
                          </div>
                        ) : null}
                        {canSeeFollowUps ? (
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setFollowing(r)}
                            aria-label={`Follow-up: ${r.name}`}
                            title={canFollowUp && r.approval?.stage !== 'APPROVED' ? 'Add a follow-up' : 'Follow-up history'}
                          >
                            <FollowUpIcon />
                          </button>
                        ) : null}
                        {r.follow_up ? (
                          <div className="fu-latest">
                            <span className={`badge fu-${r.follow_up.status}`}>{r.follow_up.status_label}</span>
                            {r.follow_up.note ? (
                              <div className="fu-note" title={r.follow_up.note}>
                                {r.follow_up.note}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <span className="muted fs13">Not followed up</span>
                        )}
                      </div>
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
        <p className="hint mt16">
          Open a student with View to see the full form, documents and approvals. Students who stopped at a step can be contacted from this
          list; record each call with the follow-up icon.
        </p>
        </>}
      {deleting ? <DeleteRecordDialog applicant={deleting} onClose={() => setDeleting(null)} onDone={() => { setPicks((prev) => prev.filter((p) => p.id !== deleting.id)); setSelected((prev) => { const next = new Set(prev); next.delete(deleting.id); return next; }); setDeleting(null); setDone('Record moved to trash.'); void load(); }} /> : null}
      {following ? (
        <FollowUpDialog applicant={following} onClose={closeFollowUp} onSaved={() => void load()} readOnly={!canFollowUp || following.approval?.stage === 'APPROVED'} />
      ) : null}
      {batching && picks.length ? (
        <CreateBatchDialog
          students={picks}
          rules={batchRules}
          onClose={(refused) => {
            setBatching(false);
            /* Refused (e.g. a student is no longer waiting for a batch): the list shows how things stand now. */
            if (refused) {
              void load();
              reloadBatchSize();
            }
          }}
          onDone={(message) => {
            setBatching(false);
            setPicks([]);
            setDone(message);
            void load();
          }}
        />
      ) : null}
      {approving ? (
        <ApproveDialog
          target={approving}
          onClose={() => setApproving(null)}
          onDone={(message) => {
            setApproving(null);
            setSelected(new Set());
            setDone(message);
            void load();
          }}
        />
      ) : null}
    </ManageShell>
  );
}

