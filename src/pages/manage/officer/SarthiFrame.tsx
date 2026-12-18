import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { logoSrc, useAppHeader } from '../../../appHeader';
import { useManage } from '../../../session';
import type { Admin } from '../../../types';
import AppButtons from '../AppButtons';
import { useApprovalSummary } from './hooks';
import { APPLICATIONS_PATH, DASHBOARD_PATH, fmt } from './utils';

/*
 * The frame of Sarthi's admin panel (sarthi_admin: layouts/AdminLayout, components/Sidebar, Topbar, SidebarBackdrop), as the
 * Divisional Officers, COEP and Head Office knew it in Sarthi: the brown sidebar with IPP Approvals, the orange top bar with
 * who is signed in and its menu, and the breadcrumbs. Used for a login whose only permissions are the officers' (styles.css:
 * the .sa-… rules, copied from Sarthi's computed styles). Its top bar also has the user's external applications, as the
 * panel's does (AppButtons).
 */

/* True inside Sarthi's frame: parts shared with the panel (the tables' pager) then take Sarthi's look. */
const InFrame = createContext(false);
export const useInSarthiFrame = (): boolean => useContext(InFrame);

/* A login that only decides forms (Divisional Officer, COEP, Head Office): Sarthi's frame instead of the panel's. */
export function inSarthiFrame(user: Admin | null): boolean {
  /* "Final approved candidates: View" (migration 0022 gave it to every role) does not take an officer out of the frame. */
  const own = user?.permissions.filter((p) => p !== 'final_approved.view') ?? [];
  return !!user && !user.is_super && own.length > 0 && own.every((p) => p.startsWith('officer.'));
}

export interface Crumb {
  l: string;
  to?: string;
}

const COLLAPSED_KEY = 'edp.officer.sidebar.collapsed';

const PATHS = {
  grid: ['M3 3h7v7H3zM14 3h7v4h-7zM14 10h7v11h-7zM3 14h7v7H3z'],
  check: ['M9 11l3 3L22 4', 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'],
  chevL: ['m15 18-6-6 6-6'],
  chevR: ['m9 18 6-6-6-6'],
  menu: ['M3 6h18M3 12h18M3 18h18'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5M21 12H9'],
  bell: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
} as const;

/* Sarthi's line icons (components/ui/Icon). */
function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/* Sarthi's avatar: the first letters of the first two words of the name. */
function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return <div className="sa-avatar">{initials || '?'}</div>;
}

/* The breadcrumbs: IPP Approvals (its dashboard), then the page's own. */
export function Crumbs({ items }: { items: Crumb[] }) {
  const all: Crumb[] = [{ l: 'IPP Approvals', to: DASHBOARD_PATH }, ...items];
  return (
    <div className="sa-crumb">
      {all.map((c, i) => (
        <span key={`${i}-${c.l}`} className="sa-crumb-part">
          {i > 0 ? <i>/</i> : null}
          {c.to && i < all.length - 1 ? <Link to={c.to}>{c.l}</Link> : <span className={i === all.length - 1 ? 'last' : undefined}>{c.l}</span>}
        </span>
      ))}
    </div>
  );
}

/* How often the top bar asks again how many forms wait for the user's decision. */
export const TO_DECIDE_POLL_MS = 60_000;

/*
 * The top bar's "To decide": how many forms wait for the signed-in officer's decision now (the dashboard's To decide, read
 * from GET /manage/officer/summary, nothing stored), asked again every minute while the tab is shown and after each decision.
 * It opens the To decide list. Not shown to a read-only login (no stage to decide).
 */
function ToDecide() {
  const summary = useApprovalSummary();
  const { refetch } = summary;
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) refetch();
    }, TO_DECIDE_POLL_MS);
    return () => clearInterval(t);
  }, [refetch]);
  const s = summary.data;
  if (!s || s.stages.length === 0) return null;
  const n = s.toDecide;
  const label =
    n === 0
      ? 'To decide: no form waits for your decision'
      : `To decide: ${fmt(n)} form${n === 1 ? ' waits' : 's wait'} for your decision${s.sentBack ? ` (${fmt(s.sentBack)} sent back to you)` : ''}`;
  return (
    <Link to={`${APPLICATIONS_PATH}?view=TO_DECIDE`} className={'sa-tb-decide' + (n ? ' has' : '')} aria-label={label} title={label}>
      <Icon name="bell" />
      <span className="sa-tb-decide-txt">To decide</span>
      {n ? (
        <span className="sa-tb-count" aria-hidden="true">
          {n > 999 ? '999+' : fmt(n)}
        </span>
      ) : null}
    </Link>
  );
}

/* The user menu of the top bar: name and e-mail, the role, and Sign out. */
function UserMenu({ user, onClose, onSignOut }: { user: Admin; onClose: () => void; onSignOut: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest?.('.sa-tb-user')) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  const n = user.permissions.length;
  return (
    <div className="sa-pop" ref={ref} role="dialog" aria-label="Account">
      <div className="sa-pop-h">
        <Avatar name={user.name} />
        <b>
          {user.name}
          <br />
          <span className="sa-pop-mail">{user.email}</span>
        </b>
      </div>
      <div className="sa-pop-role">
        <span className="sa-badge">{user.role.name}</span>
        <div className="sa-pop-perms">
          {n} permission{n === 1 ? '' : 's'}
        </div>
      </div>
      <div className="sa-pop-b">
        <div className="sa-menu-sep" />
        <button type="button" className="sa-menu-item danger" onClick={onSignOut}>
          <Icon name="logout" />
          Sign out
        </button>
      </div>
    </div>
  );
}

/* Sarthi's frame around a page of IPP Approvals. */
export function SarthiFrame({
  user,
  crumbs,
  className,
  docTitle,
  children,
}: {
  user: Admin;
  crumbs: Crumb[];
  className?: string;
  docTitle?: string;
  children: ReactNode;
}) {
  const { signOut } = useManage();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);

  /* The page title: "<page> — IPP Approvals" (the page's own name, else its last breadcrumb). */
  const last = docTitle ?? (crumbs.length ? crumbs[crumbs.length - 1]!.l : 'IPP Approvals');
  useEffect(() => {
    const before = document.title;
    document.title = `${last} — IPP Approvals`;
    return () => {
      document.title = before;
    };
  }, [last]);

  /* The off-canvas sidebar (phones and tablets) closes after moving to another page, and with Escape. */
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

  /* IPP Dashboard on the dashboard; Applications on the lists and every record (as Sarthi's menu keys). */
  const onDashboard = pathname === DASHBOARD_PATH;
  const item = (label: string, to: string, icon: keyof typeof PATHS, active: boolean) => (
    <button type="button" className={'sa-sb-item' + (active ? ' active' : '')} onClick={() => navigate(to)} aria-current={active ? 'page' : undefined}>
      <span className="sa-sb-ico">
        <Icon name={icon} />
      </span>
      <span className="sa-sb-label">{label}</span>
    </button>
  );

  /* The sidebar's badge: the right-hand logo of CMS → Signed-in header (SARTHI), else the left one, else the letters. */
  const header = useAppHeader();
  const brandLogo = header.logos.right ?? header.logos.left;

  return (
    <div className={'sa-shell' + (collapsed ? ' collapsed' : '')}>
      <aside className={'sa-sidebar' + (open ? ' open' : '')} aria-label="Menu">
        <div className="sa-sb-brand">
          {brandLogo ? (
            <span className="sa-sb-logo has-img" aria-hidden="true" style={{ background: '#fff', padding: 3 }}>
              <img src={logoSrc(brandLogo)} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            </span>
          ) : (
            <span className="sa-sb-logo" aria-hidden="true">
              IPP
            </span>
          )}
          <div className="sa-sb-brand-txt">
            <b>Internship &amp; Placement</b>
          </div>
        </div>
        <nav className="sa-sb-scroll">
          <div className="sa-sb-group">IPP Approvals</div>
          {item('IPP Dashboard', DASHBOARD_PATH, 'grid', onDashboard)}
          {item('Applications', APPLICATIONS_PATH, 'check', !onDashboard)}
        </nav>
        <div className="sa-sb-foot">
          <button type="button" className="sa-sb-toggle" onClick={toggle} aria-label={collapsed ? 'Expand the menu' : 'Collapse the menu'}>
            <Icon name={collapsed ? 'chevR' : 'chevL'} />
            <span className="sa-sb-label">Collapse</span>
          </button>
        </div>
      </aside>
      {open ? <button type="button" className="sa-sb-backdrop" aria-label="Close menu · मेनू बंद करा" onClick={() => setOpen(false)} /> : null}
      <div className="sa-main">
        <header className="sa-topbar">
          <button type="button" className="sa-tb-burger" onClick={() => setOpen(!open)} aria-label="Menu">
            <Icon name="menu" />
          </button>
          <div className="sa-tb-spacer" />
          <AppButtons />
          <ToDecide />
          <button type="button" className="sa-tb-user" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="dialog">
            <Avatar name={user.name} />
            <span className="sa-tb-user-meta">
              <b>{user.name}</b>
              <span>{user.role.name}</span>
            </span>
          </button>
          {menu ? (
            <UserMenu
              user={user}
              onClose={() => setMenu(false)}
              onSignOut={() => {
                setMenu(false);
                signOut();
              }}
            />
          ) : null}
        </header>
        <main className="sa-page">
          <div className={className ? `oa ${className}` : 'oa'}>
            <Crumbs items={crumbs} />
            <InFrame.Provider value>{children}</InFrame.Provider>
          </div>
        </main>
      </div>
    </div>
  );
}
