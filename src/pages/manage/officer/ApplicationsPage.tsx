import ApplicationsPanel from './ApplicationsPanel';
import { LoadProblem, Loading, OfficerShell, PageHead } from './common';
import { DecideAs, ReadOnlyNote } from './DecideAs';
import { useApprovalSummary } from './hooks';

/* Student forms that wait for, or have passed, the officers' decision. What each user sees and decides comes from the API. */
export default function OfficerApplicationsPage() {
  const summary = useApprovalSummary();
  return (
    <OfficerShell crumbs={[{ l: 'Applications' }]} tab="applications" docTitle="IPP applications">
      <PageHead
        title="IPP Applications"
        sub={summary.data ? <DecideAs summary={summary.data} /> : 'Student forms of the 3 Month Internship Placement Program (IPP).'}
      />
      {summary.data ? (
        <>
          <ReadOnlyNote summary={summary.data} />
          <ApplicationsPanel summary={summary.data} defaultView="TO_DECIDE" />
        </>
      ) : summary.isError ? (
        <LoadProblem error={summary.error} what="the IPP applications" onRetry={summary.refetch} />
      ) : (
        <Loading what="IPP applications" />
      )}
    </OfficerShell>
  );
}
