import type { ReactNode } from 'react';
import { Navigate, NavLink, useLocation } from 'react-router-dom';
import { Footer, Header } from '../../components/ui';
import { useCan, useIsSuper, useManage } from '../../session';
import type { Admin, Permission } from '../../types';
import NotificationBell from './NotificationBell';

/* The first page a panel user may open: the Super Admin's overview, else the first section their permissions give. */
export function homeOf(user: Admin | null): string {
  if (!user) return '/manage/login';
  if (user.is_super) return '/manage/overview';
  const has = (...p: Permission[]) => p.some((x) => user.permissions.includes(x));
  if (has('dashboard.view')) return '/manage/dashboard';
  if (has('students.view')) return '/manage';
  if (has('batches.view')) return '/manage/batches';
  /* The officers (Divisional Officer, COEP, Head Officer): their Approvals dashboard. */
  if (has('officer.view', 'officer.division', 'officer.coep', 'officer.head_office')) return '/manage/officer';
  if (has('masters.view', 'masters.edit')) return '/manage/masters/lists';
  if (has('technologies.view', 'technologies.edit')) return '/manage/masters/technologies';
  if (has('centres.view', 'centres.edit')) return '/manage/centres';
  if (has('settings.view', 'settings.edit')) return '/manage/settings';
  if (has('cms.view', 'cms.edit')) return '/manage/cms';
  if (has('activity.view')) return '/manage/activity';
  return '/manage/no-access';
}

/* /manage/home: sends the signed-in user to their first page. */
export function ManageHome() {
  const { user, loading } = useManage();
  if (loading) return <div className="loading">Loading…</div>;
  return <Navigate to={homeOf(user)} replace />;
}

/* For a user whose role gives nothing (or is switched off). */
export function NoAccessPage() {
  return (
    <ManageShell>
      <h2>No access</h2>
      <p className="muted">Your account has no permissions yet. Ask the Super Admin to give your role access.</p>
    </ManageShell>
  );
}

/* The tracking panel's top bar: who is signed in, their role and centres, and Logout. */
export function ManageHeader() {
  const { user, signOut } = useManage();
  const centres = user?.centres;
  return (
    <Header
      right={
        <>
          <span className="who">
            {user?.role.name ?? 'Tracking panel'}
            <br />
            <small>{user?.username ?? user?.email}</small>
            {centres ? (
              <>
                {' '}
                <span className="badge view-only" title={centres.map((c) => c.name).join(', ')}>
                  {centres.length === 1 ? (centres[0]!.code ?? centres[0]!.name) : `${centres.length} centres`}
                </span>
              </>
            ) : null}
          </span>
          <NotificationBell />
          <button className="btn light sm" onClick={signOut}>
            Logout
          </button>
        </>
      }
    />
  );
}

/* The sections the user may open: by their permissions; Users, Roles and the overview are the Super Admin's. */
export function ManageNav() {
  const isSuper = useIsSuper();
  const dashboard = useCan('dashboard.view');
  const students = useCan('students.view');
  const batches = useCan('batches.view');
  const masters = useCan('masters.view', 'masters.edit', 'technologies.view', 'technologies.edit', 'centres.view', 'centres.edit');
  const settings = useCan('settings.view', 'settings.edit');
  const cms = useCan('cms.view', 'cms.edit');
  const activity = useCan('activity.view');
  const approvals = useCan('officer.view', 'officer.division', 'officer.coep', 'officer.head_office');
  /* Center Master keeps its own address, under Masters. */
  const inCentres = useLocation().pathname.startsWith('/manage/centres');
  return (
    <nav className="manage-nav" aria-label="Tracking panel sections">
      {isSuper ? <NavLink to="/manage/overview">Overview</NavLink> : null}
      {dashboard ? <NavLink to="/manage/dashboard">Dashboard</NavLink> : null}
      {students ? (
        <NavLink to="/manage" end>
          Applicants
        </NavLink>
      ) : null}
      {batches ? <NavLink to="/manage/batches">Batches</NavLink> : null}
      {approvals ? <NavLink to="/manage/officer">Approvals</NavLink> : null}
      {masters ? (
        <NavLink to="/manage/masters" className={({ isActive }) => (isActive || inCentres ? 'active' : '')}>
          Masters
        </NavLink>
      ) : null}
      {isSuper ? <NavLink to="/manage/users">Users</NavLink> : null}
      {isSuper ? <NavLink to="/manage/roles">Roles</NavLink> : null}
      {settings ? <NavLink to="/manage/settings">Settings</NavLink> : null}
      {cms ? <NavLink to="/manage/cms">CMS</NavLink> : null}
      {activity ? <NavLink to="/manage/activity">Activity</NavLink> : null}
    </nav>
  );
}

/* The masters: what the form asks and offers (each by its own permission). */
export function MastersNav() {
  const masters = useCan('masters.view', 'masters.edit');
  const technologies = useCan('technologies.view', 'technologies.edit');
  const centres = useCan('centres.view', 'centres.edit');
  return (
    <nav className="masters-nav" aria-label="Masters">
      {masters ? <NavLink to="/manage/masters/lists">Dropdown lists</NavLink> : null}
      {technologies ? <NavLink to="/manage/masters/technologies">Technologies</NavLink> : null}
      {masters ? (
        <>
          <NavLink to="/manage/masters/documents">Documents</NavLink>
          <NavLink to="/manage/masters/fields">Form fields</NavLink>
          <NavLink to="/manage/masters/states">States</NavLink>
          <NavLink to="/manage/masters/districts">Districts</NavLink>
          <NavLink to="/manage/masters/talukas">Talukas</NavLink>
        </>
      ) : null}
      {centres ? <NavLink to="/manage/centres">Center Master</NavLink> : null}
    </nav>
  );
}

/* A page of the masters: a tracking panel page with their own links. */
export function MastersShell({ children, wide = true }: { children: ReactNode; wide?: boolean }) {
  return (
    <ManageShell wide={wide}>
      <MastersNav />
      {children}
    </ManageShell>
  );
}

/* A tracking panel page: header, section links, the page, footer. */
export function ManageShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <>
      <ManageHeader />
      <main className="page" style={{ maxWidth: wide ? 1640 : 1100 }}>
        <ManageNav />
        {children}
      </main>
      <Footer />
    </>
  );
}
