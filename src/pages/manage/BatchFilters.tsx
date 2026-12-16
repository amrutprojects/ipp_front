import { DELIVERY_MODE_LABEL, type BatchExecution, type BatchPlace, type DeliveryMode, type FilterChoice, type ListFilterOptions } from '../../types';
import { Choice, SORTS, sortQuery, type StudentSort } from './StudentFilters';
import { EXECUTION_LABEL } from './BatchRun';

/*
 * The Batches list's filters (GET /manage/batches): its search, the batch's centre, district, technology and delivery mode,
 * its status, whether it is complete, where its students are now (at least one there), with rejected students or none, the day
 * it was created and its start date (from / to, both days included), and the order. Kept in the address, so a link or a
 * refresh opens the list as it was filtered.
 */
export type BatchStatusFilter = BatchExecution;
export type BatchCapacityFilter = 'COMPLETE' | 'NOT_FULL';
export type BatchRejectedFilter = 'YES' | 'NO';
export interface BatchFilters {
  search: string;
  centre_id: string;
  district_id: string;
  technology_id: string;
  delivery_mode: DeliveryMode | '';
  status: BatchStatusFilter | '';
  capacity: BatchCapacityFilter | '';
  place: BatchPlace | '';
  rejected: BatchRejectedFilter | '';
  created_from: string;
  created_to: string;
  start_from: string;
  start_to: string;
  /* Newest first unless chosen otherwise. */
  sort: StudentSort;
}
export const NO_BATCH_FILTERS: BatchFilters = {
  search: '',
  centre_id: '',
  district_id: '',
  technology_id: '',
  delivery_mode: '',
  status: '',
  capacity: '',
  place: '',
  rejected: '',
  created_from: '',
  created_to: '',
  start_from: '',
  start_to: '',
  sort: 'NEWEST',
};

/* As the Batch Execution Status column says. */
const STATUSES: { value: BatchStatusFilter; label: string }[] = (
  ['NOT_STARTED', 'READY', 'SCHEDULED', 'ONGOING', 'END_DUE', 'ENDED'] as const
).map((value) => ({ value, label: EXECUTION_LABEL[value] }));
/* As the Status column's badge says. */
const CAPACITIES: { value: BatchCapacityFilter; label: string }[] = [
  { value: 'COMPLETE', label: 'Complete' },
  { value: 'NOT_FULL', label: 'Incomplete' },
];
/*
 * In the order the Where it is now column tells them. Super Admin is not offered (no student reaches that old stage now,
 * the last officer level that is on gives the final approval); it stays listed only when a link has chosen it.
 */
const PLACES: { value: BatchPlace; label: string }[] = [
  { value: 'DIVISION', label: 'Divisional Officer' },
  { value: 'COEP', label: 'COEP' },
  { value: 'HEAD_OFFICE', label: 'Head Office' },
  { value: 'ADMIN', label: 'Super Admin' },
  { value: 'APPROVED', label: 'Final approved' },
  { value: 'AUDITOR', label: 'Sent back to the Auditor' },
];
const REJECTED: { value: BatchRejectedFilter; label: string }[] = [
  { value: 'YES', label: 'Has rejected students' },
  { value: 'NO', label: 'No rejected students' },
];
const MODES = (Object.keys(DELIVERY_MODE_LABEL) as DeliveryMode[]).map((value) => ({ value, label: DELIVERY_MODE_LABEL[value] }));

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAYS = ['created_from', 'created_to', 'start_from', 'start_to'] as const;
const IDS = ['centre_id', 'district_id', 'technology_id'] as const;

/* The filters of an address (?status=READY&centre_id=…); a value the list does not offer is left out. */
export function batchFiltersFromAddress(params: URLSearchParams): BatchFilters {
  const of = <T extends string>(key: string, list: { value: T }[]): T | '' => list.find((o) => o.value === params.get(key))?.value ?? '';
  const f: BatchFilters = {
    ...NO_BATCH_FILTERS,
    search: (params.get('search') ?? '').trim().slice(0, 100),
    delivery_mode: of('delivery_mode', MODES),
    status: of('status', STATUSES),
    capacity: of('capacity', CAPACITIES),
    place: of('place', PLACES),
    rejected: of('rejected', REJECTED),
    sort: of('sort', SORTS) || NO_BATCH_FILTERS.sort,
  };
  for (const key of IDS) f[key] = UUID.test(params.get(key) ?? '') ? params.get(key)! : '';
  for (const key of DAYS) f[key] = DAY.test(params.get(key) ?? '') ? params.get(key)! : '';
  return f;
}

/* The address of the filters: only what is set (newest first is the default order). */
export function batchFiltersToAddress(f: BatchFilters): URLSearchParams {
  const out = new URLSearchParams();
  for (const [key, value] of Object.entries(f)) if (value && !(key === 'sort' && value === NO_BATCH_FILTERS.sort)) out.set(key, value);
  return out;
}

/* What GET /manage/batches is asked for. */
export function batchListQuery(f: BatchFilters): Record<string, string | undefined> {
  const { sort, ...rest } = f;
  return { ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v || undefined])), ...sortQuery(sort) };
}

/* Anything set but the order: the list then says "No batches match." when empty. */
export const anyBatchFilter = (f: BatchFilters) => Object.entries(f).some(([key, value]) => key !== 'sort' && value !== '');

/* "End date must be on or after the start date" (the API refuses it too); '' = fine. */
export function batchRangeIssue(f: BatchFilters): string {
  const wrong = (from: string, to: string) => from && to && to < from;
  return wrong(f.created_from, f.created_to) || wrong(f.start_from, f.start_to) ? 'End date must be on or after the start date' : '';
}

const choices = (list: FilterChoice[] | undefined) => (list ?? []).map((c) => ({ value: c.id, label: c.name }));

function Day({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (v: string) => void }) {
  return (
    <label>
      {label}
      <input className="inp" type="date" value={value} min={min || undefined} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export default function BatchFiltersBar({
  value,
  options,
  failed,
  canSeeFinal,
  onChange,
  onClear,
}: {
  value: BatchFilters;
  /* null = not loaded (yet); `failed` = they could not be. */
  options: ListFilterOptions | null;
  failed: boolean;
  /* Final approved is a choice only for those who see final approval (final_approved.view). */
  canSeeFinal: boolean;
  onChange: (patch: Partial<BatchFilters>) => void;
  onClear: () => void;
}) {
  const issue = batchRangeIssue(value);
  return (
    <div className="filters" role="group" aria-label="Batch filters">
      <div className="filters-grid">
        <Choice label="District" all="All districts" value={value.district_id} options={choices(options?.districts)} onChange={(v) => onChange({ district_id: v })} />
        <Choice label="Centre" all="All centres" value={value.centre_id} options={choices(options?.centres)} onChange={(v) => onChange({ centre_id: v })} />
        <Choice
          label="Technology"
          all="All technologies"
          value={value.technology_id}
          options={choices(options?.technologies)}
          onChange={(v) => onChange({ technology_id: v })}
        />
        <Choice
          label="Delivery mode"
          all="All modes"
          value={value.delivery_mode}
          options={MODES}
          onChange={(v) => onChange({ delivery_mode: v as BatchFilters['delivery_mode'] })}
        />
        <Choice
          label="Batch Execution Status"
          all="All"
          value={value.status}
          options={STATUSES}
          onChange={(v) => onChange({ status: v as BatchFilters['status'] })}
        />
        <Choice
          label="Capacity"
          all="All"
          value={value.capacity}
          options={CAPACITIES}
          onChange={(v) => onChange({ capacity: v as BatchFilters['capacity'] })}
        />
        <Choice
          label="Where the students are"
          all="Anywhere"
          value={value.place}
          options={PLACES.filter((p) => (canSeeFinal || p.value !== 'APPROVED') && (p.value !== 'ADMIN' || value.place === 'ADMIN'))}
          onChange={(v) => onChange({ place: v as BatchFilters['place'] })}
        />
        <Choice
          label="Rejected students"
          all="All"
          value={value.rejected}
          options={REJECTED}
          onChange={(v) => onChange({ rejected: v as BatchFilters['rejected'] })}
        />
        <Day label="Created from" value={value.created_from} onChange={(v) => onChange({ created_from: v })} />
        <Day label="Created to" value={value.created_to} min={value.created_from} onChange={(v) => onChange({ created_to: v })} />
        <Day label="Start date from" value={value.start_from} onChange={(v) => onChange({ start_from: v })} />
        <Day label="Start date to" value={value.start_to} min={value.start_from} onChange={(v) => onChange({ start_to: v })} />
        <label>
          Sort
          <select className="inp" value={value.sort} onChange={(e) => onChange({ sort: e.target.value as StudentSort })}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {issue ? (
          <span className="err" role="alert">
            {issue}
          </span>
        ) : null}
        {failed ? <span className="err">Could not load the filter choices. Choose Refresh to try again.</span> : null}
      </div>
      <button type="button" className="btn ghost sm" onClick={onClear}>
        Clear filters
      </button>
    </div>
  );
}
