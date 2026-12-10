import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { EditsCard, FormCards, HistoryCard, SummaryCard } from './ApplicationRecord';
import { Callout, DecisionNotice, LoadProblem, Loading, OfficerShell, PageHead, StageBadge } from './common';
import { ApproveModal, RejectModal } from './DecisionDialogs';
import DocumentsCard from './DocumentsCard';
import { useApplication, useDecisions, useShowNames } from './hooks';
import { approveOneQuestion, eventKind, isRejection, whoLabel } from './labels';
import type { ApplicationDetail } from './types';
import { APPLICATIONS_PATH, applicationPath, isStatus, type ListState } from './utils';

/* The list this page was opened from, when there was one (router state survives a reload, not a new tab). */
function useListState(): ListState | null {
  const state = useLocation().state as Partial<ListState> | null;
  return state && Array.isArray(state.ids) && typeof state.back === 'string' ? { ids: state.ids, back: state.back } : null;
}

/* Where the application stands for this user: the rejection that brought it back, or that it is not theirs to decide. */
function StandingNote({ application: a }: { application: ApplicationDetail }) {
  const names = useShowNames();
  /* The last move; a correction by the Auditor is not one. */
  const last = a.history.find((e) => eventKind(e.event) !== 'CORRECTED');
  return (
    <>
      {last && isRejection(last) ? (
        <Callout tone="warn" title={`Sent back by ${whoLabel(last, names)}. `}>
          {last.reason}
        </Callout>
      ) : null}
      {a.canDecide ? null : <Callout tone="info">This application is not waiting for your decision. Now: {a.stageLabel}.</Callout>}
    </>
  );
}

/* One application: the form, its documents, the Auditor's corrections, the history, and the decision when it is the user's. */
export default function OfficerApplicationPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const listState = useListState();
  const q = useApplication(id);
  const decisions = useDecisions(id);
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
  const a = q.data;

  const position = listState ? listState.ids.indexOf(id) : -1;
  const goTo = (target: string | undefined) => {
    if (target) navigate(applicationPath(target), { replace: true, state: listState });
  };
  const close = () => setDialog(null);
  /* The API names the targets only to the user who may decide; both are there or the buttons are not. */
  const approveTo = a?.canDecide ? a.approveTo : null;
  const rejectTo = a?.canDecide ? a.rejectTo : null;

  return (
    <OfficerShell
      crumbs={[{ l: 'Applications', to: APPLICATIONS_PATH }, { l: a?.registrationId ?? 'Application' }]}
      docTitle={a ? `${a.name} (${a.registrationId})` : 'IPP application'}
    >
      <PageHead
        title={a ? a.name : 'IPP application'}
        badge={a ? <StageBadge stage={a.stage} label={a.stageLabel} /> : undefined}
        sub={a ? `${a.registrationId} · ${a.district.name} · batch ${a.batch.code}` : undefined}
        actions={
          <>
            {approveTo ? (
              <button
                type="button"
                className="btn"
                disabled={decisions.busy}
                onClick={() => {
                  decisions.resetApprove();
                  setDialog('approve');
                }}
              >
                Approve
              </button>
            ) : null}
            {rejectTo ? (
              <button
                type="button"
                className="btn danger"
                disabled={decisions.rejecting}
                onClick={() => {
                  decisions.resetReject();
                  setDialog('reject');
                }}
              >
                Reject
              </button>
            ) : null}
            {listState && position >= 0 ? (
              <>
                <button type="button" className="btn ghost" aria-label="Previous application" disabled={position === 0} onClick={() => goTo(listState.ids[position - 1])}>
                  ‹ Previous
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  aria-label="Next application"
                  disabled={position >= listState.ids.length - 1}
                  onClick={() => goTo(listState.ids[position + 1])}
                >
                  Next ›
                </button>
              </>
            ) : null}
            <button type="button" className="btn ghost" onClick={() => navigate(listState?.back ?? APPLICATIONS_PATH)}>
              ← Back
            </button>
          </>
        }
      />

      <DecisionNotice value={decisions.notice} />

      {q.isError ? (
        isStatus(q.error, 404) ? (
          <Callout tone="warn" title="Application not found. ">
            It does not exist, or it is not one that you may see.
          </Callout>
        ) : (
          <LoadProblem error={q.error} what="the application" onRetry={q.refetch} />
        )
      ) : !a ? (
        <Loading what="application" />
      ) : (
        <>
          <StandingNote application={a} />
          <div className="oa-detail">
            <div className="oa-col">
              <SummaryCard application={a} />
              <FormCards fields={a.fields} />
            </div>
            <div className="oa-col">
              <DocumentsCard applicationId={a.id} documents={a.documentList} />
              <HistoryCard history={a.history} />
              <EditsCard edits={a.edits} />
            </div>
          </div>
        </>
      )}

      {a && approveTo && dialog === 'approve' ? (
        <ApproveModal
          title={`Approve — ${a.name} (${a.registrationId})`}
          message={approveOneQuestion(approveTo.stage)}
          confirmLabel={decisions.busy ? 'Approving…' : 'Approve application'}
          askReason={a.reasonRequired}
          busy={decisions.busy}
          error={decisions.approveError}
          onClose={close}
          onApprove={(reason) => decisions.approveOne(a.id, reason, close)}
        />
      ) : null}
      {a && rejectTo && dialog === 'reject' ? (
        <RejectModal
          name={a.name}
          registrationId={a.registrationId}
          returnsTo={rejectTo.label}
          busy={decisions.rejecting}
          error={decisions.rejectError}
          onClose={close}
          onReject={(reason) => decisions.reject(a.id, reason, close)}
        />
      ) : null}
    </OfficerShell>
  );
}
