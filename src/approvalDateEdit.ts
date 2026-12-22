/*
 * Whether this build has the Super Admin's "Approval dates" page (Super Admin → change the real date and time a batch was
 * approved at an officer level). Off unless VITE_APPROVAL_DATE_EDIT is "true" or "1" — the same values the API's own
 * APPROVAL_DATE_EDIT switch accepts (src/config/env.ts flag()), so set both to the same value. Both are off by default: the
 * page is hidden and the routes answer 404 unless both are turned on. Vite writes the value into the build, so a change needs a
 * new build.
 */
export const isApprovalDateEditEnabled = (value: string | undefined): boolean => {
  const v = value?.trim().toLowerCase();
  return v === 'true' || v === '1';
};

export const approvalDateEditEnabled = (): boolean =>
  isApprovalDateEditEnabled(import.meta.env.VITE_APPROVAL_DATE_EDIT as string | undefined);
