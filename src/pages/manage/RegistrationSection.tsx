import { useEffect, useState } from 'react';
import { api } from '../../api';
import { Notice } from '../../components/ui';

/* GET / PUT /manage/settings/registration (the Super Admin's). */
export interface RegistrationSetting {
  open: boolean;
}

/*
 * Settings → Student self-registration (Super Admin only): whether students may create their own account on the portal. Off,
 * the portal's Register page asks them to visit their centre, where a panel user with "Fill a new form (at the centre)" fills
 * the form with them; logging in and the forms of accounts made earlier keep working.
 */
export default function RegistrationSection() {
  const [open, setOpen] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState('');
  const [failure, setFailure] = useState('');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api<RegistrationSetting>('/manage/settings/registration', { realm: 'manage' })
      .then((r) => live && setOpen(!!r.data?.open))
      .catch((e: Error) => live && setLoadError(e.message || 'Could not load the setting'));
    return () => {
      live = false;
    };
  }, []);

  const change = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    setFailure('');
    setFlash('');
    try {
      const res = await api<RegistrationSetting>('/manage/settings/registration', { method: 'PUT', realm: 'manage', body: { open: next } });
      const now = typeof res.data?.open === 'boolean' ? res.data.open : next;
      setOpen(now);
      setFlash(now ? 'Student self-registration is on: students can create their own account.' : 'Student self-registration is off: students register at their centre.');
    } catch (e) {
      setFailure(e instanceof Error && e.message ? e.message : 'Could not change the setting');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="registration-title">
      <h2 id="registration-title">Student self-registration</h2>
      <p className="sub">
        Whether students can create their own account on the portal and log in to it. When it is off, the Register and Login
        pages ask them to visit their centre, where the centre fills in their form (New student in Student tracking), or
        continues the form of a student who registered earlier (Continue in Student tracking).
      </p>
      {loadError ? <Notice tone="error">{loadError}</Notice> : null}
      {open === null && !loadError ? <div className="loading">Loading…</div> : null}
      {open !== null ? (
        <>
          {flash ? <Notice tone="ok">{flash}</Notice> : null}
          {failure ? <Notice tone="error">{failure}</Notice> : null}
          <label className="check">
            <input
              type="checkbox"
              role="switch"
              aria-checked={open}
              checked={open}
              disabled={busy}
              onChange={(e) => void change(e.target.checked)}
            />
            <span>Students can register themselves on the portal</span>
          </label>
          <p className="hint">{busy ? 'Saving…' : open ? 'On: the Register page is open.' : 'Off: students register at their centre.'}</p>
        </>
      ) : null}
    </section>
  );
}
