import { Route } from 'react-router-dom';
import { RequirePermission } from '../../../session';
import type { Permission } from '../../../types';
import ApplicationPage from './ApplicationPage';
import ApplicationsPage from './ApplicationsPage';
import BatchesPage from './BatchesPage';
import BatchPage from './BatchPage';
import DashboardPage from './DashboardPage';
import OfficersPage from './OfficersPage';

/* Who opens the officers' screens: the Super Admin, or anyone with a permission of module `officer`. */
const OFFICER: Permission[] = ['officer.view', 'officer.division', 'officer.coep', 'officer.head_office'];

/*
 * The officers' approval chain in the panel (Sarthi's IPP Approvals): its dashboard, the applications, the batches, and the
 * Super Admin's officers. Placed inside App's <Routes> as {officerRoutes()}.
 */
export function officerRoutes() {
  const page = (path: string, element: JSX.Element, superOnly = false) => (
    <Route
      key={path}
      path={path}
      element={
        <RequirePermission can={OFFICER} superOnly={superOnly}>
          {element}
        </RequirePermission>
      }
    />
  );
  return [
    page('/manage/officer', <DashboardPage />),
    page('/manage/officer/applications', <ApplicationsPage />),
    page('/manage/officer/applications/:id', <ApplicationPage />),
    page('/manage/officer/batches', <BatchesPage />),
    page('/manage/officer/batches/:id', <BatchPage />),
    page('/manage/officer/officers', <OfficersPage />, true),
  ];
}
