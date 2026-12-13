import { useState } from 'react';
import { Modal } from '../../../components/ui';
import { useIsSuper } from '../../../session';
import { officerApi } from './api';
import { Callout, Card, LoadProblem } from './common';
import { useChain, useWrite } from './hooks';
import { chainText, plural } from './labels';
import type { Chain, ChainChange } from './types';
import { errorText, isStatus } from './utils';

type Level = keyof Chain;

/* Who is named where a level's forms go: "the COEP", "Head Office". */
const WHO = { division: 'the Divisional Officer', coep: 'the COEP', headOffice: 'Head Office' } as const;
const ORDER: Level[] = ['division', 'coep', 'headOffice'];
/* The level after `level` that is on, or null: `level` is the last one on, its approval the final one. */
const nextOf = (level: Level, chain: Chain): Level | null => ORDER.slice(ORDER.indexOf(level) + 1).find((l) => chain[l]) ?? null;
/* The level before `level` that is on, or null. */
const previousOf = (level: Level, chain: Chain): Level | null =>
  [...ORDER.slice(0, ORDER.indexOf(level))].reverse().find((l) => chain[l]) ?? null;
/* Whether `level` is the only one on (it cannot be switched off). */
const onlyOn = (level: Level, chain: Chain): boolean => chain[level] && ORDER.every((l) => l === level || !chain[l]);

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
    off: 'Off: the COEP is skipped. While Head Office is off too, the Divisional Officer gives the final approval.',
  },
  {
    level: 'headOffice',
    name: 'Head Office approves',
    on: 'On: the Head Officer gives the final approval.',
    off: 'Off: the Head Office is skipped; the COEP gives the final approval, and the batch goes back to its Auditor to be started.',
  },
];

/* The question before a switch: what moves where. */
function question(level: Level, next: boolean, chain: Chain): { title: string; message: string; confirm: string } {
  const name = level === 'division' ? 'Divisional Officer' : level === 'coep' ? 'COEP' : 'Head Office';
  const title = `Switch ${name} approval ${next ? 'on' : 'off'}`;
  const confirm = next ? 'Switch on' : 'Switch off';
  if (next) return { title, confirm, message: `On: ${WHO[level]} decides again. The forms approved by the level below from now on go to ${WHO[level]}.` };
  const after = nextOf(level, chain);
  if (after) return { title, confirm, message: `Off: ${WHO[level]} is skipped. Forms waiting with ${WHO[level]} will move to ${WHO[after]}.` };
  const before = previousOf(level, chain);
  return {
    title,
    confirm,
    message: `Off: ${before ? WHO[before] : 'the level before'} gives the final approval. Forms waiting with ${WHO[level]} are final approved now, and their batches go back to their Auditor to be started.`,
  };
}

/*
 * The Super Admin's card: which officers' levels decide the forms. A level that is off is skipped and the forms that wait
 * there move to the next level that is on; the last level that is on gives the final approval. At least one stays on: its
 * switch cannot be turned off. Hidden from anyone else, and when the API does not offer it (403, 404).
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
          const last = onlyOn(l.level, chain);
          return (
            <div key={l.level} className="oa-chain-row">
              <div>
                <b>{l.name}</b>
                <div className="muted fs12">
                  <div>{l.on}</div>
                  <div>{l.off}</div>
                  {last ? <div>The only level that is on: it cannot be switched off.</div> : null}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={l.level === 'headOffice' ? 'Head Office approval' : l.level === 'coep' ? 'COEP approval' : 'Divisional Officer approval'}
                className={on ? 'switch on' : 'switch'}
                disabled={set.isPending || last}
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
            {`Approval chain saved: ${chainText(done.result)}. `}
            {done.result.moved ? `${plural(done.result.moved, 'waiting application')} moved.` : 'No application was waiting at that level.'}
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
          Last changed{q.data.updatedBy ? ` by ${q.data.updatedBy}` : ''}.
        </div>
      ) : null}
      {asking && ask ? (
        <Modal closeLabel="Close" alert title={ask.title} onClose={() => !set.isPending && setAsking(null)}>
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
