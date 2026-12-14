import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type PageMeta } from '../../api';
import { useCan } from '../../session';

/*
 * One notification of a panel user (GET /manage/notifications): forms of a batch finally approved (FINAL_APPROVED), approved by
 * an officer and sent on to the next level (OFFICER_APPROVED), or rejected by an officer and sent back (OFFICER_REJECTED). The
 * API writes the title and the text.
 */
export type NotificationKind = 'FINAL_APPROVED' | 'OFFICER_APPROVED' | 'OFFICER_REJECTED';
export interface PanelNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  batch: { id: string; code: string; name: string } | null;
  createdAt: string;
  read: boolean;
}
type NotificationMeta = PageMeta & { unread: number };

/* How often the unread count is asked again. */
export const NOTIFICATIONS_POLL_MS = 60_000;
const LIMIT = 20;

/*
 * The bell in the panel's top bar, for the users who see batches (the centre's Auditor): the unread count, asked again every
 * minute, and a list of the latest notifications. Opening one marks it read and opens its batch; "Mark all read" marks all.
 * The centre's logins are told of every officer decision on their batches; officers and the Super Admin only of final approvals
 * (the API chooses).
 */
export default function NotificationBell() {
  /* For those who may see the decisions on the batches (final_approved.view). */
  const allowed = useCan('final_approved.view');
  if (!allowed) return null;
  return <Bell />;
}

function Bell() {
  const navigate = useNavigate();
  const [items, setItems] = useState<PanelNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const id = ++seq.current;
    try {
      const res = await api<PanelNotification[]>('/manage/notifications', { realm: 'manage', query: { page: 1, limit: LIMIT } });
      if (id !== seq.current) return;
      setItems(res.data ?? []);
      setUnread((res.meta as NotificationMeta | undefined)?.unread ?? (res.data ?? []).filter((n) => !n.read).length);
      setError('');
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : 'Could not load the notifications');
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), NOTIFICATIONS_POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  /* The list closes on Escape and on a click outside it. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (box.current && e.target instanceof Node && !box.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const markRead = async (ids?: string[]) => {
    const res = await api<{ unread: number }>('/manage/notifications/read', { method: 'POST', realm: 'manage', body: ids ? { ids } : {} });
    seq.current++;
    setItems((list) => list.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n)));
    setUnread(res.data?.unread ?? 0);
  };

  const openItem = async (n: PanelNotification) => {
    try {
      if (!n.read) await markRead([n.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark it read');
    }
    if (n.batch) {
      setOpen(false);
      navigate(`/manage/batches/${encodeURIComponent(n.batch.id)}`);
    }
  };

  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  return (
    <div className="bell" ref={box}>
      <button
        type="button"
        className="btn light sm bell-btn"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => {
          if (!open) void load();
          setOpen(!open);
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread ? (
          <span className="bell-count" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="bell-panel" role="region" aria-label="Notifications">
          <div className="bell-head">
            <b>Notifications</b>
            <button
              type="button"
              className="link-btn"
              disabled={!unread}
              onClick={() => void markRead().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not mark them read'))}
            >
              Mark all read
            </button>
          </div>
          {error ? (
            <p className="err" role="alert">
              {error}
            </p>
          ) : null}
          {items.length ? (
            <ul className="bell-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={n.read ? 'bell-item' : 'bell-item unread'} onClick={() => void openItem(n)}>
                    <span className="bell-title">
                      {n.read ? null : <span className="sr-only">Unread: </span>}
                      {n.title}
                    </span>
                    <span className="bell-body">{n.body}</span>
                    <span className="bell-when">
                      {n.batch ? n.batch.code : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted bell-empty">No notifications yet.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
