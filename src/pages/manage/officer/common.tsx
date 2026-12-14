import { createContext, useContext, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Notice } from '../../../components/ui';
import { useCan, useIsSuper, useManage } from '../../../session';
import { ManageShell } from '../ManageLayout';
import { inSarthiFrame, SarthiFrame, type Crumb } from './SarthiFrame';
import { STAGE_LABEL, STAGE_TONE, type Tone } from './labels';
import { STAGES, type Stage } from './types';
import { APPLICATIONS_PATH, BATCHES_PATH, DASHBOARD_PATH, errorText, fmt, isStatus, OFFICERS_PATH, type NoticeValue } from './utils';

/*
 * The building blocks of the officers' screens (Sarthi's components/ui and ipp-approvals/components/common), drawn with the
 * panel's own classes (styles.css: .card, .badge, .notice, .tbl, and the .oa-… rules of the officers' screens).
 */

/* Who may open the officers' screens: the Super Admin, or anyone with a permission of module `officer`. */
export const useIsOfficer = () => useCan('officer.view', 'officer.division', 'officer.coep', 'officer.head_office');

/* The screens of Approvals: its dashboard, its two lists, and the Super Admin's officers. */
export function ApprovalsNav() {
  const isSuper = useIsSuper();
  return (
    <nav className="masters-nav" aria-label="Approvals">
      <NavLink to={DASHBOARD_PATH} end>
        Dashboard
      </NavLink>
      <NavLink to={APPLICATIONS_PATH}>Applications</NavLink>
      <NavLink to={BATCHES_PATH}>Batches</NavLink>
      {isSuper ? <NavLink to={OFFICERS_PATH}>Officers</NavLink> : null}
    </nav>
  );
}

type Tab = 'dashboard' | 'applications' | 'batches';

/* Sarthi's pills of IPP Approvals (ipp-approvals/components/common ApprovalNav): under the title of its three lists. */
function SarthiPills({ current }: { current: Tab }) {
  const item = (key: Tab, label: string, to: string) => (
    <Link to={to} className={'sa-chip' + (current === key ? ' on' : '')} aria-current={current === key ? 'page' : undefined}>
      {label}
    </Link>
  );
  return (
    <nav className="sa-pills" aria-label="IPP approvals">
      {item('dashboard', 'Dashboard', DASHBOARD_PATH)}
      {item('applications', 'Applications', APPLICATIONS_PATH)}
      {item('batches', 'Batches', BATCHES_PATH)}
    </nav>
  );
}

/* Which list of Approvals the page is, in Sarthi's frame: PageHead puts the pills under the title, as Sarthi does. */
const FrameTab = createContext<Tab | null>(null);

/*
 * A page of Approvals. An officer (Divisional Officer, COEP, Head Office) sees it in Sarthi's frame (SarthiFrame): its sidebar,
 * top bar and breadcrumbs, with the pills under the title of the three lists. Everyone else (the Super Admin) sees a panel
 * page with the links of Approvals.
 */
export function OfficerShell({
  children,
  className,
  crumbs = [],
  tab,
  docTitle,
}: {
  children: ReactNode;
  className?: string;
  crumbs?: Crumb[];
  tab?: Tab;
  /* The browser tab's title in the officers' frame ("<title> — IPP Approvals"). */
  docTitle?: string;
}) {
  const { user } = useManage();
  if (user && inSarthiFrame(user))
    return (
      <FrameTab.Provider value={tab ?? null}>
        <SarthiFrame user={user} crumbs={crumbs} className={className} docTitle={docTitle}>
          {children}
        </SarthiFrame>
      </FrameTab.Provider>
    );
  return (
    <ManageShell wide>
      <div className={className ? `oa ${className}` : 'oa'}>
        <ApprovalsNav />
        {children}
      </div>
    </ManageShell>
  );
}

/* The head of a page: its title (with a badge), a line under it, and its buttons on the right. */
export function PageHead({ title, badge, sub, actions }: { title: string; badge?: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  const tab = useContext(FrameTab);
  const head = (
    <div className="oa-head">
      <div className="oa-head-t">
        <h2>
          {title} {badge}
        </h2>
        {sub ? <p className="sub">{sub}</p> : null}
      </div>
      {actions ? <div className="oa-head-actions">{actions}</div> : null}
    </div>
  );
  if (!tab) return head;
  return (
    <>
      {head}
      <SarthiPills current={tab} />
    </>
  );
}

const NOTICE_TONE = { ok: 'ok', err: 'error', warn: 'warn', info: 'info' } as const;
/* A message box: Sarthi's Callout, as the panel's Notice; `title` in bold before the text. */
export function Callout({ tone, title, children }: { tone: keyof typeof NOTICE_TONE; title?: string; children?: ReactNode }) {
  return (
    <Notice tone={NOTICE_TONE[tone]}>
      {title ? <b>{title}</b> : null}
      {children}
    </Notice>
  );
}

export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`badge tone-${tone}`}>{children}</span>;

export const StageBadge = ({ stage, label }: { stage: Stage; label?: string }) => (
  <Badge tone={STAGE_TONE[stage] ?? 'grey'}>{label || STAGE_LABEL[stage] || stage}</Badge>
);

/* "With COEP 12" for every stage that has applications. */
export function StageCounts({ stages }: { stages: Record<Stage, number> }) {
  const present = STAGES.filter((s) => (stages?.[s] ?? 0) > 0);
  if (!present.length) return <span className="muted">—</span>;
  return (
    <span className="oa-tags">
      {present.map((s) => (
        <Badge key={s} tone={STAGE_TONE[s]}>
          {STAGE_LABEL[s]} {fmt(stages[s])}
        </Badge>
      ))}
    </span>
  );
}

/* A failed read: "not permitted" for 403, otherwise what went wrong with Retry. */
export function LoadProblem({ error, what, onRetry }: { error: unknown; what: string; onRetry: () => void }) {
  return isStatus(error, 403) ? (
    <Callout tone="warn" title="Not permitted. ">
      You do not have permission to see {what}.
    </Callout>
  ) : (
    <Callout tone="err" title={`Could not load ${what}. `}>
      {errorText(error)}{' '}
      <button type="button" className="btn ghost sm" onClick={onRetry}>
        Retry
      </button>
    </Callout>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <p className="muted" role="status" aria-busy="true">
      Loading {what}…
    </p>
  );
}

/* What the last decision did. Stays on screen and is read out. */
export function DecisionNotice({ value }: { value: NoticeValue | null }) {
  return <div aria-live="polite">{value ? <Callout tone={value.tone}>{value.text}</Callout> : null}</div>;
}

/* A value that wraps, at least `min` pixels wide. An empty value is a dash. */
export function Wrap({ min, children }: { min?: number; children?: ReactNode }) {
  if (children === null || children === undefined || children === '') return <span className="muted">—</span>;
  return <div style={{ minWidth: min }}>{children}</div>;
}

/* The rest of a row button's name, for screen readers ("Approve" + "Asha Patil"). */
export const ForWhom = ({ children }: { children: string }) => <span className="sr-only"> {children}</span>;

/* A card with a title (and a line beside it). `flush` = no padding (a table). */
export function Card({
  title,
  sub,
  flush,
  actions,
  children,
}: {
  title: string;
  sub?: string;
  flush?: boolean;
  /* Buttons at the top right of the card (e.g. its exports). */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card oa-card" aria-label={title}>
      <div className="oa-card-h">
        <h3>{title}</h3>
        {sub ? <span className="muted">{sub}</span> : null}
        {actions ? <div className="oa-card-actions">{actions}</div> : null}
      </div>
      <div className={flush ? 'oa-card-b flush' : 'oa-card-b'}>{children}</div>
    </section>
  );
}

/* Label / value rows. */
export function KvList({ rows }: { rows: { key?: string; label: string; value: ReactNode }[] }) {
  return (
    <dl className="oa-kv">
      {rows.map((r) => (
        <div key={r.key ?? r.label}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface TimelineItem {
  title: string;
  state: '' | 'done' | 'fail';
  sub: ReactNode;
}
export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="oa-timeline">
      {items.map((t, i) => (
        <li key={i} className={t.state}>
          <b>{t.title}</b>
          <div className="muted">{t.sub}</div>
        </li>
      ))}
    </ol>
  );
}
