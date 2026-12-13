/*
 * The wording of the officers' screens, as in Sarthi (sarthi_admin src/modules/ipp-approvals/labels.ts).
 */
import { PAST_LEVELS, STAGES, type ApprovalEvent, type BatchStatus, type Chain, type PastLevel, type Stage } from './types';
export type { Chain };

/* The colour of a badge (styles.css .badge.tone-…). */
export type Tone = 'red' | 'amber' | 'blue' | 'violet' | 'green' | 'grey';

/* "BLENDED" → "Blended", "NOT_STARTED" → "Not started" */
export const titleCase = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, ' ') : s);

/* Where an application is (the API's stageLabel), for the places that name a stage without an application: filters, counts. */
export const STAGE_LABEL: Record<Stage, string> = {
  AUDITOR: 'With IPP Auditor',
  DIVISION: 'With Divisional Officer',
  COEP: 'With COEP',
  HEAD_OFFICE: 'With Head Office',
  SUPER_ADMIN: 'With Super Admin',
  APPROVED: 'Final approved',
};
export const STAGE_TONE: Record<Stage, Tone> = {
  AUDITOR: 'red',
  DIVISION: 'amber',
  COEP: 'blue',
  HEAD_OFFICE: 'violet',
  SUPER_ADMIN: 'violet',
  APPROVED: 'green',
};
/* The forms past a level now, named as the dashboard's approval pipeline names them. */
export const PAST_LABEL: Record<PastLevel, string> = {
  AUDITOR: 'Auditor approved',
  DIVISION: 'Division approved',
  COEP: 'COEP approved',
};
/* A batch as IPP sends it: the Auditor of IPP starts it and ends it. */
export const BATCH_STATUS_LABEL: Record<BatchStatus, string> = { NOT_STARTED: 'Not started', ONGOING: 'Ongoing', ENDED: 'Ended' };
export const BATCH_STATUS_TONE: Record<BatchStatus, Tone> = { NOT_STARTED: 'grey', ONGOING: 'green', ENDED: 'blue' };
/* Short names for the history ("Divisional Officer → COEP"). */
export const STAGE_NAME: Record<Stage, string> = {
  AUDITOR: 'IPP Auditor',
  DIVISION: 'Divisional Officer',
  COEP: 'COEP',
  HEAD_OFFICE: 'Head Office',
  SUPER_ADMIN: 'Super Admin',
  APPROVED: 'Final approved',
};
/* Who decides at a stage ("You decide as …"). */
export const DECIDER: Partial<Record<Stage, string>> = {
  DIVISION: 'Divisional Officer',
  COEP: 'COEP',
  HEAD_OFFICE: 'Head Officer',
  SUPER_ADMIN: 'Super Admin',
};

/*
 * The officer levels that are on (GET /summary's chain, GET /chain): a level that is off is skipped, its forms going to the
 * next level that is on. The Auditor is never skipped, and the last level that is on gives the final approval.
 * The chain of a summary; an API that does not send it has every level on, Head Office as its switch says. */
export const chainOf = (summary: { chain?: Chain; headOfficeEnabled: boolean }): Chain =>
  summary.chain ?? { division: true, coep: true, headOffice: summary.headOfficeEnabled };
/* The officers' levels that are on, in order (the API keeps at least one on; the Super Admin otherwise, as it does). */
const levelsOn = (chain: Chain): Stage[] => {
  const on: Stage[] = [
    ...(chain.division ? (['DIVISION'] as const) : []),
    ...(chain.coep ? (['COEP'] as const) : []),
    ...(chain.headOffice ? (['HEAD_OFFICE'] as const) : []),
  ];
  return on.length ? on : ['SUPER_ADMIN'];
};
/*
 * "Approved by COEP" on a batch: COEP has approved its students (each one's latest decision, not rejected since).
 * Some of them only: "Approved by COEP: 12 of 30"; none (or an older API): null.
 */
export function coepApprovedLabel(approved: number | undefined, students: number): { text: string; all: boolean } | null {
  if (!approved || approved <= 0 || students <= 0) return null;
  return approved >= students
    ? { text: 'Approved by COEP', all: true }
    : { text: `Approved by COEP: ${approved.toLocaleString('en-IN')} of ${students.toLocaleString('en-IN')}`, all: false };
}
/* Whether an officer level is on in the approval chain (the Auditor and final approval always are). */
export const stageOn = (stage: Stage, chain: Chain): boolean =>
  stage === 'DIVISION' ? chain.division : stage === 'COEP' ? chain.coep : stage === 'HEAD_OFFICE' ? chain.headOffice : true;
/*
 * The Stage filter's choices: never the old Super Admin stage (no form reaches it now), nor a level the Super Admin
 * switched off in the approval chain (its "With …" and its "… approved"). The one chosen (e.g. by a link) stays listed.
 */
export const stageChoices = (chain: Chain, chosen?: Stage): Stage[] =>
  STAGES.filter((s) => s === chosen || (s !== 'SUPER_ADMIN' && stageOn(s, chain)));
export const pastChoices = (chain: Chain, chosen?: PastLevel): PastLevel[] =>
  PAST_LEVELS.filter((l) => l === chosen || stageOn(l, chain));
/* The final level: the last level that is on (COEP while the Head Office is off, ...). */
export const finalStage = (chain: Chain): Stage => levelsOn(chain)[levelsOn(chain).length - 1];
/* The levels in order, as they are now: AUDITOR, then the officers' levels that are on. */
export const chainStages = (chain: Chain): Stage[] => ['AUDITOR', ...levelsOn(chain)];

/*
 * Where a decision at a stage sends the application, for the lists (the detail says it itself: approveTo / rejectTo).
 * The API decides; this only words the confirmation.
 */
const RANK: Partial<Record<Stage, number>> = { DIVISION: 1, COEP: 2, HEAD_OFFICE: 3, SUPER_ADMIN: 3 };
export function stageAfterApproval(stage: Stage, chain: Chain): Stage | null {
  const rank = RANK[stage];
  if (rank === undefined) return null;
  return levelsOn(chain).find((s) => (RANK[s] ?? 0) > rank) ?? 'APPROVED';
}
/*
 * The approval confirmation names the next approval authority, from the stage an approval sends the application to
 * (stageAfterApproval: the next level that is on). After the last level that is on it is the final approval.
 */
const NEXT_AUTHORITY: Partial<Record<Stage, string>> = {
  COEP: 'the COEP for further review and approval',
  HEAD_OFFICE: 'the Head Officer (HO) for final review and approval',
  SUPER_ADMIN: 'the Super Admin for final review and approval',
};
const STAGE_ORDER: readonly Stage[] = ['AUDITOR', 'DIVISION', 'COEP', 'HEAD_OFFICE', 'SUPER_ADMIN', 'APPROVED'];

/* "Once approved, the application will be forwarded to the COEP for further review and approval." */
export function afterApprovalText(to: Stage | null, several = false): string {
  if (to === 'APPROVED') return `Once approved, this will be ${several ? 'their' : 'its'} final approval.`;
  const next = to ? NEXT_AUTHORITY[to] : undefined;
  if (next) return `Once approved, ${several ? 'the applications' : 'the application'} will be forwarded to ${next}.`;
  return `Once approved, ${several ? 'each application' : 'the application'} goes on to its next level.`;
}

/* The confirmation of one approval; `to` = where the approval sends it (the API's approveTo, or stageAfterApproval). */
export const approveOneQuestion = (to: Stage | null): string =>
  `Are you sure you want to approve this application? ${afterApprovalText(to)}`;

/*
 * The confirmation of several approvals, from the stages the applications are at now (`from`). All at one stage: that
 * stage's sentence. At several: each goes to its own next authority, named stage by stage. `subject` names them
 * ("these 3 selected applications", "all 7 applications of batch B-1 that wait for you").
 */
export function approveManyQuestion(subject: string, from: readonly Stage[], chain: Chain, count: number): string {
  const ask = `Are you sure you want to approve ${subject}?`;
  const stages = STAGE_ORDER.filter((s) => from.includes(s) && stageAfterApproval(s, chain));
  if (stages.length <= 1) {
    const to = stages.length ? stageAfterApproval(stages[0], chain) : null;
    return `${ask} ${afterApprovalText(to, count !== 1)}`;
  }
  const parts = stages.map((s) => {
    const to = stageAfterApproval(s, chain);
    const those = `those with the ${STAGE_NAME[s]}`;
    return to === 'APPROVED' ? `${those} will have their final approval` : `${those} to ${to ? NEXT_AUTHORITY[to] : 'the next level'}`;
  });
  const list = `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${ask} Once approved, each application will be forwarded to its own next approval authority: ${list}.`;
}

/* The stages of mine that a batch has applications at (BatchRow.stages); all of mine when it says none. */
export function batchDecisionStages(mine: readonly Stage[], counts: Partial<Record<Stage, number>>): Stage[] {
  const waiting = mine.filter((s) => (counts[s] ?? 0) > 0);
  return waiting.length ? waiting : [...mine];
}

/* Back to the level below that is on (the Auditor at the bottom). */
export function stageAfterRejection(stage: Stage, chain: Chain): Stage | null {
  const rank = RANK[stage];
  if (rank === undefined) return null;
  return [...levelsOn(chain)].reverse().find((s) => (RANK[s] ?? 0) < rank) ?? 'AUDITOR';
}

/* "Auditor → Divisional Officer → COEP → Head Office" */
export const chainText = (chain: Chain): string =>
  chainStages(chain)
    .map((s) => (s === 'AUDITOR' ? 'Auditor' : STAGE_NAME[s]))
    .join(' → ');

const EVENT_LABEL: Record<string, string> = {
  RECEIVED: 'Received from IPP',
  RESUBMITTED: 'Received again after the correction',
  CORRECTED: 'Corrected by the IPP Auditor',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  MOVED: 'Moved: an approval level was switched off',
};
/* IPP records its own moves as APPROVE, REJECT and MOVE: the same steps. */
const SAME_AS: Record<string, string> = { APPROVE: 'APPROVED', REJECT: 'REJECTED', MOVE: 'MOVED' };
/* The event in Sarthi's words (APPROVED, REJECTED, MOVED …). */
export const eventKind = (event: string): string => SAME_AS[event] ?? event;
export const eventLabel = (event: string): string => EVENT_LABEL[eventKind(event)] ?? titleCase(event);
export const isRejection = (e: { event: string }): boolean => eventKind(e.event) === 'REJECTED';

/* "COEP → Divisional Officer"; a step without a move (received, corrected) names only where it is. */
export function stageMove(e: ApprovalEvent): string {
  const to = STAGE_NAME[e.to] ?? e.to;
  return e.from && e.from !== e.to ? `${STAGE_NAME[e.from] ?? e.from} → ${to}` : to;
}

/* "Asha Patil (COEP)" */
/*
 * Who made a move: "Keshav Mahale (COEP)", or the role alone for a user who sees no names ("COEP"; hooks/useShowNames). A
 * move without a role (none such is recorded now) is "an officer" then.
 */
export const whoLabel = (e: { by: string; role: string | null }, names = true): string =>
  !names ? (e.role ?? 'an officer') : e.role && e.role !== e.by ? `${e.by} (${e.role})` : e.by;
/* The IPP Auditor, by name for a user who sees names. */
export const auditorLabel = (name: string | null, names: boolean): string => (names && name ? name : 'IPP Auditor');

export const plural = (n: number, one: string, many = one + 's'): string => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
