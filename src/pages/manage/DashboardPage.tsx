import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, datedName, downloadFile } from '../../api';
import { Notice } from '../../components/ui';
import { useIsCentreAuditor } from '../../session';
import type { ListFilterOptions, Summary } from '../../types';
import { useExports } from './ExportButtons';
import { ManageShell } from './ManageLayout';
import { countOf, EDUCATIONAL_STATUSES, educationalStatusOf } from './StudentFilters';

/* GET /manage/dashboard: the students of the list by the values of its filters; id null = not filled in yet. */
interface Group {
  id: string | null;
  name: string | null;
  count: number;
}
interface Checks {
  VERIFIED: number;
  NOT_VERIFIED: number;
}
export interface DashboardFigures {
  districts: Group[];
  categories: Group[];
  technologies: Group[];
  centres: Group[];
  documents: Checks;
  /* null = the user does not see final approval ("Final approved candidates: View"). */
  final: Checks | null;
}

const fmt = (n: number) => n.toLocaleString('en-IN');
/*
 * Student tracking opened with one filter set (its filtersFromAddress), or with none, and with the educational status chosen
 * on the dashboard ('' = all): /manage?application_stage=BATCH&educational_status=Final%20Year.
 */
const listPath = (status: string, key?: string, value?: string) => {
  const parts = [
    ...(key && value ? [`${key}=${encodeURIComponent(value)}`] : []),
    ...(status ? [`educational_status=${encodeURIComponent(status)}`] : []),
  ];
  return parts.length ? `/manage?${parts.join('&')}` : '/manage';
};
type ListPath = (key?: string, value?: string) => string;
/* The query of GET /manage/dashboard, /manage/summary and the exports for a status; nothing to send for all. */
const narrowedTo = (status: string) => (status ? { educational_status: status } : undefined);

interface Row {
  label: string;
  count: number;
  /* Where the figure opens Student tracking; none = not a filter value (not filled in yet). */
  to?: string;
}

/* A card of one filter: each value with its share of all students and its count, a link to those students. */
function Breakdown({ title, rows, total, wide }: { title: string; rows: Row[]; total: number; wide?: boolean }) {
  return (
    <section className={'card dash-group' + (wide ? ' wide' : '')} aria-label={title}>
      <h3>{title}</h3>
      {rows.length ? (
        <ul className="dash-rows">
          {rows.map((r) => {
            const body = (
              <>
                <span className="dash-row-l">{r.label}</span>
                <span className="dash-row-bar" aria-hidden="true">
                  <i style={{ width: total > 0 && r.count > 0 ? `${Math.max(2, (r.count / total) * 100)}%` : '0%' }} />
                </span>
                <b>{fmt(r.count)}</b>
              </>
            );
            return (
              <li key={r.label}>
                {r.to ? (
                  <Link className="dash-row" to={r.to} title={`${r.label}: ${fmt(r.count)}, open in Student tracking`}>
                    {body}
                  </Link>
                ) : (
                  <span className="dash-row none" title={`${r.label}: ${fmt(r.count)}`}>
                    {body}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted dash-empty">No students yet.</p>
      )}
    </section>
  );
}

const groupRows = (groups: Group[], key: string, to: ListPath): Row[] =>
  groups.map((g) => (g.id ? { label: g.name ?? '—', count: g.count, to: to(key, g.id) } : { label: 'Not filled in yet', count: g.count }));
const checkRows = (checks: Checks, key: string, yes: string, no: string, to: ListPath): Row[] => [
  { label: yes, count: checks.VERIFIED, to: to(key, 'VERIFIED') },
  { label: no, count: checks.NOT_VERIFIED, to: to(key, 'NOT_VERIFIED') },
];

/*
 * The Auditor's dashboard (/manage/dashboard), the panel's start page: the students by stage (the tiles of Student
 * tracking), then by District, Category, Technology, Centre, Stage of application, Documents and Final verification.
 * Every figure opens Student tracking with that filter. The Centre Auditor also has two cards on top (the forms with the
 * Auditor, the approved ones waiting for a batch) and chooses an educational status: every figure is then of the students
 * of that status (the API narrows them), and every link opens Student tracking with it. The choice is kept in the address
 * (?educational_status=Final%20Year). Everyone on the page exports the figures to Excel or PDF.
 */
export default function DashboardPage() {
  const auditor = useIsCentreAuditor();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  /* Only the Centre Auditor chooses one; an unknown value is all. */
  const status = auditor ? educationalStatusOf(params.get('educational_status')) : '';
  const [figures, setFigures] = useState<DashboardFigures | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [options, setOptions] = useState<ListFilterOptions | null>(null);
  const [error, setError] = useState('');

  /* Only the newest request's answer is shown (a quicker change of the status can overtake an older request). */
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    const narrowed = narrowedTo(status);
    setError('');
    try {
      const [f, s, o] = await Promise.all([
        api<DashboardFigures>('/manage/dashboard', { realm: 'manage', query: narrowed }),
        api<Summary>('/manage/summary', { realm: 'manage', query: narrowed }),
        api<ListFilterOptions>('/manage/filters', { realm: 'manage' }),
      ]);
      if (id !== latest.current) return;
      setFigures(f.data);
      setSummary(s.data);
      setOptions(o.data);
    } catch (err) {
      if (id === latest.current) setError(err instanceof ApiError ? err.message : 'Could not load the dashboard.');
    }
  }, [status]);
  useEffect(() => {
    void load();
  }, [load]);

  /* The choice goes into the address (refresh and back keep it), as %20 for its spaces. */
  const chooseStatus = (value: string) => {
    const rest = new URLSearchParams(params);
    rest.delete('educational_status');
    const search = [rest.toString(), value ? `educational_status=${encodeURIComponent(value)}` : ''].filter(Boolean).join('&');
    navigate({ search: search ? `?${search}` : '' }, { replace: true });
  };

  /* The figures as shown (of the chosen status): the server builds the file. */
  const exports = useExports({
    what: 'the dashboard',
    excel: () => downloadFile('/manage/dashboard/export.xlsx', 'manage', datedName('IPP_Dashboard', 'xlsx'), narrowedTo(status)),
    pdfList: () => downloadFile('/manage/dashboard/export.pdf', 'manage', datedName('IPP_Dashboard', 'pdf'), { ...narrowedTo(status), layout: 'list' }),
  });

  const to: ListPath = (key, value) => listPath(status, key, value);
  const stageRows: Row[] = (options?.stages ?? []).map((s) => ({
    label: s.label,
    count: countOf(s.code, summary) ?? 0,
    to: to('application_stage', s.code),
  }));

  return (
    <ManageShell wide>
      <div className="dash-page">
        <div className="row dash-head">
          <h2 className="dash-title">Dashboard</h2>
          <span className="spacer" />
          {auditor ? (
            <span className="dash-status">
              <label htmlFor="dash-educational-status">Select Educational Status</label>
              <select id="dash-educational-status" className="inp" value={status} onChange={(e) => chooseStatus(e.target.value)}>
                <option value="">All</option>
                {EDUCATIONAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </span>
          ) : null}
          {exports.buttons}
        </div>
        <p className="sub dash-sub">
          The students by stage and by what their forms say. Click a figure to open those students in Student tracking.
        </p>
        {exports.problem}
        {error ? (
          <Notice tone="error">
            {error}{' '}
            <button type="button" className="btn ghost sm" onClick={() => void load()}>
              Retry
            </button>
          </Notice>
        ) : !figures || !summary ? (
          <p className="muted" role="status">
            Loading the dashboard…
          </p>
        ) : (
          <>
            {auditor ? (
              <nav className="dash-auditor" aria-label="Your work">
                <Link className="stat dash-link" to={to('application_stage', 'AUDITOR')}>
                  <b>{fmt(countOf('AUDITOR', summary) ?? 0)}</b>
                  <span>Submitted: with the Auditor</span>
                </Link>
                <Link className="stat dash-link" to={to('application_stage', 'BATCH')}>
                  <b>{fmt(summary.approvals?.BATCH ?? 0)}</b>
                  <span>Approved: waiting for a batch</span>
                </Link>
              </nav>
            ) : null}
            <nav className="stats dash-stages" aria-label="Students by stage">
              <Link className="stat dash-link" to={to()}>
                <b>{fmt(summary.total)}</b>
                <span>All students</span>
              </Link>
              {summary.stages.map((s) => (
                <Link key={s.code} className="stat dash-link" to={to('application_stage', s.code)}>
                  <b>{fmt(s.count)}</b>
                  <span>{s.label}</span>
                </Link>
              ))}
              {figures.final ? (
                <Link className="stat dash-link" to={to('application_stage', 'APPROVED')}>
                  <b>{fmt(summary.approvals?.APPROVED ?? 0)}</b>
                  <span>Final Approved Students</span>
                </Link>
              ) : null}
            </nav>
            <div className="dash-groups">
              <Breakdown title="District" rows={groupRows(figures.districts, 'district_id', to)} total={summary.total} />
              <Breakdown title="Category" rows={groupRows(figures.categories, 'caste_id', to)} total={summary.total} />
              <Breakdown title="Technology" rows={groupRows(figures.technologies, 'technology_id', to)} total={summary.total} />
              <Breakdown title="Centre" rows={groupRows(figures.centres, 'centre_id', to)} total={summary.total} />
              <Breakdown title="Stage of application" rows={stageRows} total={summary.total} wide />
              <Breakdown
                title="Documents"
                rows={checkRows(figures.documents, 'documents', 'Approved (verified)', 'Not approved', to)}
                total={summary.total}
              />
              {figures.final ? (
                <Breakdown
                  title="Final verification"
                  rows={checkRows(figures.final, 'final', 'Verified', 'Not verified', to)}
                  total={summary.total}
                />
              ) : null}
            </div>
          </>
        )}
      </div>
    </ManageShell>
  );
}
