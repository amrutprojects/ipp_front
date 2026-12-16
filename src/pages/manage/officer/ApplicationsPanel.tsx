import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import ApplicationsTable from './ApplicationsTable';
import BulkBar from './BulkBar';
import { officerApi } from './api';
import { useExports } from '../ExportButtons';
import CentreFilter from './CentreFilter';
import { useInSarthiFrame } from './SarthiFrame';
import SarthiSelect from './SarthiSelect';
import { DecisionNotice, LoadProblem, Loading } from './common';
import { ApproveModal, RejectModal } from './DecisionDialogs';
import {
  useApplications,
  useBatch,
  useBatchOptions,
  useDebouncedSearch,
  useDecisions,
  useExistingPage,
  useListParams,
  useOfficerDistricts,
  useOfficerGenders,
  useOfficerLevels,
  useRowSelection,
} from './hooks';
import {
  BATCH_STATUS_LABEL,
  PAST_LABEL,
  STAGE_LABEL,
  approveOneQuestion,
  batchDecisionStages,
  chainOf,
  pastChoices,
  stageAfterApproval,
  stageAfterRejection,
  stageChoices,
} from './labels';
import type { ServerSort } from './ServerTable';
import {
  APPLICATION_VIEWS,
  BATCH_STATUSES,
  DISABILITY,
  PAST_LEVELS,
  STAGES,
  type ApplicationRow,
  type ApplicationSort,
  type ApplicationView,
  type ApprovalSummary,
  type BatchRow,
  type Stage,
} from './types';
import { centreParam, fmt } from './utils';

const PAGE_SIZE = 25;
const SORTS: readonly ApplicationSort[] = ['stageUpdatedAt', 'name', 'registrationId'];
export const VIEWS: Record<ApplicationView, { label: string; hint: string; empty: string }> = {
  TO_DECIDE: {
    label: 'To decide',
    hint: 'Applications that wait for your decision now.',
    empty: 'No application waits for your decision.',
  },
  SENT_ON: {
    label: 'Sent on',
    hint: 'Applications that have gone on above your level, final approvals included.',
    empty: 'No application has gone on above your level.',
  },
  SENT_BACK: {
    label: 'Sent back',
    hint: 'Applications that a rejection has sent back below your level.',
    empty: 'No application is sent back below your level.',
  },
  ALL: { label: 'All', hint: 'Every application you may see.', empty: 'No applications yet. They appear here when IPP sends a batch.' },
};

const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

interface Props {
  summary: ApprovalSummary;
  /* On a batch's own page: only its applications, without the batch and district filters. */
  batch?: BatchRow;
  defaultView: ApplicationView;
}

/*
 * Applications with their tabs, filters, bulk bar and decisions: the Applications screen, and the list on a batch's
 * page. A user who decides at no stage reads the whole list: no tabs, no checkboxes, no decisions.
 */
export default function ApplicationsPanel({ summary, batch, defaultView }: Props) {
  const location = useLocation();
  const { text, id, oneOf, page, update } = useListParams();
  const decides = summary.stages.length > 0;
  const chain = chainOf(summary);
  const levels = useOfficerLevels();
  const view: ApplicationView = decides ? (oneOf('view', APPLICATION_VIEWS) ?? defaultView) : 'ALL';
  const search = text('q');
  const stage = oneOf('stage', STAGES);
  /* Past a level (the dashboard's approval pipeline): a choice of the Stage filter, as a stage is. */
  const past = stage ? undefined : oneOf('past', PAST_LEVELS);
  const pasts = pastChoices(chain, past, levels);
  const batchStatus = batch ? undefined : oneOf('batchStatus', BATCH_STATUSES);
  /* The course a bar of the dashboard opens; no list of them here, so it shows as a filter to remove. */
  const course = batch ? '' : text('course');
  const districtId = batch ? '' : id('district');
  /* The batch's centre (code), as the dashboard's "By centre" opens it. */
  const centreCode = batch ? '' : centreParam(text);
  const batchId = batch ? batch.id : id('batch');
  /* As chosen in the form; also within one batch. */
  const genderId = id('gender');
  const disability = oneOf('disability', DISABILITY);
  const sortBy = oneOf('sort', SORTS);
  const sortOrder = oneOf('dir', ['ASC', 'DESC'] as const) ?? 'ASC';
  const sort: ServerSort | undefined = sortBy ? { sortBy, sortOrder } : undefined;

  const [searchInput, setSearchInput] = useDebouncedSearch(search, (q) => update({ q }));
  const query = {
    page,
    limit: PAGE_SIZE,
    view,
    search: search || undefined,
    stage,
    past,
    batchStatus,
    course: course || undefined,
    batchId: batchId || undefined,
    districtId: districtId || undefined,
    centreCode: centreCode || undefined,
    genderId: genderId || undefined,
    disability,
    sortBy,
    sortOrder: sortBy ? sortOrder : undefined,
  };
  const list = useApplications(query);
  /* Every application of the list, as filtered, searched and sorted: an Excel workbook, a PDF table, or a PDF of each one's details. */
  const exports = useExports({
    what: 'the applications',
    excel: () => officerApi.exportApplications(query),
    pdfList: () => officerApi.exportApplicationsPdf(query, 'list'),
    pdfDetails: () => officerApi.exportApplicationsPdf(query, 'details'),
  });
  useExistingPage(page, list.isPlaceholderData ? undefined : list.data?.meta.totalPages, (p) => update({ page: String(p) }));

  /* Filter options: the officer's own districts, or all of them; the batches of the chosen district. */
  const allDistricts = useOfficerDistricts(!batch && !summary.districts);
  const genders = useOfficerGenders().data ?? [];
  const districts = summary.districts ?? allDistricts.data ?? [];
  const batchOptions = useBatchOptions(districtId || undefined, !batch);
  const sarthi = useInSarthiFrame();
  const filteredBatch = useBatch(batch ? '' : batchId);
  const chosenBatch = batch ?? filteredBatch.data;

  const scope = [view, search, stage, past, batchStatus, course, districtId, centreCode, batchId, genderId, disability].join('|');
  const decisions = useDecisions(scope);
  const selection = useRowSelection(scope);
  const [approving, setApproving] = useState<ApplicationRow | null>(null);
  const [rejecting, setRejecting] = useState<ApplicationRow | null>(null);

  const rows = list.data?.items ?? [];
  /* Sent on and Sent back hold nothing to decide, so nothing to choose. */
  const selectable = decides && (view === 'TO_DECIDE' || view === 'ALL');
  const counts: Partial<Record<ApplicationView, number>> = batch
    ? { TO_DECIDE: batch.toDecide, ALL: batch.students }
    : (summary.views ?? { TO_DECIDE: summary.toDecide, ALL: sum(summary.counts) });
  const otherFilters = !!search || !!stage || !!past || !!batchStatus || !!course || !!genderId || !!disability;
  const filtered = otherFilters || !!districtId || !!centreCode || (!batch && !!batchId);

  const label = (s: ReturnType<typeof stageAfterApproval>) => (s ? STAGE_LABEL[s] : null);

  /*
   * Where the chosen applications are, for the bulk confirmation, which names the next approval authority: the one stage
   * the user decides at, else the stages of the chosen rows as listed in this scope (the choice is kept across pages).
   */
  const seen = useRef({ scope, stages: new Map<string, Stage>() });
  if (seen.current.scope !== scope) seen.current = { scope, stages: new Map() };
  for (const r of rows) seen.current.stages.set(r.id, r.stage);
  const chosenStages = (): Stage[] => {
    if (summary.stages.length <= 1) return summary.stages;
    const known = [...selection.ids].map((rowId) => seen.current.stages.get(rowId));
    return known.every((s): s is Stage => !!s) ? [...new Set(known)] : summary.stages;
  };

  const reset = () => {
    setSearchInput('');
    update({ q: '', stage: '', past: '', batchStatus: '', course: '', district: '', centre: '', batch: '', gender: '', disability: '' });
  };
  /* The batches of the chosen district, and of the chosen centre. */
  const batchChoices = [
    { value: '', label: 'All batches' },
    ...(batchOptions.data ?? []).filter((b) => !centreCode || b.centre?.code === centreCode).map((b) => ({ value: b.id, label: `${b.code} · ${b.name}` })),
  ];
  if (batchId && !batchChoices.some((o) => o.value === batchId)) {
    batchChoices.push({ value: batchId, label: filteredBatch.data ? `${filteredBatch.data.code} · ${filteredBatch.data.name}` : 'Selected batch' });
  }

  return (
    <>
      {decides ? (
        <>
          <div className="oa-tabs" role="group" aria-label="Applications">
            {APPLICATION_VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                className={view === v ? 'oa-tab on' : 'oa-tab'}
                aria-pressed={view === v}
                onClick={() => update({ view: v === defaultView ? '' : v })}
              >
                {VIEWS[v].label} {counts[v] !== undefined ? <b>{fmt(counts[v]!)}</b> : null}
              </button>
            ))}
          </div>
          <p className="hint oa-tab-hint">{VIEWS[view].hint}</p>
        </>
      ) : null}

      <div className="filters" role="search" aria-label="Filter applications">
        <div className="filters-grid">
          <label htmlFor="ipp-q">
            Search
            <input
              id="ipp-q"
              className="inp"
              placeholder="Name, registration ID, mobile or email"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
          <label htmlFor="ipp-stage">
            Stage
            <select
              id="ipp-stage"
              className="inp"
              value={stage ?? (past ? `past:${past}` : '')}
              onChange={(e) => {
                const v = e.target.value;
                update(v.startsWith('past:') ? { stage: '', past: v.slice(5) } : { stage: v, past: '' });
              }}
            >
              <option value="">All stages</option>
              <optgroup label="Where it is now">
                {stageChoices(chain, stage, levels).map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABEL[s]}
                  </option>
                ))}
              </optgroup>
              {pasts.length ? (
                <optgroup label="Approved by a level, wherever it is now">
                  {pasts.map((l) => (
                    <option key={l} value={`past:${l}`}>
                      {PAST_LABEL[l]}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </label>
          <label htmlFor="ipp-gender">
            Gender
            <select id="ipp-gender" className="inp" value={genderId} onChange={(e) => update({ gender: e.target.value })}>
              <option value="">All genders</option>
              {genders.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              {genderId && !genders.some((g) => g.id === genderId) ? <option value={genderId}>Selected gender</option> : null}
            </select>
          </label>
          <label htmlFor="ipp-disability">
            Disability Above 40%
            <select id="ipp-disability" className="inp" value={disability ?? ''} onChange={(e) => update({ disability: e.target.value })}>
              <option value="">All</option>
              {DISABILITY.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          {batch ? null : (
            <>
              <label htmlFor="ipp-batch-status">
                Batch status
                <select id="ipp-batch-status" className="inp" value={batchStatus ?? ''} onChange={(e) => update({ batchStatus: e.target.value })}>
                  <option value="">Any batch status</option>
                  {BATCH_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {BATCH_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
              {course ? (
                <div className="oa-course">
                  <span id="ipp-course-label">Course</span>
                  <button
                    id="ipp-course"
                    type="button"
                    className="oa-tab on"
                    title="Remove this filter"
                    aria-label={`Course: ${course}. Remove this filter`}
                    onClick={() => update({ course: '' })}
                  >
                    {course} <span aria-hidden="true">×</span>
                  </button>
                </div>
              ) : null}
              <label htmlFor="ipp-district">
                District
                <select id="ipp-district" className="inp" value={districtId} onChange={(e) => update({ district: e.target.value, batch: '' })}>
                  <option value="">All districts</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                  {districtId && !districts.some((d) => d.id === districtId) ? <option value={districtId}>Selected district</option> : null}
                </select>
              </label>
              <CentreFilter id="ipp-centre" value={centreCode} onChange={(centre) => update({ centre, batch: '' })} />
              {sarthi ? (
                /* Sarthi's Batch filter: a dropdown with a search box (the label sits beside it, so a click in the list is not the label's). */
                <div className="sa-fld">
                  <label htmlFor="ipp-batch">Batch</label>
                  <SarthiSelect
                    id="ipp-batch"
                    label="batch"
                    options={batchChoices}
                    value={batchId}
                    placeholder="All batches"
                    searchPlaceholder="Search code or name…"
                    onChange={(v) => update({ batch: v })}
                  />
                </div>
              ) : (
                <label htmlFor="ipp-batch">
                  Batch
                  <select id="ipp-batch" className="inp" value={batchId} onChange={(e) => update({ batch: e.target.value })}>
                    {batchChoices.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
        </div>
        <button type="button" className="btn ghost sm" onClick={reset}>
          Reset
        </button>
        {exports.buttons}
      </div>
      {exports.problem}

      <DecisionNotice value={decisions.notice} />

      {list.isError ? (
        <LoadProblem error={list.error} what="the applications" onRetry={list.refetch} />
      ) : list.isPending || !list.data ? (
        <Loading what="applications" />
      ) : (
        <>
          {selectable ? (
            <BulkBar
              selection={selection}
              rows={rows}
              batch={batch ? undefined : chosenBatch}
              otherFilters={otherFilters}
              chosenStages={chosenStages()}
              batchStages={chosenBatch ? batchDecisionStages(summary.stages, chosenBatch.stages) : summary.stages}
              chain={chain}
              busy={decisions.busy}
              error={decisions.approveError}
              onOpen={decisions.resetApprove}
              onApprove={decisions.approveMany}
            />
          ) : null}
          <ApplicationsTable
            rows={rows}
            meta={list.data.meta}
            page={page}
            onPage={(p) => update({ page: String(p) })}
            sort={sort}
            onSort={(s) => update({ sort: s.sortBy, dir: s.sortOrder })}
            fetching={list.isFetching}
            emptyText={filtered ? 'No applications match these filters.' : VIEWS[view].empty}
            selection={selectable ? selection : null}
            hideBatch={!!batch}
            back={location.pathname + location.search}
            onApprove={(row) => {
              decisions.resetApprove();
              setApproving(row);
            }}
            onReject={(row) => {
              decisions.resetReject();
              setRejecting(row);
            }}
          />
        </>
      )}

      {approving ? (
        <ApproveModal
          title={`Approve — ${approving.name} (${approving.registrationId})`}
          message={approveOneQuestion(stageAfterApproval(approving.stage, chain))}
          confirmLabel={decisions.busy ? 'Approving…' : 'Approve application'}
          askReason={approving.reasonRequired}
          busy={decisions.busy}
          error={decisions.approveError}
          onClose={() => setApproving(null)}
          onApprove={(reason) =>
            decisions.approveOne(approving.id, reason, () => {
              selection.set([approving.id], false);
              setApproving(null);
            })
          }
        />
      ) : null}
      {rejecting ? (
        <RejectModal
          name={rejecting.name}
          registrationId={rejecting.registrationId}
          returnsTo={label(stageAfterRejection(rejecting.stage, chain))}
          busy={decisions.rejecting}
          error={decisions.rejectError}
          onClose={() => setRejecting(null)}
          onReject={(reason) =>
            decisions.reject(rejecting.id, reason, () => {
              selection.set([rejecting.id], false);
              setRejecting(null);
            })
          }
        />
      ) : null}
    </>
  );
}
