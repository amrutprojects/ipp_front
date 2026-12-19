import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../api';
import { Modal } from '../../components/ui';
import { useManage } from '../../session';
import type { AppSignInLink, MyApp } from '../../types';

/*
 * The signed-in user's external applications (Super Admin → External Integration) in the top bar, both the panel's
 * (ManageLayout) and the officers' own (officer/SarthiFrame): one button per
 * active application, named as the Super Admin named it (GET /manage/me/apps). A click opens the application in a new tab,
 * signed in: IPP's API asks it for a one-time sign-in link (POST /manage/me/apps/:id/open) and the tab goes there. The tab is
 * opened in the click itself, so no pop-up blocker stops it; if one does, the link is offered in a dialog. What went wrong is
 * said in a dialog, and the user stays signed in to the panel.
 */

/* Each user's last list, so that a page change does not make the buttons blink; asked again on every page. */
const lastSeen = new Map<string, MyApp[]>();
export const forgetApps = () => lastSeen.clear();

/* From this many applications, or from two on a phone, one "Apps" menu instead of a button each. */
export const MENU_FROM = 4;
const PHONE = '(max-width: 720px)';

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(PHONE);
    const change = () => setPhone(query.matches);
    query.addEventListener?.('change', change);
    return () => query.removeEventListener?.('change', change);
  }, []);
  return phone;
}

/* Only an https:// link is followed (the API already checks it is on the application's own host). */
const isHttps = (url: unknown): url is string => typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url);

type Problem = { app: string; message: string } | { app: string; link: string; seconds: number | null };

export default function AppButtons() {
  const { user } = useManage();
  if (!user) return null;
  return <Apps key={user.id} userId={user.id} />;
}

function Apps({ userId }: { userId: string }) {
  const [apps, setApps] = useState<MyApp[]>(() => lastSeen.get(userId) ?? []);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const phone = usePhone();
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api<MyApp[]>('/manage/me/apps', { realm: 'manage' })
      .then((r) => {
        if (!live) return;
        const list = Array.isArray(r.data) ? r.data : [];
        lastSeen.set(userId, list);
        setApps(list);
      })
      /* No buttons: the panel works on without them. */
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [userId]);

  /* The menu closes on a click elsewhere and with Escape. */
  useEffect(() => {
    if (!menuOpen) return undefined;
    const outside = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', outside);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', outside);
      window.removeEventListener('keydown', esc);
    };
  }, [menuOpen]);

  if (!apps.length) return null;

  const open = (app: MyApp) => {
    if (busy) return;
    setMenuOpen(false);
    setProblem(null);
    let tab: Window | null = null;
    try {
      tab = window.open('', '_blank');
    } catch {
      tab = null;
    }
    if (tab) {
      try {
        /* The application's page cannot reach back to the panel. */
        tab.opener = null;
        tab.document.title = `Opening ${app.name}…`;
        tab.document.body.textContent = `Opening ${app.name}…`;
      } catch {
        /* a tab of another kind: it is still sent to the link */
      }
    }
    setBusy(app.id);
    api<AppSignInLink>(`/manage/me/apps/${encodeURIComponent(app.id)}/open`, { method: 'POST', realm: 'manage' })
      .then((res) => {
        const link = res.data?.url;
        if (!isHttps(link)) throw new Error(`${app.name} did not send a sign-in link. Please try again later.`);
        if (tab && !tab.closed) tab.location.replace(link);
        else setProblem({ app: app.name, link, seconds: res.data?.expires_in_seconds ?? null });
      })
      .catch((e: unknown) => {
        if (tab && !tab.closed) tab.close();
        setProblem({ app: app.name, message: e instanceof Error && e.message ? e.message : `Could not open ${app.name}. Please try again.` });
      })
      .finally(() => setBusy(''));
  };

  const label = (app: MyApp) => (busy === app.id ? 'Opening…' : app.name);
  const asMenu = apps.length >= MENU_FROM || (phone && apps.length > 1);

  return (
    <div className="ps-apps" role="group" aria-label="Applications">
      {asMenu ? (
        <div className="ps-apps-menu" ref={menu}>
          <button
            type="button"
            className="btn light sm"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={!!busy}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {busy ? 'Opening…' : 'Apps'}
            <span aria-hidden="true"> ▾</span>
          </button>
          {menuOpen ? (
            <ul className="ps-apps-list" role="menu" aria-label="Applications">
              {apps.map((a) => (
                <li key={a.id} role="none">
                  <button type="button" role="menuitem" title={`Open ${a.name} in a new tab, signed in`} onClick={() => open(a)}>
                    {a.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        apps.map((a) => (
          <button
            key={a.id}
            type="button"
            className="btn light sm ps-app"
            title={`Open ${a.name} in a new tab, signed in`}
            disabled={!!busy}
            aria-busy={busy === a.id || undefined}
            onClick={() => open(a)}
          >
            <span className="ps-app-name">{label(a)}</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <path d="M15 3h6v6" />
              <path d="M10 14 21 3" />
            </svg>
          </button>
        ))
      )}
      {/* Over the whole page, not inside the sticky top bar. */}
      {problem ? createPortal(<ProblemDialog problem={problem} onClose={() => setProblem(null)} />, document.body) : null}
    </div>
  );
}

/* What went wrong; or, when the browser blocked the new tab, the link to open by hand while it is valid. */
function ProblemDialog({ problem, onClose }: { problem: Problem; onClose: () => void }) {
  if ('link' in problem)
    return (
      <Modal closeLabel="Close" title={`${problem.app} is ready`} onClose={onClose}>
        <p>
          Your browser did not open a new tab. Open {problem.app} with this link
          {problem.seconds ? ` within ${problem.seconds >= 120 ? `${Math.floor(problem.seconds / 60)} minutes` : `${problem.seconds} seconds`}` : ' now'}; it
          works once.
        </p>
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Close
          </button>
          <a className="btn" href={problem.link} target="_blank" rel="noopener noreferrer" onClick={onClose} data-autofocus>
            Open {problem.app}
          </a>
        </div>
      </Modal>
    );
  return (
    <Modal closeLabel="Close" alert title={`Could not open ${problem.app}`} onClose={onClose}>
      <p>{problem.message}</p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose} data-autofocus>
          OK
        </button>
      </div>
    </Modal>
  );
}
