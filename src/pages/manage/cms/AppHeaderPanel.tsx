import { useEffect, useState } from 'react';
import { api, ApiError } from '../../../api';
import { logoSrc, showAppHeader, type HeaderLogo } from '../../../appHeader';
import { Field, fmtDate, Notice } from '../../../components/ui';
import { messageOf } from '../masters/shared';
import type { LandingDoc } from './cmsTypes';
import LogoCard, { FAVICON, type LogoSlotText } from './LogoCard';

type Logo = LandingDoc['logo'];
interface Texts {
  title: string;
  byline_en: string;
  byline_mr: string;
}
interface Saved extends Texts {
  defaults: Texts;
  logos: { left: Logo; right: Logo };
  favicon: Logo;
  updated_at: string | null;
  updated_by: string | null;
}

const slot = (side: 'left' | 'right'): LogoSlotText => ({
  id: `app-logo-${side}`,
  endpoint: `/manage/cms/logos/app_${side}`,
  legend: side === 'left' ? 'Logo on the left' : 'Logo on the right',
  alt: `Current logo on the ${side} of the title`,
  empty:
    side === 'left'
      ? 'No logo of its own: the Sumago Infotech logo is shown.'
      : 'No logo: nothing is shown on the right of the title.',
  saved: `Logo on the ${side} saved: every page shows it at once.`,
  removed: side === 'left' ? 'Logo on the left removed: the Sumago Infotech logo is shown again.' : 'Logo on the right removed.',
  removeNote:
    side === 'left'
      ? 'The header shows the Sumago Infotech logo instead. You can upload a logo again at any time.'
      : 'The header shows no logo on the right. You can upload one again at any time.',
});
const LEFT = slot('left');
const RIGHT = slot('right');

const shown = (l: Logo): HeaderLogo | null => (l ? { path: l.path, version: l.version } : null);
const toPublic = (s: Saved) => ({
  title: s.title,
  byline_en: s.byline_en,
  byline_mr: s.byline_mr,
  logos: { left: shown(s.logos.left), right: shown(s.logos.right) },
  favicon: shown(s.favicon),
});

/*
 * Manage → CMS → Signed-in header: the header of the panel and of the student portal (title, the line under it in English and
 * Marathi, a logo on each side of the title). The texts are saved with their own button; a logo is uploaded or removed at
 * once. Every page of this browser shows a change at once, other browsers when they next open a page.
 */
export default function AppHeaderPanel({ canEdit }: { canEdit: boolean }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [form, setForm] = useState<Texts>({
    title: '',
    byline_en: '',
    byline_mr: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState('');
  const [failure, setFailure] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api<Saved>('/manage/cms/app-header', { realm: 'manage' })
      .then((r) => {
        if (!live) return;
        setSaved(r.data);
        setForm({
          title: r.data.title,
          byline_en: r.data.byline_en,
          byline_mr: r.data.byline_mr,
        });
      })
      .catch((e) => live && setLoadError(messageOf(e, 'Could not load the header')));
    return () => {
      live = false;
    };
  }, []);

  if (loadError) return <Notice tone="error">{loadError}</Notice>;
  if (!saved) return <div className="loading">Loading…</div>;

  const dirty = form.title !== saved.title || form.byline_en !== saved.byline_en || form.byline_mr !== saved.byline_mr;
  const show = (next: Saved, message: string) => {
    setSaved(next);
    showAppHeader(toPublic(next));
    setDone(message);
    setFailure('');
  };
  const save = async () => {
    setBusy(true);
    setErrors({});
    setFailure('');
    setDone('');
    try {
      const r = await api<Saved>('/manage/cms/app-header', {
        method: 'PUT',
        realm: 'manage',
        body: form,
      });
      setForm({
        title: r.data.title,
        byline_en: r.data.byline_en,
        byline_mr: r.data.byline_mr,
      });
      show({ ...saved, ...r.data }, 'Header saved: every page shows it at once.');
    } catch (e) {
      if (e instanceof ApiError) setErrors(e.fields());
      setFailure(messageOf(e, 'Could not save the header'));
    } finally {
      setBusy(false);
    }
  };
  const text = (key: keyof Texts, label: string, max: number, hint?: string) => (
    <Field id={`app-header-${key}`} label={label} error={errors[key]} hint={hint} required={key === 'title'}>
      <input
        id={`app-header-${key}`}
        className="inp"
        maxLength={max}
        value={form[key]}
        disabled={!canEdit || busy}
        aria-invalid={errors[key] ? true : undefined}
        onChange={(e) => {
          setDone('');
          setForm({ ...form, [key]: e.target.value });
        }}
      />
    </Field>
  );
  const logo = (side: 'left' | 'right') => {
    const l = saved.logos[side];
    return l ? <img src={logoSrc(l)} alt="" /> : side === 'left' ? <img src="/sumago-logo.svg" alt="" /> : null;
  };

  return (
    <>
      {failure ? <Notice tone="error">{failure}</Notice> : null}
      {done ? <Notice tone="ok">{done}</Notice> : null}

      <div className="app-header-preview" aria-label="Preview of the header" role="img">
        <span className="brand-mark custom">{logo('left')}</span>
        <div className="brand">
          <b>{form.title || saved.defaults.title}</b>
          <span>{form.byline_en}</span>
        </div>
        {saved.logos.right ? <span className="brand-mark custom">{logo('right')}</span> : null}
      </div>

      <div className="grid cms-grid" style={{ margin: '14px 0' }}>
        <LogoCard
          logo={saved.logos.left}
          canEdit={canEdit}
          slot={LEFT}
          onChange={(l, message) => show({ ...saved, logos: { ...saved.logos, left: l } }, message)}
        />
        <LogoCard
          logo={saved.logos.right}
          canEdit={canEdit}
          slot={RIGHT}
          onChange={(l, message) => show({ ...saved, logos: { ...saved.logos, right: l } }, message)}
        />
        <LogoCard logo={saved.favicon ?? null} canEdit={canEdit} slot={FAVICON} onChange={(l, message) => show({ ...saved, favicon: l }, message)} />
      </div>

      <div className="grid">
        {text('title', 'Title', 80)}
        {text(
          'byline_en',
          'Line under the title (English)',
          120,
          'For example: by Sumago Infotech Pvt. Ltd. Leave empty to show no line.',
        )}
        {text('byline_mr', 'Line under the title (Marathi)', 120, 'Shown when the page is in Marathi; empty = the English line.')}
      </div>

      {canEdit ? (
        <div className="row" style={{ gap: 8, marginTop: 12 }}>
          <span className="hint">
            {saved.updated_at
              ? `Saved ${fmtDate(saved.updated_at)}${saved.updated_by ? ` by ${saved.updated_by}` : ''}`
              : 'Not saved yet: the built-in texts are shown'}
          </span>
          <span className="spacer" />
          <button
            type="button"
            className="btn ghost sm"
            disabled={busy}
            onClick={() => {
              setDone('');
              setForm({ ...saved.defaults });
            }}
          >
            Built-in texts
          </button>
          <button type="button" className="btn sm" disabled={!dirty || busy || !form.title.trim()} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save header'}
          </button>
        </div>
      ) : null}
    </>
  );
}
