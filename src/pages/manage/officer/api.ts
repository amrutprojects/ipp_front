import { api, datedName, downloadFile, fetchBlob, type PageMeta } from '../../../api';
import type {
  ApplicationDetail,
  ApplicationListQuery,
  ApplicationRow,
  ApprovalSummary,
  ApproveResult,
  BatchListQuery,
  BatchRow,
  Centre,
  Chain,
  ChainChange,
  ChainState,
  DashboardFigures,
  District,
  HeadOfficeChange,
  HeadOfficeState,
  NamedRef,
  Officer,
  OfficersResult,
} from './types';

/*
 * Every call of the officers' approvals (ipp_api docs/OFFICER_APPROVALS.md): the paths of Sarthi's /ipp-approvals under
 * /manage/officer, with the panel session. Thin and typed: no state, no UI concerns.
 */
const BASE = '/manage/officer';
const realm = 'manage' as const;
/* The batch filter offers at most this many pages of 100 batches. */
const BATCH_OPTION_PAGES = 10;

const documentPath = (id: string, code: string) => `${BASE}/applications/${encodeURIComponent(id)}/documents/${encodeURIComponent(code)}`;

type Query = Record<string, string | number | undefined>;

/* IPP_Officer_Applications_2026-12-13.xlsx: the name the server gives, when the browser does not pass it on. */
const exportName = (list: string, ext: 'xlsx' | 'pdf') => datedName(`IPP_Officer_${list}`, ext);
/* A PDF of a list: a table of its rows (list), or each application's details (details). */
export type PdfLayout = 'list' | 'details';
/* The list's query without its page: the export has every row. */
const allPages = <Q extends { page?: number; limit?: number }>({ page: _page, limit: _limit, ...rest }: Q) => rest as Query;

async function list<T>(path: string, query: Query & { limit: number }) {
  const { data, meta } = await api<T[]>(path, { realm, query });
  const items = data ?? [];
  const fallback: PageMeta = { page: 1, limit: query.limit, total: items.length, totalPages: 1 };
  return { items, meta: meta ?? fallback };
}
const get = async <T>(path: string, query?: Query) => (await api<T>(path, { realm, query })).data;
const send = async <T>(method: string, path: string, body: unknown) => (await api<T>(path, { realm, method, body })).data;

/* The body of an approval: the reason only when there is one. */
const withReason = (reason: string | null) => (reason ? { reason } : {});

export const officerApi = {
  summary: () => get<ApprovalSummary>(`${BASE}/summary`),
  /* centreCode: the figures of that centre only (within the user's districts, for a Divisional Officer). */
  dashboard: (centreCode?: string) => get<DashboardFigures>(`${BASE}/dashboard`, { centreCode: centreCode || undefined }),
  /* The dashboard's "By centre", of the same centre as the figures: an Excel workbook or a PDF table. */
  exportDashboard: (centreCode: string | undefined, ext: 'xlsx' | 'pdf') =>
    downloadFile(`${BASE}/dashboard/export.${ext}`, realm, exportName('By_Centre', ext), {
      centreCode: centreCode || undefined,
      layout: ext === 'pdf' ? 'list' : undefined,
    }),
  districts: () => get<District[]>(`${BASE}/districts`),
  /* The Gender filter's choices (Masters → Dropdown lists → GENDER). */
  genders: () => get<NamedRef[]>(`${BASE}/genders`),
  /* The centres of the batches, for the filters: codes and names only. */
  centres: () => get<Centre[]>(`${BASE}/centres`),

  applications: (query: ApplicationListQuery) => list<ApplicationRow>(`${BASE}/applications`, { ...query }),
  /* Every application of the list, as filtered, searched and sorted: an Excel workbook. */
  exportApplications: (query: ApplicationListQuery) =>
    downloadFile(`${BASE}/applications/export.xlsx`, realm, exportName('Applications', 'xlsx'), allPages(query)),
  /* The same as a PDF: a table of the applications, or each one's details. */
  exportApplicationsPdf: (query: ApplicationListQuery, layout: PdfLayout) =>
    downloadFile(`${BASE}/applications/export.pdf`, realm, exportName(layout === 'details' ? 'Applications_Details' : 'Applications', 'pdf'), {
      ...allPages(query),
      layout,
    }),
  application: (id: string) => get<ApplicationDetail>(`${BASE}/applications/${encodeURIComponent(id)}`),
  documentBlob: (id: string, code: string, signal?: AbortSignal) => fetchBlob(documentPath(id, code), realm, signal),
  downloadDocument: (id: string, code: string, fileName: string) => downloadFile(documentPath(id, code), realm, fileName),

  /* A second approval needs its reason (3–500 characters; 422 without it), one for all approved together; null = none. */
  approve: (ids: string[], reason: string | null) => send<ApproveResult>('POST', `${BASE}/approve`, { ids, ...withReason(reason) }),
  approveBatch: (batchId: string, reason: string | null) =>
    send<ApproveResult>('POST', `${BASE}/batches/${encodeURIComponent(batchId)}/approve`, withReason(reason)),
  /* Both answer 409 NOT_YOURS_TO_DECIDE when the application has moved on in the meantime. */
  approveOne: (id: string, reason: string | null) =>
    send<ApplicationDetail>('POST', `${BASE}/applications/${encodeURIComponent(id)}/approve`, withReason(reason)),
  reject: (id: string, reason: string) => send<ApplicationDetail>('POST', `${BASE}/applications/${encodeURIComponent(id)}/reject`, { reason }),

  batches: (query: BatchListQuery) => list<BatchRow>(`${BASE}/batches`, { ...query }),
  /* Every batch of the list, as filtered, searched and sorted: an Excel workbook. */
  exportBatches: (query: BatchListQuery) => downloadFile(`${BASE}/batches/export.xlsx`, realm, exportName('Batches', 'xlsx'), allPages(query)),
  /* The same as a PDF table. */
  exportBatchesPdf: (query: BatchListQuery) =>
    downloadFile(`${BASE}/batches/export.pdf`, realm, exportName('Batches', 'pdf'), { ...allPages(query), layout: 'list' }),
  batch: (id: string) => get<BatchRow>(`${BASE}/batches/${encodeURIComponent(id)}`),
  batchOptions: async (districtId?: string) => {
    const all: BatchRow[] = [];
    for (let page = 1; page <= BATCH_OPTION_PAGES; page++) {
      const { items, meta } = await list<BatchRow>(`${BASE}/batches`, { page, limit: 100, districtId, sortBy: 'receivedAt', sortOrder: 'DESC' });
      all.push(...items);
      if (!items.length || page >= meta.totalPages) break;
    }
    return all;
  },

  officers: () => get<OfficersResult>(`${BASE}/officers`),
  setOfficerDistricts: (userId: string, districtIds: string[]) =>
    send<Officer>('PUT', `${BASE}/officers/${encodeURIComponent(userId)}/districts`, { districtIds }),

  headOffice: () => get<HeadOfficeState>(`${BASE}/head-office`),
  setHeadOffice: (enabled: boolean) => send<HeadOfficeChange>('PUT', `${BASE}/head-office`, { enabled }),
  chain: () => get<ChainState>(`${BASE}/chain`),
  /* Super Admin: any of the three levels; the waiting forms of a level switched off move to the next one that is on. */
  setChain: (change: Partial<Chain>) => send<ChainChange>('PUT', `${BASE}/chain`, change),
};
