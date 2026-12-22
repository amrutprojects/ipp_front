import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { DEFAULT_APP_HEADER, useAppHeader } from './appHeader';
import { CMS_TABS } from './pages/manage/cms/sections';

/*
 * The browser tab's title of a panel page: "<page> — <application title>" (the title of Manage → CMS → Signed-in header).
 * The page's name comes from its address, in the words of the sidebar and the page's heading. The officers' Approvals pages
 * name themselves (officer/SarthiFrame.tsx: "<page> — IPP Approvals").
 */
const PAGES: readonly (readonly [RegExp, string])[] = [
  [/^\/manage\/?$/, 'Applicants'],
  [/^\/manage\/overview\/?$/, 'Overview'],
  [/^\/manage\/dashboard\/?$/, 'Dashboard'],
  [/^\/manage\/no-access\/?$/, 'No access'],
  [/^\/manage\/applicants\/[^/]+\/edit\/?$/, 'Edit form'],
  [/^\/manage\/applicants\/[^/]+\/?$/, 'Applicant details'],
  [/^\/manage\/students\/new\/?$/, 'New student'],
  [/^\/manage\/students\/[^/]+\/fill\/?$/, 'Fill the form'],
  [/^\/manage\/batches\/?$/, 'Batches'],
  [/^\/manage\/batches\/removals\/?$/, 'Removed students and dissolved batches'],
  [/^\/manage\/batches\/[^/]+\/?$/, 'Batch details'],
  [/^\/manage\/masters\/lists(\/[^/]*)?\/?$/, 'Dropdown lists'],
  [/^\/manage\/masters\/technologies\/?$/, 'Technologies'],
  [/^\/manage\/masters\/documents\/?$/, 'Documents'],
  [/^\/manage\/masters\/fields\/?$/, 'Form fields'],
  [/^\/manage\/masters\/states\/?$/, 'States'],
  [/^\/manage\/masters\/districts\/?$/, 'Districts'],
  [/^\/manage\/masters\/talukas\/?$/, 'Talukas'],
  [/^\/manage\/masters\/?$/, 'Masters'],
  [/^\/manage\/centres\/?$/, 'Center Master'],
  [/^\/manage\/centres\/new\/?$/, 'New centre'],
  [/^\/manage\/centres\/[^/]+\/edit\/?$/, 'Edit centre'],
  [/^\/manage\/centres\/[^/]+\/?$/, 'Centre details'],
  [/^\/manage\/users\/?$/, 'Users'],
  [/^\/manage\/users\/new\/?$/, 'New user'],
  [/^\/manage\/users\/[^/]+\/edit\/?$/, 'Edit user'],
  [/^\/manage\/roles\/?$/, 'Roles'],
  [/^\/manage\/integrations\/?$/, 'External Integration'],
  [/^\/manage\/approval-dates\/?$/, 'Approval dates'],
  [/^\/manage\/settings\/?$/, 'Settings'],
  [/^\/manage\/login\/?$/, 'Staff login'],
];

/* The page's name, '' for an address it does not know. CMS pages add their tab: "CMS: Apply link". */
export function pageNameOf(pathname: string): string {
  const cms = /^\/manage\/cms(?:\/([^/]+))?\/?$/.exec(pathname);
  if (cms) {
    const tab = CMS_TABS.find((t) => t.key === cms[1]) ?? CMS_TABS[0];
    return tab ? `CMS: ${tab.label}` : 'CMS';
  }
  return PAGES.find(([re]) => re.test(pathname))?.[1] ?? '';
}

/* "<page> — <application title>", or the application title alone. */
export const tabTitle = (page: string, app: string): string => (page ? `${page} — ${app}` : app);

/* Names the browser tab after the page at this address (the panel's pages and its login page). */
export function usePageTitle(): void {
  const { pathname } = useLocation();
  const { title } = useAppHeader();
  useEffect(() => {
    document.title = tabTitle(pageNameOf(pathname), title || DEFAULT_APP_HEADER.title);
  }, [pathname, title]);
}
