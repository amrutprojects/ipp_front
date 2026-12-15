import { useEffect, useState } from 'react';
import { api, ApiError } from '../../api';
import { Field, fmtDate, Notice } from '../../components/ui';
import { useIsSuper } from '../../session';
import type { ApplyNowSetting } from '../../types';

/*
 * The website's Apply Now button (Settings, the Super Admin's only): on or off, and the form it opens (GET / PUT
 * /manage/settings/apply-now). The website shows it in its header and mobile menu while it is on, opening the address saved
 * last in a new tab. The address is kept when the button is switched off.
 */

export const APPLY_MAX = 2000;
export const URL_TEXT = 'Enter a full address starting with https://, e.g. https://forms.gle/…';
export const URL_NEEDED = 'Enter the address of the form to switch the button on';

/* The API's rule: a full https:// address with a host that has a dot, no user name or password and no spaces. */
export const isApplyAddress = (v: string): boolean => {
  if (!v || /\s/.test(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.hostname.includes('.') && !u.hostname.endsWith('.') && !u.username && !u.password;
  } catch {
    return false;
  }
};

/* What is wrong with the address, '' when it may be saved. */
export const applyUrlIssue = (enabled: boolean, url: string): string => {
  const v = url.trim();
  if (!v) return enabled ? URL_NEEDED : '';
  if (v.length > APPLY_MAX) return `The address must be at most ${APPLY_MAX} characters`;
  return isApplyAddress(v) ? '' : URL_TEXT;
};

export function ApplyNowSettings() {
  const isSuper = useIsSuper();
  /* null while loading; 'none' = an API without this setting (the card is not shown). */
  const [saved, setSaved] = useState<ApplyNowSetting | 'none' | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [url, setUrl] = useState('');
  const [loadError, setLoadError] = useState('');
  const [urlError, setUrlError] = useState('');
  const [failure, setFailure] = useState('');
  const [flash, setFlash] = useState('');
  const [busy, setBusy] = useState(false);

  const take = (s: ApplyNowSetting) => {
    setSaved(s);
    setEnabled(s.enabled);
    setUrl(s.url ?? '');
  };

  useEffect(() => {
    if (!isSuper) return;
    let live = true;
    api<ApplyNowSetting>('/manage/settings/apply-now', { realm: 'manage' })
      .then((r) => live && take(r.data))
      .catch((e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 404) setSaved('none');
        else setLoadError(e instanceof Error && e.message ? e.message : 'Could not load the Apply Now button');
      });
    return () => {
      live = false;
    };
  }, [isSuper]);

  if (!isSuper || saved === 'none') return null;

  const edited = () => {
    setFlash('');
    setFailure('');
  };

  const save = async () => {
    if (busy) return;
    const issue = applyUrlIssue(enabled, url);
    setUrlError(issue);
    setFlash('');
    if (issue) {
      setFailure('Please correct the highlighted field.');
      return;
    }
    setBusy(true);
    setFailure('');
    try {
      const res = await api<ApplyNowSetting>('/manage/settings/apply-now', {
        method: 'PUT',
        realm: 'manage',
        body: { enabled, url: url.trim() },
      });
      take(res.data);
      setFlash(res.data.enabled ? 'Saved: the Apply Now button is shown on the website.' : 'Saved: the Apply Now button is hidden.');
    } catch (err) {
      if (err instanceof ApiError) {
        const fields = err.fields();
        if (fields.url) setUrlError(fields.url);
        setFailure(err.status === 422 && fields.url ? 'Please correct the highlighted field.' : err.message);
      } else setFailure('Could not save the Apply Now button');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="apply-now-title">
      <h2 id="apply-now-title">Apply Now button (website)</h2>
      <p className="sub">
        On: the website shows an Apply Now button in its header and mobile menu, which opens this form in a new tab. Off: there
        is no button; the address is kept. A change shows on the website within about a minute.
      </p>
      {loadError ? <Notice tone="error">{loadError}</Notice> : null}
      {!saved && !loadError ? <div className="loading">Loading…</div> : null}
      {saved ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div aria-live="polite">{flash ? <Notice tone="ok">{flash}</Notice> : null}</div>
          {failure ? <Notice tone="error">{failure}</Notice> : null}
          <div className="oa-chain-row">
            <b>Show the Apply Now button</b>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Show the Apply Now button"
              className={enabled ? 'switch on' : 'switch'}
              disabled={busy}
              onClick={() => {
                setEnabled(!enabled);
                if (urlError) setUrlError('');
                edited();
              }}
            >
              <span className="switch-track" aria-hidden="true" />
              {enabled ? 'On' : 'Off'}
            </button>
          </div>
          <Field
            id="apply-now-url"
            label="Form address (Google Form or any https:// page)"
            error={urlError}
            required={enabled}
            hint="For example https://forms.gle/… or https://docs.google.com/forms/…"
          >
            <input
              id="apply-now-url"
              className="inp"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={APPLY_MAX}
              placeholder="https://forms.gle/…"
              value={url}
              disabled={busy}
              onChange={(e) => {
                setUrl(e.target.value);
                if (urlError) setUrlError('');
                edited();
              }}
              aria-invalid={!!urlError || undefined}
            />
          </Field>
          {saved.enabled && saved.url ? (
            <p className="hint">
              On the website now:{' '}
              <a href={saved.url} target="_blank" rel="noopener noreferrer">
                {saved.url}
              </a>
            </p>
          ) : (
            <p className="hint">Not shown on the website now.</p>
          )}
          {saved.updated_at ? (
            <p className="muted fs12">
              Last changed{saved.updated_by ? ` by ${saved.updated_by}` : ''}, {fmtDate(saved.updated_at)}.
            </p>
          ) : null}
          <div className="actions">
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
