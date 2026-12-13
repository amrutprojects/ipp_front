import { useCan } from '../../../session';
import { Callout } from './common';
import { chainOf, DECIDER, plural } from './labels';
import type { ApprovalSummary } from './types';

/* "You decide as Divisional Officer for: Pune, Satara" and how much waits. */
export function DecideAs({ summary }: { summary: ApprovalSummary }) {
  if (!summary.stages.length) return <>You see these applications; you do not decide on them.</>;
  const parts = summary.stages.map((stage) => {
    const who = DECIDER[stage] ?? stage;
    if (stage !== 'DIVISION' || !summary.districts) return `${who} for all districts`;
    return summary.districts.length ? `${who} for: ${summary.districts.map((d) => d.name).join(', ')}` : who;
  });
  return (
    <>
      You decide as {parts.join(' and as ')}. {plural(summary.toDecide, 'application')} to decide
      {summary.sentBack ? `, ${summary.sentBack.toLocaleString('en-IN')} of them sent back to you after a rejection` : ''}.
    </>
  );
}

/*
 * Why the user only reads, or has nothing to decide yet. The Head Officer decides only while Head Office approval is on;
 * while it is off, the COEP gives the final approval. A Divisional Officer or COEP whose level the Super Admin switched off
 * (Approval chain) is told so: they still see their applications, and decide none.
 */
export function ReadOnlyNote({ summary }: { summary: ApprovalSummary }) {
  const division = useCan('officer.division');
  const coep = useCan('officer.coep');
  const finalLevel = useCan('officer.head_office');
  if (summary.districts && !summary.districts.length && division) {
    return (
      <Callout tone="warn" title="No district is assigned to you yet. ">
        You see and decide the applications of your districts. Ask the Super Admin to assign them under Divisional Officer Mapping.
      </Callout>
    );
  }
  if (summary.stages.length) return null;
  const chain = chainOf(summary);
  const divisionOff = division && !chain.division;
  const coepOff = coep && !chain.coep;
  if (divisionOff || coepOff) {
    const first = chain.division ? 'the Divisional Officer' : chain.coep ? 'COEP' : chain.headOffice ? 'the Head Office' : 'the Super Admin';
    const levels = [divisionOff ? 'Divisional Officer' : '', coepOff ? 'COEP' : ''].filter(Boolean).join(' and ');
    return (
      <Callout tone="warn" title={`${levels} approval is switched off. `}>
        The Super Admin switched it off in the approval chain, so you decide no applications now
        {divisionOff ? `: new batches go straight to ${first}. You still see the applications of your districts.` : '. You still see the applications.'}
      </Callout>
    );
  }
  return (
    <Callout tone="info" title="Read only. ">
      {!finalLevel
        ? 'Your role sees the applications but does not decide on them.'
        : summary.headOfficeEnabled
          ? 'Head Office approval is on: the Head Officer gives the final approval.'
          : 'Head Office approval is off: the last officer level that is on gives the final approval.'}
    </Callout>
  );
}
