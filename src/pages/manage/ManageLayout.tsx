import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, NavLink, useLocation } from 'react-router-dom';
import { cmsEnabled } from '../../cmsEnabled';
import { approvalDateEditEnabled } from '../../approvalDateEdit';
import { Footer, Header } from '../../components/ui';
import { usePageTitle } from '../../pageTitles';
import { useCan, useIsSuper, useManage } from '../../session';
import type { Admin, Permission } from '../../types';
import AppButtons from './AppButtons';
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
  if (has('settings.view', 'settings.edit', 'batches.size')) return '/manage/settings';
  if (cmsEnabled() && has('cms.view', 'cms.edit')) return '/manage/cms';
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

/* The panel's line icons (the sidebar and the top bar); decoration only. */
const ICONS = {
  overview: ['M3 12 12 3l9 9', 'M5 10v10h5v-6h4v6h5V10'],
  dashboard: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  applicants: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  batches: ['M12 2 2 7l10 5 10-5-10-5z', 'm2 17 10 5 10-5', 'm2 12 10 5 10-5'],
  approvals: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  masters: ['M4 6h16', 'M4 12h16', 'M4 18h10'],
  users: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  roles: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'm9 12 2 2 4-4'],
  link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
  settings: [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  ],
  cms: ['M4 4h16v16H4z', 'M4 9h16', 'M9 9v11'],
  menu: ['M3 6h18', 'M3 12h18', 'M3 18h18'],
  close: ['M18 6 6 18', 'm6 6 12 12'],
  chevL: ['m15 18-6-6 6-6'],
  chevR: ['m9 18 6-6-6-6'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5', 'M21 12H9'],
} as const;

function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/* The frame's sidebar on phones and tablets: open or closed (the top bar's menu button opens it). */
const SidebarCtx = createContext<{ open: boolean; setOpen: (v: boolean) => void } | null>(null);

/* The first letters of the first two words: the signed-in user's avatar. */
const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

/* The tracking panel's top bar: the user's external applications, who is signed in, their role and centres, and Logout. */
export function ManageHeader() {
  const { user, signOut } = useManage();
  const sidebar = useContext(SidebarCtx);
  const centres = user?.centres;
  return (
    <Header
      left={
        sidebar ? (
          <button
            type="button"
            className="ps-menu-btn"
            aria-label="Open the menu"
            aria-expanded={sidebar.open}
            aria-controls="panel-sidebar"
            onClick={() => sidebar.setOpen(!sidebar.open)}
          >
            <Icon name="menu" size={20} />
          </button>
        ) : null
      }
      right={
        <>
          <AppButtons />
          {user ? (
            <span className="ps-avatar" aria-hidden="true">
              {initialsOf(user.name || user.username || user.email || '')}
            </span>
          ) : null}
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
          <button className="btn light sm ps-logout" onClick={signOut}>
            <Icon name="logout" size={16} />
            <span className="ps-logout-label">Logout</span>
          </button>
        </>
      }
    />
  );
}

/* The sections the user may open: by their permissions; Users, Roles, External Integration and the overview are the Super Admin's. */
export function ManageNav() {
  const isSuper = useIsSuper();
  const dashboard = useCan('dashboard.view');
  const students = useCan('students.view');
  const batches = useCan('batches.view');
  const masters = useCan('masters.view', 'masters.edit', 'technologies.view', 'technologies.edit', 'centres.view', 'centres.edit');
  const settings = useCan('settings.view', 'settings.edit', 'batches.size');
  const cms = useCan('cms.view', 'cms.edit') && cmsEnabled();
  const approvals = useCan('officer.view', 'officer.division', 'officer.coep', 'officer.head_office');
  /* Center Master keeps its own address, under Masters. */
  const inCentres = useLocation().pathname.startsWith('/manage/centres');
  return (
    <nav className="manage-nav" aria-label="Tracking panel sections">
      {isSuper ? <Item to="/manage/overview" icon="overview" label="Overview" /> : null}
      {dashboard ? <Item to="/manage/dashboard" icon="dashboard" label="Dashboard" /> : null}
      {students ? <Item to="/manage" end icon="applicants" label="Applicants" /> : null}
      {batches ? <Item to="/manage/batches" icon="batches" label="Batches" /> : null}
      {approvals ? <Item to="/manage/officer" icon="approvals" label="Approvals" /> : null}
      {masters ? <Item to="/manage/masters" icon="masters" label="Masters" alsoActive={inCentres} /> : null}
      {isSuper ? <Item to="/manage/users" icon="users" label="Users" /> : null}
      {isSuper ? <Item to="/manage/roles" icon="roles" label="Roles" /> : null}
      {isSuper ? <Item to="/manage/integrations" icon="link" label="External Integration" /> : null}
      {isSuper && approvalDateEditEnabled() ? <Item to="/manage/approval-dates" icon="approvals" label="Approval dates" /> : null}
      {settings ? <Item to="/manage/settings" icon="settings" label="Settings" /> : null}
      {cms ? <Item to="/manage/cms" icon="cms" label="CMS" /> : null}
    </nav>
  );
}

/* A section in the sidebar: its icon and name (the name is the link's text; the icon is decoration). */
function Item({ to, icon, label, end, alsoActive }: { to: string; icon: keyof typeof ICONS; label: string; end?: boolean; alsoActive?: boolean }) {
  return (
    <NavLink to={to} end={end} title={label} className={({ isActive }) => (isActive || alsoActive ? 'active' : '')}>
      <span className="ps-nav-ico">
        <Icon name={icon} />
      </span>
      <span className="ps-nav-label">{label}</span>
    </NavLink>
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

const COLLAPSED_KEY = 'edp.manage.sidebar.collapsed';

/*
 * A tracking panel page: the top bar, the sidebar with the sections, the page and the footer. On a desktop the sidebar
 * can be narrowed to its icons (remembered); on tablets and phones it slides in from the menu button of the top bar.
 */
export function ManageShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const { pathname } = useLocation();
  usePageTitle();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  /* The sidebar sits under the sticky top bar, whose height follows its title and logos. */
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = shell.current;
    const bar = el?.querySelector<HTMLElement>('.topbar');
    if (!el || !bar) return undefined;
    const set = () => el.style.setProperty('--ps-top', `${bar.offsetHeight}px`);
    set();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(set);
    watch.observe(bar);
    return () => watch.disconnect();
  }, []);
  /* The sliding sidebar closes after moving to another page, and with Escape. */
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1');
      } catch {
        /* private mode: not remembered */
      }
      return !c;
    });
  return (
    <SidebarCtx.Provider value={{ open, setOpen }}>
      <div ref={shell} className={'ps-shell' + (collapsed ? ' collapsed' : '') + (open ? ' sidebar-open' : '')}>
        <ManageHeader />
        <div className="ps-body">
          <aside id="panel-sidebar" className="ps-sidebar" aria-label="Panel menu">
            <div className="ps-sb-head">
              <span className="ps-sb-title">Menu</span>
              <button type="button" className="ps-sb-close" aria-label="Close the menu" onClick={() => setOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            <ManageNav />
            <button
              type="button"
              className="ps-collapse"
              onClick={toggle}
              aria-pressed={collapsed}
              aria-label={collapsed ? 'Show the menu names' : 'Show only the menu icons'}
            >
              <Icon name={collapsed ? 'chevR' : 'chevL'} size={16} />
              <span className="ps-nav-label">Collapse</span>
            </button>
          </aside>
          {open ? <div className="ps-backdrop" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
          <div className="ps-main">
            <main className="page" style={{ maxWidth: wide ? 1640 : 1180 }}>
              {children}
            </main>
            <Footer />
          </div>
        </div>
      </div>
    </SidebarCtx.Provider>
  );
}
