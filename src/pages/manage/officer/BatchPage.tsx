import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ApplicationsPanel from './ApplicationsPanel';
import { Badge, Callout, Card, DecisionNotice, KvList, LoadProblem, Loading, OfficerShell, PageHead, StageCounts } from './common';
import { ReadOnlyNote } from './DecideAs';
import { ApproveModal } from './DecisionDialogs';
import { useApprovalSummary, useBatch, useDecisions, useShowNames } from './hooks';
import { approveManyQuestion, auditorLabel, BATCH_STATUS_LABEL, BATCH_STATUS_TONE, batchDecisionStages, chainOf, plural, titleCase } from './labels';
import type { BatchRow } from './types';
import { BATCHES_PATH, fmt, fmtDay, isStatus } from './utils';

/*
 * Whether the centre has started the batch, and its dates: "Ongoing · 16/12/2026 to 15/03/2027"; an ended batch, the day it was
 * ended, without its time ("Ended · on 16/03/2027"); "—" from an older API.
 * The dates come only to a user with "See batch start and end dates" (officer.batch_dates, by role or the user's own grant;
 * the Super Admin always): without it the API sends none, and the status shows alone ("Ongoing").
 */
function BatchRunStatus({ batch }: { batch: BatchRow }) {
  if (!batch.status) return <>—</>;
  const dates =
    batch.startDate && batch.endDate
      ? `${batch.status === 'NOT_STARTED' ? 'planned ' : ''}${fmtDay(batch.startDate)} to ${fmtDay(batch.endDate)}`
      : '';
  const when = batch.status === 'ENDED' && batch.endedAt ? `on ${fmtDay(batch.endedAt)}` : dates;
  return (
    <>
      <Badge tone={BATCH_STATUS_TONE[batch.status]}>{BATCH_STATUS_LABEL[batch.status]}</Badge>
      {when ? <span className="muted"> · {when}</span> : null}
    </>
  );
}

function BatchData({ batch }: { batch: BatchRow }) {
  const names = useShowNames();
  return (
    <Card title="Batch">
      <div className="oa-two">
        <KvList
          rows={[
            { label: 'Code', value: <span className="mono">{batch.code}</span> },
            { label: 'Name', value: batch.name },
            { label: 'District', value: batch.district.name },
            { label: 'Centre', value: `${batch.centre.name} (${batch.centre.code})` },
            { label: 'Technology', value: batch.technology ?? '—' },
            { label: 'Training', value: titleCase(batch.deliveryMode) },
          ]}
        />
        <KvList
          rows={[
            { label: 'Batch status', value: <BatchRunStatus batch={batch} /> },
            { label: 'Students', value: `${fmt(batch.students)} (batch size ${fmt(batch.size)})` },
            { label: 'Sent by', value: auditorLabel(batch.sentBy, names) },
            { label: 'Where they are now', value: <StageCounts stages={batch.stages} /> },
          ]}
        />
      </div>
    </Card>
  );
}

/* One batch: its data, its applications, and "Approve all that wait for me". */
export default function OfficerBatchPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const q = useBatch(id);
  const summary = useApprovalSummary();
  const decisions = useDecisions(id);
  const [confirm, setConfirm] = useState(false);
  const batch = q.data;
  const close = () => setConfirm(false);

  return (
    <OfficerShell crumbs={[{ l: 'Batches', to: BATCHES_PATH }, { l: batch?.code ?? 'Batch' }]} docTitle={batch ? `Batch ${batch.code}` : 'IPP batch'}>
      <PageHead
        title={batch ? batch.name : 'IPP batch'}
        actions={
          <>
            {batch?.toDecide ? (
              <button
                type="button"
                className="btn"
                disabled={decisions.busy}
                onClick={() => {
                  decisions.resetApprove();
                  setConfirm(true);
                }}
              >
                Approve all that wait for me ({fmt(batch.toDecide)})
              </button>
            ) : null}
            <button type="button" className="btn ghost" onClick={() => navigate(BATCHES_PATH)}>
              ← Back
            </button>
          </>
        }
      />
      {q.isError ? (
        isStatus(q.error, 404) ? (
          <Callout tone="warn" title="Batch not found. ">
            It does not exist, or none of its applications are yours to see.
          </Callout>
        ) : (
          <LoadProblem error={q.error} what="the batch" onRetry={q.refetch} />
        )
      ) : summary.isError ? (
        <LoadProblem error={summary.error} what="the IPP applications" onRetry={summary.refetch} />
      ) : !batch || !summary.data ? (
        <Loading what="batch" />
      ) : (
        <>
          <ReadOnlyNote summary={summary.data} />
          <DecisionNotice value={decisions.notice} />
          <BatchData batch={batch} />
          <h3 className="mt16">Applications of this batch</h3>
          <ApplicationsPanel summary={summary.data} batch={batch} defaultView="ALL" />
        </>
      )}
      {confirm && batch && summary.data ? (
        <ApproveModal
          title="Approve all that wait for you"
          message={approveManyQuestion(
            batch.toDecide === 1
              ? `the 1 application of batch ${batch.code} that waits for you`
              : `all ${plural(batch.toDecide, 'application')} of batch ${batch.code} that wait for you`,
            batchDecisionStages(summary.data.stages, batch.stages),
            chainOf(summary.data),
            batch.toDecide,
          )}
          confirmLabel={decisions.busy ? 'Approving…' : `Approve ${fmt(batch.toDecide)}`}
          askReason={false}
          several={batch.toDecide > 1}
          busy={decisions.busy}
          error={decisions.approveError}
          onClose={close}
          onApprove={(reason) => decisions.approveMany({ batchId: batch.id }, reason, { onDone: close, onFailed: close })}
        />
      ) : null}
    </OfficerShell>
  );
}
