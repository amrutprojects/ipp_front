import { useState } from 'react';
import { Modal } from '../../../components/ui';
import { useIsSuper } from '../../../session';
import { officerApi } from './api';
import { Callout, Card, LoadProblem } from './common';
import { useChain, useWrite } from './hooks';
import { chainText, plural } from './labels';
import type { Chain, ChainChange } from './types';
import { errorText, fmtDateTime, isStatus } from './utils';

type Level = keyof Chain;

/* Who is named where a level's forms go: "the COEP", "Head Office", "the Super Admin". */
const WHO = { division: 'the Divisional Officer', coep: 'the COEP', headOffice: 'Head Office', superAdmin: 'the Super Admin' } as const;
/* The level after `level` that is on (the final one is never off). */
function nextOf(level: Level, chain: Chain): string {
  if (level === 'division' && chain.coep) return WHO.coep;
  if (level === 'headOffice') return WHO.superAdmin;
  return chain.headOffice ? WHO.headOffice : WHO.superAdmin;
}

const LEVELS: { level: Level; name: string; on: string; off: string }[] = [
  {
    level: 'division',
    name: 'Divisional Officer approves',
    on: 'On: the Divisional Officer of the batch’s district decides first, after the IPP Auditor.',
    off: 'Off: the Divisional Officer is skipped; the forms the Auditor approves go straight to the next level.',
  },
  {
    level: 'coep',
    name: 'COEP approves',
    on: 'On: the COEP decides after the Divisional Officer.',
    off: 'Off: the COEP is skipped; the forms go straight to the final approval.',
  },
  {
    level: 'headOffice',
    name: 'Head Office gives the final approval',
    on: 'On: the Head Officer gives the final approval. The Super Admin sees every application and does not decide.',
    off: 'Off: the Super Admin gives the final approval. The Head Officer sees the applications and does not decide.',
  },
];

/* The question before a switch, in Sarthi's words: what moves where. */
function question(level: Level, next: boolean, chain: Chain): { title: string; message: string; confirm: string } {
  const name = level === 'division' ? 'Divisional Officer' : level === 'coep' ? 'COEP' : 'Head Office';
  const title = `Switch ${name} approval ${next ? 'on' : 'off'}`;
  const confirm = next ? 'Switch on' : 'Switch off';
  if (level === 'headOffice')
    return {
      title,
      confirm,
      message: next
        ? 'On: the Head Officer gives the final approval. The applications that wait for the Super Admin move to Head Office now.'
        : 'Off: the Super Admin gives the final approval. The applications that wait for Head Office move to the Super Admin now.',
    };
  if (!next) return { title, confirm, message: `Off: ${WHO[level]} is skipped. Forms waiting with ${WHO[level]} will move to ${nextOf(level, chain)}.` };
  return { title, confirm, message: `On: ${WHO[level]} decides again. The forms approved by the level below from now on go to ${WHO[level]}.` };
}

/*
 * The Super Admin's card (Sarthi's Head Office approval card, with the officer levels): which levels decide the forms. A
 * level that is off is skipped and the forms that wait there move to the next level that is on. The Auditor and the final
 * level are never skipped. Hidden from anyone else, and when the API does not offer it (403, 404).
 */
export function ApprovalChainCard() {
  const isSuper = useIsSuper();
  const q = useChain();
  const set = useWrite((change: Partial<Chain>) => officerApi.setChain(change));
  const [asking, setAsking] = useState<{ level: Level; next: boolean } | null>(null);
  const [done, setDone] = useState<{ level: Level; result: ChainChange } | null>(null);
  if (!isSuper || isStatus(q.error, 403, 404) || q.isPending) return null;
  if (!q.data) {
    return (
      <Card title="Approval chain" sub="IPP applications">
        <LoadProblem error={q.error} what="the approval chain" onRetry={q.refetch} />
      </Card>
    );
  }
  const chain: Chain = { division: q.data.division, coep: q.data.coep, headOffice: q.data.headOffice };
  const ask = asking ? question(asking.level, asking.next, chain) : null;

  return (
    <Card title="Approval chain" sub="IPP applications">
      <p>
        Now: <b>{chainText(chain)}</b>
      </p>
      <div className="oa-chain">
        {LEVELS.map((l) => {
          const on = chain[l.level];
          return (
            <div key={l.level} className="oa-chain-row">
              <div>
                <b>{l.name}</b>
                <div className="muted fs12">
                  <div>{l.on}</div>
                  <div>{l.off}</div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={l.level === 'headOffice' ? 'Head Office approval' : l.level === 'coep' ? 'COEP approval' : 'Divisional Officer approval'}
                className={on ? 'switch on' : 'switch'}
                disabled={set.isPending}
                onClick={() => setAsking({ level: l.level, next: !on })}
              >
                <span className="switch-track" aria-hidden="true" />
                {on ? 'On' : 'Off'}
              </button>
            </div>
          );
        })}
      </div>
      <div aria-live="polite">
        {done ? (
          <Callout tone="ok">
            {done.level === 'headOffice'
              ? `Head Office approval is ${done.result.headOffice ? 'on' : 'off'}. `
              : `Approval chain saved: ${chainText(done.result)}. `}
            {done.result.moved
              ? `${plural(done.result.moved, 'waiting application')} moved${done.level === 'headOffice' ? ` to ${done.result.headOffice ? 'Head Office' : 'the Super Admin'}` : ''}.`
              : done.level === 'headOffice'
                ? 'No application was waiting for the final approval.'
                : 'No application was waiting at that level.'}
          </Callout>
        ) : null}
      </div>
      {set.isError ? (
        <Callout tone="err" title="Not saved. ">
          {errorText(set.error)}
        </Callout>
      ) : null}
      {q.data.updatedAt ? (
        <div className="muted fs12">
          Last changed {fmtDateTime(q.data.updatedAt)}
          {q.data.updatedBy ? ` by ${q.data.updatedBy}` : ''}.
        </div>
      ) : null}
      {asking && ask ? (
        <Modal alert title={ask.title} onClose={() => !set.isPending && setAsking(null)}>
          <p>{ask.message}</p>
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => setAsking(null)} disabled={set.isPending} data-autofocus>
              Cancel
            </button>
            <button
              type="button"
              className="btn"
              disabled={set.isPending}
              onClick={() =>
                set.mutate(
                  { [asking.level]: asking.next },
                  {
                    onSuccess: (result) => {
                      setDone({ level: asking.level, result });
                      setAsking(null);
                    },
                    onError: () => setAsking(null),
                  },
                )
              }
            >
              {set.isPending ? 'Saving…' : ask.confirm}
            </button>
          </div>
        </Modal>
      ) : null}
    </Card>
  );
}
