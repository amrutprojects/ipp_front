import { Navigate, Route, Routes } from 'react-router-dom';
import ApplicationPage from './pages/ApplicationPage';
import DocumentViewPage from './pages/DocumentViewPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import { StudentLoginGate } from './components/RegistrationClosed';
import LoginPage from './pages/LoginPage';
import ApplicantDetailPage from './pages/manage/ApplicantDetailPage';
import BatchDetailPage from './pages/manage/BatchDetailPage';
import BatchesPage from './pages/manage/BatchesPage';
import ManageLoginPage from './pages/manage/ManageLoginPage';
import CentreDetailPage from './pages/manage/CentreDetailPage';
import CentreFormPage from './pages/manage/CentreFormPage';
import CentresPage from './pages/manage/CentresPage';
import CmsPage from './pages/manage/cms/CmsPage';
import DashboardPage from './pages/manage/DashboardPage';
import EditFormPage from './pages/manage/EditFormPage';
import FillStudentFormPage from './pages/manage/FillStudentFormPage';
import NewStudentPage from './pages/manage/NewStudentPage';
import ManagePage from './pages/manage/ManagePage';
import DistrictsPage from './pages/manage/masters/DistrictsPage';
import DocumentsMasterPage from './pages/manage/masters/DocumentsMasterPage';
import FormFieldsPage from './pages/manage/masters/FormFieldsPage';
import ListsPage from './pages/manage/masters/ListsPage';
import StatesPage from './pages/manage/masters/StatesPage';
import TalukasPage from './pages/manage/masters/TalukasPage';
import TechnologiesPage from './pages/manage/masters/TechnologiesPage';
import SettingsPage from './pages/manage/SettingsPage';
import UserFormPage from './pages/manage/UserFormPage';
import UsersPage from './pages/manage/UsersPage';
import RegisterPage from './pages/RegisterPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import VerifyPage from './pages/VerifyPage';
import { LangProvider } from './i18n';
import { RequireManage, RequirePermission, RequireStudent, SessionProvider, useCan, useIsSuper, useManage } from './session';
import { ManageHome, NoAccessPage } from './pages/manage/ManageLayout';
import OverviewPage from './pages/manage/OverviewPage';
import RolesPage from './pages/manage/RolesPage';
import { officerRoutes } from './pages/manage/officer/routes';
import { useAppHeader } from './appHeader';

/* /manage/masters: the first of the masters the user may open. */
/* New student is the centre's: the Super Admin is sent back to Student tracking. */
function NotForSuper({ children }: { children: JSX.Element }) {
  return useIsSuper() ? <Navigate to="/manage" replace /> : children;
}

function MastersHome() {
  const { user, loading } = useManage();
  const masters = useCan('masters.view', 'masters.edit');
  const technologies = useCan('technologies.view', 'technologies.edit');
  /* The permissions are known only once the session is loaded. */
  if (loading) return <div className="loading">Loading…</div>;
  if (!user) return <Navigate to="/manage/login" replace />;
  const to = masters ? '/manage/masters/lists' : technologies ? '/manage/masters/technologies' : '/manage/centres';
  return <Navigate to={to} replace />;
}

/* edp.sumago.ai: the student portal at /, the tracking panel at /manage. */
export default function App() {
  /* The header's texts, logos and the favicon (Manage → CMS), for every page, also one without a header. */
  useAppHeader();
  return (
    <LangProvider>
      <SessionProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route
            path="/login"
            element={
              <StudentLoginGate>
                <LoginPage />
              </StudentLoginGate>
            }
          />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify" element={<VerifyPage />} />
          <Route
            path="/forgot-password"
            element={
              <StudentLoginGate>
                <ForgotPasswordPage />
              </StudentLoginGate>
            }
          />
          <Route
            path="/reset-password"
            element={
              <StudentLoginGate>
                <ResetPasswordPage />
              </StudentLoginGate>
            }
          />
          <Route path="/document/:token" element={<DocumentViewPage />} />
          <Route
            path="/application"
            element={
              <RequireStudent>
                <ApplicationPage />
              </RequireStudent>
            }
          />
          <Route path="/manage/login" element={<ManageLoginPage />} />
          <Route path="/manage/home" element={<ManageHome />} />
          <Route
            path="/manage/no-access"
            element={
              <RequireManage>
                <NoAccessPage />
              </RequireManage>
            }
          />
          <Route
            path="/manage/overview"
            element={
              <RequirePermission superOnly>
                <OverviewPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/dashboard"
            element={
              <RequirePermission can={['dashboard.view']}>
                <DashboardPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage"
            element={
              <RequirePermission can={['students.view']}>
                <ManagePage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/applicants/:id"
            element={
              <RequirePermission can={['students.view', 'batches.view']}>
                <ApplicantDetailPage />
              </RequirePermission>
            }
          />
          {/* A student who visits the centre: the account (step 0), then the whole form, filled by the centre. */}
          <Route
            path="/manage/students/new"
            element={
              <RequirePermission can={['students.create']}>
                <NotForSuper>
                  <NewStudentPage />
                </NotForSuper>
              </RequirePermission>
            }
          />
          <Route
            path="/manage/students/:id/fill"
            element={
              <RequirePermission can={['students.create']}>
                <FillStudentFormPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/applicants/:id/edit"
            element={
              <RequirePermission can={['students.edit']}>
                <EditFormPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/batches"
            element={
              <RequirePermission can={['batches.view']}>
                <BatchesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/batches/:id"
            element={
              <RequirePermission can={['batches.view']}>
                <BatchDetailPage />
              </RequirePermission>
            }
          />
          <Route path="/manage/masters" element={<MastersHome />} />
          <Route
            path="/manage/masters/lists/:kind?"
            element={
              <RequirePermission can={['masters.view', 'masters.edit']}>
                <ListsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/masters/technologies"
            element={
              <RequirePermission can={['technologies.view', 'technologies.edit', 'masters.view', 'masters.edit']}>
                <TechnologiesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/masters/documents"
            element={
              <RequirePermission can={['masters.view', 'masters.edit']}>
                <DocumentsMasterPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/masters/fields"
            element={
              <RequirePermission can={['masters.view', 'masters.edit']}>
                <FormFieldsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/masters/states"
            element={
              <RequirePermission can={['masters.view', 'masters.edit']}>
                <StatesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/masters/districts"
            element={
              <RequirePermission can={['masters.view', 'masters.edit']}>
                <DistrictsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/masters/talukas"
            element={
              <RequirePermission can={['masters.view', 'masters.edit']}>
                <TalukasPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/centres"
            element={
              <RequirePermission can={['centres.view', 'centres.edit']}>
                <CentresPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/centres/new"
            element={
              <RequirePermission can={['centres.edit']}>
                <CentreFormPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/centres/:id"
            element={
              <RequirePermission can={['centres.view', 'centres.edit']}>
                <CentreDetailPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/centres/:id/edit"
            element={
              <RequirePermission can={['centres.edit']}>
                <CentreFormPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/users"
            element={
              <RequirePermission superOnly>
                <UsersPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/users/new"
            element={
              <RequirePermission superOnly>
                <UserFormPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/users/:id/edit"
            element={
              <RequirePermission superOnly>
                <UserFormPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/roles"
            element={
              <RequirePermission superOnly>
                <RolesPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/settings"
            element={
              <RequirePermission can={['settings.view', 'settings.edit', 'batches.size']}>
                <SettingsPage />
              </RequirePermission>
            }
          />
          <Route
            path="/manage/cms/:tab?"
            element={
              <RequirePermission can={['cms.view', 'cms.edit']}>
                <CmsPage />
              </RequirePermission>
            }
          />
          {/* The activity log is no longer shown in the panel: its old address opens the user's first page. */}
          <Route path="/manage/activity" element={<Navigate to="/manage/home" replace />} />
          {officerRoutes()}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </SessionProvider>
    </LangProvider>
  );
}
