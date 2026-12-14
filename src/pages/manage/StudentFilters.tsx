import { APPLICATION_STAGES, type ApplicationStage, type FilterChoice, type ListFilterOptions, type Stage, type Summary, type VerifiedFilter } from '../../types';

/* How the list is sorted: by name (A–Z, Z–A) or by the day the account was created (oldest or newest first). */
export type StudentSort = 'NAME_ASC' | 'NAME_DESC' | 'OLDEST' | 'NEWEST';
export const SORTS: { value: StudentSort; label: string }[] = [
  { value: 'NAME_ASC', label: 'Alphabetically (A-Z)' },
  { value: 'NAME_DESC', label: 'Alphabetically (Z-A)' },
  { value: 'OLDEST', label: 'Date (Old First)' },
  { value: 'NEWEST', label: 'Date (New First)' },
];
/* What GET /manage/applicants is asked for, for a sort; newest first is its own order (nothing to send). */
const SORT_QUERY: Record<StudentSort, { sortBy?: 'name' | 'createdAt'; sortOrder?: 'ASC' | 'DESC' }> = {
  NAME_ASC: { sortBy: 'name', sortOrder: 'ASC' },
  NAME_DESC: { sortBy: 'name', sortOrder: 'DESC' },
  OLDEST: { sortBy: 'createdAt', sortOrder: 'ASC' },
  NEWEST: {},
};
export const sortQuery = (sort: StudentSort) => SORT_QUERY[sort];

/* What the list is filtered by; '' = all. The summary tiles also set `stage` (SUBMITTED = submitted, at any approval stage). */
export interface ListFilters {
  district_id: string;
  caste_id: string;
  technology_id: string;
  /* A choice of Masters → Dropdown lists → GENDER, as chosen in the form. */
  gender_id: string;
  /* The form's "Is Candidate Disability Above 40% ?" answer. */
  disability: Disability | '';
  stage: ApplicationStage | Stage | '';
  documents: VerifiedFilter | '';
  centre_id: string;
  final: VerifiedFilter | '';
  /* The day the account was created: from / to (YYYY-MM-DD), both included. */
  created_from: string;
  created_to: string;
  /* Newest first unless chosen otherwise. */
  sort: StudentSort;
  /* The form's educational status (Third Year, Final Year, Completed): no dropdown here, set by a link of the Dashboard. */
  educational_status: EducationalStatus | '';
}
export const NO_FILTERS: ListFilters = {
  district_id: '',
  caste_id: '',
  technology_id: '',
  gender_id: '',
  disability: '',
  stage: '',
  documents: '',
  centre_id: '',
  final: '',
  created_from: '',
  created_to: '',
  sort: 'NEWEST',
  educational_status: '',
};

/* The educational statuses of the form: these strings are the codes it stores. */
export const EDUCATIONAL_STATUSES = ['Third Year', 'Final Year', 'Completed'] as const;
export type EducationalStatus = (typeof EDUCATIONAL_STATUSES)[number];
/* The status an address gives (?educational_status=Final%20Year); anything else = all (''). */
export const educationalStatusOf = (value: string | null): EducationalStatus | '' =>
  (EDUCATIONAL_STATUSES as readonly string[]).includes(value ?? '') ? (value as EducationalStatus) : '';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHECKS: readonly string[] = ['VERIFIED', 'NOT_VERIFIED'];

/*
 * The filters a link opens the list with (the Dashboard's figures, Batches): ?application_stage= (or SUBMITTED, the
 * Form submitted tile), ?district_id=, ?caste_id=, ?technology_id=, ?gender_id=, ?disability= (Yes, No), ?centre_id=, ?documents=, ?final=, ?created_from=,
 * ?created_to=, ?sort= (NAME_ASC, NAME_DESC, OLDEST, NEWEST), ?educational_status= (Third Year, Final Year, Completed). A value
 * the list does not offer is left out.
 */
export function filtersFromAddress(params: URLSearchParams): ListFilters {
  const id = (key: string) => (UUID.test(params.get(key) ?? '') ? params.get(key)! : '');
  const day = (key: string) => (DAY.test(params.get(key) ?? '') ? params.get(key)! : '');
  const check = (key: string) => (CHECKS.includes(params.get(key) ?? '') ? (params.get(key) as VerifiedFilter) : '');
  const stage = params.get('application_stage') ?? '';
  const sort = SORTS.find((s) => s.value === params.get('sort'))?.value;
  return {
    ...NO_FILTERS,
    stage: stage === 'SUBMITTED' || (APPLICATION_STAGES as readonly string[]).includes(stage) ? (stage as ApplicationStage | Stage) : '',
    district_id: id('district_id'),
    /* The Category filter is not shown in the panel, but a link with ?caste_id= (the Dashboard's Category figures) still filters by it. */
    caste_id: id('caste_id'),
    technology_id: id('technology_id'),
    gender_id: id('gender_id'),
    disability: DISABILITY.some((d) => d.value === params.get('disability')) ? (params.get('disability') as Disability) : '',
    centre_id: id('centre_id'),
    documents: check('documents'),
    final: check('final'),
    /* The date filters are not shown in the panel, but a link with ?created_from= / ?created_to= still filters by them. */
    created_from: day('created_from'),
    created_to: day('created_to'),
    sort: sort ?? NO_FILTERS.sort,
    /* No dropdown in the panel either: the Centre Auditor's Dashboard opens the list with it. */
    educational_status: educationalStatusOf(params.get('educational_status')),
  };
}

/* "End date must be on or after the start date" (the API refuses it too); '' = fine. */
export const dateRangeIssue = (f: Pick<ListFilters, 'created_from' | 'created_to'>) =>
  f.created_from && f.created_to && f.created_to < f.created_from ? 'End date must be on or after the start date' : '';

const VERIFIED: { value: VerifiedFilter; label: string }[] = [
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'NOT_VERIFIED', label: 'Not verified' },
];
/* "Disability Above 40%", as the form keeps it. */
export type Disability = 'Yes' | 'No';
const DISABILITY: { value: Disability; label: string }[] = [
  { value: 'Yes', label: 'Yes' },
  { value: 'No', label: 'No' },
];
const choices = (list: FilterChoice[] | undefined) => (list ?? []).map((c) => ({ value: c.id, label: c.name }));

/* How many students are at a stage of application, where the summary says. */
export function countOf(code: string, summary: Summary | null): number | undefined {
  const approvals = summary?.approvals as Record<string, number> | undefined;
  if (code === 'AUDITOR') return approvals?.AWAITING;
  return (summary?.counts as Record<string, number> | undefined)?.[code] ?? approvals?.[code];
}

export function Choice({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string;
  all: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select className="inp" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/*
 * The list's filters, in the order every student list of the program has them, chosen from GET /manage/filters. A name or a
 * mobile number is found with the list's search box, which also finds e-mails and registration IDs.
 */
export default function StudentFilters({
  value,
  options,
  failed,
  summary,
  onChange,
  onClear,
  showFinal = true,
}: {
  /* The "Final verification" filter: only for those who see final approval. */
  showFinal?: boolean;
  value: ListFilters;
  /* null = not loaded (yet); `failed` = they could not be. */
  options: ListFilterOptions | null;
  failed: boolean;
  summary: Summary | null;
  onChange: (patch: Partial<ListFilters>) => void;
  onClear: () => void;
}) {
  const stages: { code: string; label: string }[] = [...(options?.stages ?? [])];
  /* A tile's stage that is not among the choices (Submitted covers several): shown as chosen while it is on. */
  const tile = summary?.stages.find((s) => s.code === value.stage);
  if (tile && !stages.some((s) => s.code === tile.code)) stages.push(tile);

  return (
    <div className="filters" role="group" aria-label="Filters">
      <div className="filters-grid">
        <Choice
          label="District"
          all="All districts"
          value={value.district_id}
          options={choices(options?.districts)}
          onChange={(v) => onChange({ district_id: v })}
        />
        <Choice
          label="Technology"
          all="All technologies"
          value={value.technology_id}
          options={choices(options?.technologies)}
          onChange={(v) => onChange({ technology_id: v })}
        />
        <Choice
          label="Gender"
          all="All genders"
          value={value.gender_id}
          options={choices(options?.genders)}
          onChange={(v) => onChange({ gender_id: v })}
        />
        <Choice
          label="Disability Above 40%"
          all="All"
          value={value.disability}
          options={DISABILITY}
          onChange={(v) => onChange({ disability: v as ListFilters['disability'] })}
        />
        <Choice
          label="Centre"
          all="All centres"
          value={value.centre_id}
          options={choices(options?.centres)}
          onChange={(v) => onChange({ centre_id: v })}
        />
        <Choice
          label="Stage of application"
          all="All stages"
          value={value.stage}
          options={stages.map((s) => {
            const n = countOf(s.code, summary);
            return { value: s.code, label: n === undefined ? s.label : `${s.label} (${n})` };
          })}
          onChange={(v) => onChange({ stage: v as ListFilters['stage'] })}
        />
        <Choice
          label="Documents"
          all="All"
          value={value.documents}
          options={VERIFIED}
          onChange={(v) => onChange({ documents: v as ListFilters['documents'] })}
        />
        {showFinal ? (
          <Choice
            label="Final verification"
            all="All"
            value={value.final}
            options={VERIFIED}
            onChange={(v) => onChange({ final: v as ListFilters['final'] })}
          />
        ) : null}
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
        {/* No dropdown of its own: shown while a link has set it, and removed here or with Clear filters. */}
        {value.educational_status ? (
          <div className="filter-tag">
            <span>Educational Status: {value.educational_status}</span>
            <button
              type="button"
              className="filter-tag-x"
              aria-label="Remove the Educational Status filter"
              title="Remove this filter"
              onClick={() => onChange({ educational_status: '' })}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        ) : null}
        {dateRangeIssue(value) ? (
          <span className="err" role="alert">
            {dateRangeIssue(value)}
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
