/*
 * Whether this build has the "Dissolve approved batch" button of the batch page (pages/manage/ApprovedDissolve.tsx). Off unless
 * VITE_DISSOLVE_APPROVED_BATCH is exactly "true" or "1": the values the API's own DISSOLVE_APPROVED_BATCH accepts
 * (src/config/env.ts flag()), so set both the same. The API's protects the data: while it is off nothing is deleted, whatever
 * this build shows. Vite writes the value into the build, so a change needs a new build. The other "Dissolve batch"
 * (BatchRemovals.tsx) does not depend on it.
 */
export const isDissolveApprovedBatchEnabled = (value: string | undefined): boolean => value === 'true' || value === '1';

export const dissolveApprovedBatchEnabled = (): boolean =>
  isDissolveApprovedBatchEnabled(import.meta.env.VITE_DISSOLVE_APPROVED_BATCH as string | undefined);
