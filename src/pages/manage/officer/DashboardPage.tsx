import { Link, useSearchParams } from 'react-router-dom';
import { useCan, useIsSuper } from '../../../session';
import CentreFilter from './CentreFilter';
import { Card, LoadProblem, Loading, OfficerShell, PageHead } from './common';
import { ReadOnlyNote } from './DecideAs';
import { useApprovalSummary, useBatches, useDashboardFigures } from './hooks';
import { chainOf, officerStages, STAGE_LABEL, STAGE_TONE, type OfficerLevel, type Tone } from './labels';
import { CentreBreakdown, CoepDashboard, DivisionDashboard, HeadOfficeDashboard } from './RoleDashboards';
import { STAGES, type ApplicationView, type ApprovalSummary, type Chain, type Stage } from './types';
import { APPLICATIONS_PATH, BATCHES_PATH, centreParam, fmt } from './utils';

/* The accent of a figure (.kpi.b, .kpi.g, …) in the tone of its stage badge. */
const KPI_TONE: Partial<Record<Tone, string>> = { red: 'r', amber: 'a', blue: 'b', violet: 'v', green: 'g' };

const LISTS: { view: ApplicationView; label: string; tone: string; sub: string }[] = [
  { view: 'TO_DECIDE', label: 'To decide', tone: 's', sub: 'Wait for your decision now' },
  { view: 'SENT_ON', label: 'Sent on', tone: 'b', sub: 'Gone on above your level, final approvals included' },
  { view: 'SENT_BACK', label: 'Sent back', tone: 'r', sub: 'Sent back below your level by a rejection' },
  { view: 'ALL', label: 'All', tone: '', sub: 'Every application you may see' },
];

const STAGE_SUB: Record<Stage, string> = {
  AUDITOR: 'Sent back to IPP to correct',
  DIVISION: 'Wait for the Divisional Officer',
  COEP: 'Wait for the COEP',
  HEAD_OFFICE: 'Wait for the Head Officer (HO)',
  SUPER_ADMIN: 'Wait for the Super Admin',
  APPROVED: 'Final approval given',
};

const listPath = (view: ApplicationView, stage?: Stage) => `${APPLICATIONS_PATH}?view=${view}${stage ? `&stage=${stage}` : ''}`;
const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

/* A small figure that opens its list: its name and count, what it holds in the tooltip (and read out), and a short note. */
function Figure({ to, label, value, hint, note, tone }: { to: string; label: string; value: number | undefined; hint: string; note?: string; tone: string }) {
  return (
    <Link to={to} title={hint} className={'kpi mini ' + tone}>
      <div className="kpi-t">{label}</div>
      <div className="kpi-v">{value === undefined ? '—' : fmt(value)}</div>
      {note ? <div className="kpi-d">{note}</div> : null}
      <span className="sr-only">{hint}</span>
    </Link>
  );
}

/*
 * The Super Admin's figures of where the applications are: a level that is off has none, unless forms still wait there.
 * An officer's are those of their dashboard's level (labels.ts officerStages: never With IPP Auditor).
 */
function shownStage(s: Stage, chain: Chain, counts: Record<Stage, number>): boolean {
  const waiting = (counts[s] ?? 0) > 0;
  if (s === 'DIVISION') return chain.division || waiting;
  if (s === 'COEP') return chain.coep || waiting;
  if (s === 'HEAD_OFFICE') return chain.headOffice || waiting;
  /* The old Super Admin stage is no longer reached (the last level that is on is final): shown only while forms are left there. */
  if (s === 'SUPER_ADMIN') return waiting;
  return true;
}

/* The work of the lists, side by side under the charts: how many each list holds, and where the applications are. */
function WorkLists({ summary, batches, level }: { summary: ApprovalSummary; batches: number | undefined; level: OfficerLevel | null }) {
  const decides = summary.stages.length > 0;
  const lists: Partial<Record<ApplicationView, number>> = summary.views ?? { TO_DECIDE: summary.toDecide, ALL: sum(summary.counts) };
  const chain = chainOf(summary);
  const stages = level ? officerStages([level], chain) : STAGES.filter((s) => shownStage(s, chain, summary.counts));
  /* The four lists and the batches; all and the batches for a user who decides nothing. */
  const shown = decides ? LISTS : LISTS.filter((l) => l.view === 'ALL');
  return (
    <div className="dash-lists">
      <Card title="Your lists" sub="Click a figure to open its list">
        <div className="dash-mini" style={{ gridTemplateColumns: `repeat(${shown.length + 1}, minmax(0, 1fr))` }}>
          {shown.map((l) => (
            <Figure
              key={l.view}
              to={listPath(l.view)}
              label={decides ? l.label : 'All applications'}
              value={lists[l.view]}
              tone={l.tone}
              hint={decides ? l.sub : 'Every application you may see'}
              note={l.view === 'TO_DECIDE' && summary.sentBack ? `${fmt(summary.sentBack)} sent back to you` : undefined}
            />
          ))}
          <Figure to={BATCHES_PATH} label="Batches" value={batches} tone="v" hint="Sent by IPP, with applications you see" />
        </div>
      </Card>
      <Card title="Where the applications are" sub="Of those you see · click to open">
        <div className="dash-mini" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
          {stages.map((s) => (
            <Figure key={s} to={listPath('ALL', s)} label={STAGE_LABEL[s]} value={summary.counts[s]} tone={KPI_TONE[STAGE_TONE[s]] ?? ''} hint={STAGE_SUB[s]} />
          ))}
        </div>
      </Card>
    </div>
  );
}

/*
 * Whose dashboard: the Head Office's (statewide), the COEP's (training, assessment, certification) or the Divisional
 * Officer's (their districts). A user sees the one of each level they hold (the Super Admin holds every level and can switch
 * between the three). A level that is off has no dashboard, unless the user holds no level that is on: then they see the
 * one of their own level (its figures are of their scope, e.g. their districts) with a note that it is off. The Head
 * Office's is the one of a user who holds no level at all (officer.view alone).
 */
const PERSONAS = {
  HO: { label: 'Head Office', title: 'Head Office Dashboard', sub: 'How the programme is doing statewide, live.' },
  COEP: { label: 'COEP', title: 'COEP Dashboard', sub: 'How COEP tracks training, assessment and certification.' },
  DO: { label: 'Divisional Officer', title: 'Divisional Officer Dashboard', sub: 'How your districts are doing, live.' },
} as const;
type Persona = keyof typeof PERSONAS;

function usePersonas(chain: Chain | undefined): { personas: Persona[]; persona: Persona; choose: (p: Persona) => void } {
  const ho = useCan('officer.head_office');
  const coep = useCan('officer.coep');
  const division = useCan('officer.division');
  const [params, setParams] = useSearchParams();
  const held: Persona[] = [...(ho ? (['HO'] as const) : []), ...(coep ? (['COEP'] as const) : []), ...(division ? (['DO'] as const) : [])];
  const on = held.filter((p) => (p === 'COEP' ? chain?.coep !== false : p === 'DO' ? chain?.division !== false : true));
  const personas: Persona[] = on.length ? on : held.length ? held : ['HO'];
  const asked = params.get('as') as Persona | null;
  const persona = asked && personas.includes(asked) ? asked : personas[0]!;
  /* The chosen centre stays. */
  const choose = (p: Persona) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (p === personas[0]) next.delete('as');
        else next.set('as', p);
        return next;
      },
      { replace: true },
    );
  return { personas, persona, choose };
}

/* The centre the figures are of (URL parameter `centre`, its code; '' = every centre). */
function useCentre(): [string, (code: string) => void] {
  const [params, setParams] = useSearchParams();
  const centre = centreParam((key) => params.get(key)?.trim() ?? '');
  const choose = (code: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (code) next.set('centre', code);
        else next.delete('centre');
        return next;
      },
      { replace: true },
    );
  return [centre, choose];
}

/*
 * The start screen of Approvals (/manage/officer): the dashboard of the user's level (GET /dashboard), then the lists with
 * their counts and where the applications are, each figure a link to its list. The officers land here.
 */
export default function OfficerDashboardPage() {
  const summary = useApprovalSummary();
  const chain = summary.data ? chainOf(summary.data) : undefined;
  const { personas, persona, choose } = usePersonas(chain);
  const isSuper = useIsSuper();
  const meta = PERSONAS[persona];
  const [centre, chooseCentre] = useCentre();
  const figures = useDashboardFigures(centre || undefined);
  const batches = useBatches({ page: 1, limit: 1 });
  const Body = persona === 'COEP' ? CoepDashboard : persona === 'DO' ? DivisionDashboard : HeadOfficeDashboard;
  return (
    <OfficerShell className="oa-dash" crumbs={[{ l: 'Dashboard' }]} tab="dashboard" docTitle={meta.title}>
      <PageHead title={meta.title} sub={meta.sub} />
      {summary.data ? <ReadOnlyNote summary={summary.data} /> : null}
      {personas.length > 1 ? (
        <div className="oa-tabs" role="group" aria-label="Dashboard of">
          {personas.map((p) => (
            <button key={p} type="button" className={p === persona ? 'oa-tab on' : 'oa-tab'} aria-pressed={p === persona} onClick={() => choose(p)}>
              {PERSONAS[p].label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="filters" role="search" aria-label="Dashboard of a centre">
        <div className="filters-grid">
          <CentreFilter id="ipp-dash-centre" value={centre} onChange={chooseCentre} />
        </div>
      </div>
      {figures.data ? (
        <>
          <Body figures={figures.data} centre={centre || undefined} chain={chain} />
          <div className="mb14">
            <CentreBreakdown figures={figures.data} />
          </div>
          <p className="dash-note">
            Click a figure or a bar to open its list. Assessments and their scores, certification and placement are not recorded in
            IPP yet, so they are not shown.
          </p>
        </>
      ) : figures.isError ? (
        <LoadProblem error={figures.error} what="the dashboard figures" onRetry={figures.refetch} />
      ) : (
        <Loading what="dashboard figures" />
      )}
      {summary.data ? (
        <WorkLists summary={summary.data} batches={batches.data?.meta.total} level={isSuper ? null : persona} />
      ) : summary.isError ? (
        <LoadProblem error={summary.error} what="the IPP applications" onRetry={summary.refetch} />
      ) : (
        <Loading what="IPP applications" />
      )}
    </OfficerShell>
  );
}
