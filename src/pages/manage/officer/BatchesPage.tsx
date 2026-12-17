import { Link } from 'react-router-dom';
import { officerApi } from './api';
import CentreFilter from './CentreFilter';
import { BatchApprovalCell } from '../BatchApprovalStatus';
import { useExports } from '../ExportButtons';
import { Badge, ForWhom, LoadProblem, Loading, OfficerShell, PageHead, StageCounts, Wrap } from './common';
import { useApprovalSummary, useBatches, useDebouncedSearch, useExistingPage, useListParams, useOfficerDistricts } from './hooks';
import { BATCH_STATUS_LABEL, BATCH_STATUS_TONE } from './labels';
import ServerTable, { type ServerColumn, type ServerSort } from './ServerTable';
import { BATCH_STATUSES, type BatchRow, type BatchSort } from './types';
import { batchPath, centreParam, fmt } from './utils';

const PAGE_SIZE = 25;
const SORTS: readonly BatchSort[] = ['receivedAt', 'name'];

/* As sent: not started, ongoing since …, ended on …; "—" when the API does not say. */
export function BatchStatusCell({ batch }: { batch: BatchRow }) {
  if (!batch.status) return <>—</>;
  return (
    <>
      <Badge tone={BATCH_STATUS_TONE[batch.status]}>{BATCH_STATUS_LABEL[batch.status]}</Badge>
    </>
  );
}

const COLUMNS: ServerColumn<BatchRow>[] = [
  {
    key: 'name',
    label: 'Batch',
    sortKey: 'name',
    render: (b) => (
      <>
        <Link to={batchPath(b.id)}>{b.name}</Link>
        <div className="mono fs12">{b.code}</div>
      </>
    ),
  },
  { key: 'district', label: 'District', render: (b) => b.district.name },
  {
    key: 'centre',
    label: 'Centre',
    render: (b) => (
      <Wrap min={88}>
        {b.centre.name}
        <div className="mono fs12 muted">{b.centre.code}</div>
      </Wrap>
    ),
  },
  { key: 'students', label: 'Students', render: (b) => fmt(b.students) },
  { key: 'approvalStatus', label: 'Batch Approval Status', render: (b) => <BatchApprovalCell status={b.approvalStatus} /> },
  { key: 'status', label: 'Batch status', render: (b) => <BatchStatusCell batch={b} /> },
  {
    key: 'stages',
    label: 'Where they are now',
    render: (b) => (
      <Wrap min={180}>
        <StageCounts stages={b.stages} />
      </Wrap>
    ),
  },
  { key: 'toDecide', label: 'To decide', render: (b) => (b.toDecide ? <b>{fmt(b.toDecide)}</b> : '0') },
  {
    key: 'actions',
    label: 'Actions',
    render: (b) => (
      <Link to={batchPath(b.id)} className="btn ghost sm">
        Open
        <ForWhom>{`batch ${b.code}`}</ForWhom>
      </Link>
    ),
  },
];

/* The batches the Auditor has sent: a batch is listed when the user may see at least one of its applications. */
export default function OfficerBatchesPage() {
  const { text, id, oneOf, page, update } = useListParams();
  const search = text('q');
  const districtId = id('district');
  const centreCode = centreParam(text);
  const status = oneOf('status', BATCH_STATUSES);
  const sortBy = oneOf('sort', SORTS);
  const sortOrder = oneOf('dir', ['ASC', 'DESC'] as const) ?? 'ASC';
  const sort: ServerSort | undefined = sortBy ? { sortBy, sortOrder } : undefined;
  const [searchInput, setSearchInput] = useDebouncedSearch(search, (q) => update({ q }));

  const summary = useApprovalSummary();
  const own = summary.data?.districts;
  const allDistricts = useOfficerDistricts(summary.isSuccess && !own);
  const districts = own ?? allDistricts.data ?? [];
  const query = {
    page,
    limit: PAGE_SIZE,
    search: search || undefined,
    status,
    districtId: districtId || undefined,
    centreCode: centreCode || undefined,
    sortBy,
    sortOrder: sortBy ? sortOrder : undefined,
  };
  const list = useBatches(query);
  /* Every batch of the list, as filtered, searched and sorted: an Excel workbook or a PDF table. */
  const exports = useExports({
    what: 'the batches',
    excel: () => officerApi.exportBatches(query),
    pdfList: () => officerApi.exportBatchesPdf(query),
  });
  useExistingPage(page, list.isPlaceholderData ? undefined : list.data?.meta.totalPages, (p) => update({ page: String(p) }));

  return (
    <OfficerShell crumbs={[{ l: 'Batches' }]} tab="batches" docTitle="IPP batches">
      <PageHead title="IPP Batches" sub="Batches of student forms sent by the IPP Auditor. Counts cover the applications you may see." />

      <div className="filters" role="search" aria-label="Filter batches">
        <div className="filters-grid">
          <label htmlFor="ipp-batch-q">
            Search
            <input id="ipp-batch-q" className="inp" placeholder="Code, name or centre" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
          </label>
          <label htmlFor="ipp-batch-district">
            District
            <select id="ipp-batch-district" className="inp" value={districtId} onChange={(e) => update({ district: e.target.value })}>
              <option value="">All districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              {districtId && !districts.some((d) => d.id === districtId) ? <option value={districtId}>Selected district</option> : null}
            </select>
          </label>
          <CentreFilter id="ipp-batch-centre" value={centreCode} onChange={(centre) => update({ centre })} />
          <label htmlFor="ipp-batch-status">
            Batch status
            <select id="ipp-batch-status" className="inp" value={status ?? ''} onChange={(e) => update({ status: e.target.value })}>
              <option value="">Any batch status</option>
              {BATCH_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {BATCH_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => {
            setSearchInput('');
            update({ q: '', district: '', centre: '', status: '' });
          }}
        >
          Reset
        </button>
        {exports.buttons}
      </div>
      {exports.problem}

      {list.isError ? (
        <LoadProblem error={list.error} what="the batches" onRetry={list.refetch} />
      ) : !list.data ? (
        <Loading what="batches" />
      ) : (
        <ServerTable
          label="Batches"
          rows={list.data.items}
          rowKey={(b) => b.id}
          columns={COLUMNS}
          meta={list.data.meta}
          page={page}
          onPage={(p) => update({ page: String(p) })}
          sort={sort}
          onSort={(s) => update({ sort: s.sortBy, dir: s.sortOrder })}
          fetching={list.isFetching}
          emptyText={search || districtId || centreCode || status ? 'No batches match these filters.' : 'No batches yet. They appear here when IPP sends one.'}
        />
      )}
    </OfficerShell>
  );
}
