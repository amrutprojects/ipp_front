import type { ReactNode } from 'react';
import { docName, useLang } from '../i18n';
import { HelpButton } from './HelpButton';
import { BrandMark, useBrand, useOptions } from './ui';

/* The staff sign-in's panel: what the tracking panel is for, one line each (icons are decoration). */
const PANEL_FEATURES: { icon: ReactNode; mr: [string, string]; en: [string, string] }[] = [
  {
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
    mr: ['विद्यार्थ्यांचा मागोवा', 'केंद्रातील नोंदीपासून फॉर्म सबमिट होईपर्यंत प्रत्येक फॉर्म.'],
    en: ['Student tracking', "Every form, from the centre's entry to submission."],
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    ),
    mr: ['अधिकाऱ्यांची मंजुरी', 'विभागीय अधिकारी → COEP → मुख्य कार्यालय, क्रमाने.'],
    en: ['Officer approvals', 'Divisional Officer → COEP → Head Office, in order.'],
  },
  {
    icon: (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
    mr: ['बॅच व अहवाल', 'बॅच, अंतिम मंजुरी आणि Excel अहवाल.'],
    en: ['Batches & reports', 'Batches, final approvals and Excel exports.'],
  },
];

/*
 * The sign-in screens' frame, in the AMRUT admin panel's sign-in design: the programme on a warm panel at the left
 * (headline, documents to keep ready), the form on white at the right with the मराठी / English toggle.
 * The form comes first in the page (screen readers and phones reach it first); CSS puts the panel on the left on wide
 * screens. Each page's own title is the h1. `panel` = 'student' for the portal, 'manage' for the tracking panel.
 */
export function AuthLayout({ children, wide, panel = 'student' }: { children: ReactNode; wide?: boolean; panel?: 'student' | 'manage' }) {
  const { lang, T } = useLang();
  const options = useOptions();
  /* Tolerates a partial response: the panel is informational and must never break the form beside it. */
  const docs = options?.document_types ?? [];
  const brand = useBrand();
  /* While self-registration is closed, students register at their centre: the panel says so instead of offering a sign-up. */
  const atCentre = options?.registration_open === false;

  return (
    <div className="auth">
      <main className="auth-r">
        {/* Phones show the form before the programme panel, so the programme is named above the form. */}
        <div className="auth-mobile-brand" aria-hidden="true">
          <BrandMark logo={brand.logos.left} />
          <div>
            <b>{brand.title}</b>
            <span>{brand.byline}</span>
          </div>
          <BrandMark logo={brand.logos.right} side="right" />
        </div>
        <div className={wide ? 'auth-box wide' : 'auth-box'}>
          <div className="auth-card">
            <div className="auth-top">
              <span className="auth-badge">
                {panel === 'manage' ? T('कर्मचारी लॉगिन', 'Staff sign-in') : T('विद्यार्थी पोर्टल', 'Student portal')}
              </span>
              <LangToggle />
            </div>
            {children}
          </div>
        </div>
      </main>

      <aside className="auth-l" aria-label={T('कार्यक्रमाची माहिती', 'About the programme')}>
        <div className="auth-brand">
          <BrandMark logo={brand.logos.left} />
          <div>
            <b>{brand.title}</b>
            <span>{brand.byline}</span>
          </div>
          <BrandMark logo={brand.logos.right} side="right" />
        </div>

        <div className="auth-main">
          <div className="auth-hero">
            <p className="auth-eyebrow">
              {panel === 'manage'
                ? T('ट्रॅकिंग व मंजुरी पॅनेल', 'Tracking & approvals panel')
                : atCentre
                  ? T('केंद्रावर नोंदणी', 'Registration at your centre')
                  : T('ऑनलाइन नोंदणी', 'Online registration')}
            </p>
            <h2>
              {panel === 'manage'
                ? T('प्रत्येक विद्यार्थ्याचा प्रवास — एकाच ठिकाणी.', "Every student's progress — in one place.")
                : atCentre
                  ? T('आपल्या प्रशिक्षण केंद्रावर नोंदणी करा.', 'Register at your training centre.')
                  : T('खाते तयार करा, फॉर्म भरा — एकाच पोर्टलवर.', 'Create your account, fill in your form — one portal.')}
            </h2>
            <p>
              {panel === 'manage'
                ? T(
                    'केंद्रे, अधिकारी आणि कार्यक्रम टीम — प्रत्येक विद्यार्थी कुठपर्यंत पोहोचला ते पहा, फॉर्म मंजूर करा आणि बॅच व्यवस्थापित करा.',
                    'For centres, officers and the programme team — see how far each student got, approve forms and manage batches.',
                  )
                : atCentre
                  ? T(
                      '३ महिन्यांच्या इंटर्नशिप प्लेसमेंट कार्यक्रमाची नोंदणी प्रशिक्षण केंद्रावर होते: केंद्र आपला फॉर्म भरते, कागदपत्रे अपलोड करते आणि मंजुरीसाठी पाठवते. केंद्रावर जाताना खालील कागदपत्रे सोबत ठेवा.',
                      'Registration for the 3 Month Internship Placement Program is done at the training centres: the centre fills in your form, uploads your documents and sends it for approval. Take the documents below with you to the centre.',
                    )
                  : T(
                    '३ महिन्यांच्या इंटर्नशिप प्लेसमेंट कार्यक्रमासाठी ऑनलाइन नोंदणी: मोबाईल OTP ने खाते पडताळा, तीन टप्प्यांत फॉर्म भरा, कागदपत्रे अपलोड करा आणि आपल्या अर्जाची माहिती कधीही पहा.',
                    'Online registration for the 3 Month Internship Placement Program: verify your account with a mobile OTP, fill in the form in three steps, upload your documents and see your application any time.',
                  )}
            </p>
            {panel === 'manage' ? (
              <ul className="auth-features">
                {PANEL_FEATURES.map((f) => (
                  <li key={f.en[0]}>
                    <span className="auth-feature-icon">{f.icon}</span>
                    <span>
                      <b>{T(f.mr[0], f.en[0])}</b>
                      <span>{T(f.mr[1], f.en[1])}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mode-tags">
                {atCentre ? (
                  <>
                    <span className="mode-tag mode-off">{T('केंद्रावर भरलेला फॉर्म', 'FORM FILLED AT THE CENTRE')}</span>
                    <span className="mode-tag mode-on">{T('केंद्राकडून कागदपत्र पडताळणी', 'DOCUMENTS VERIFIED BY THE CENTRE')}</span>
                  </>
                ) : (
                  <>
                    <span className="mode-tag mode-off">{T('३ टप्प्यांचा ऑनलाइन फॉर्म', '3-STEP ONLINE FORM')}</span>
                    <span className="mode-tag mode-on">{T('मोबाईल OTP पडताळणी', 'MOBILE OTP VERIFIED')}</span>
                  </>
                )}
              </div>
            )}
          </div>

          {panel === 'student' && docs.length ? (
            <section className="auth-docs" aria-labelledby="auth-docs-title">
              <h3 id="auth-docs-title">{T('ही कागदपत्रे तयार ठेवा', 'Keep these documents ready')}</h3>
              <ul className="doc-chips">
                {docs.map((d) => (
                  <li key={d.code} className={d.is_mandatory ? '' : 'opt'}>
                    {docName(d, lang)}
                    {d.is_mandatory ? <span aria-hidden="true"> *</span> : null}
                    {d.is_mandatory ? null : <span className="sr-only"> ({T('लागू असल्यास', 'if applicable')})</span>}
                  </li>
                ))}
              </ul>
              <p>
                {T(
                  '* आवश्यक; ठिपक्यांची किनार = लागू असल्यास. PDF, JPG, JPEG किंवा PNG स्वरूपातील स्कॅन प्रती, प्रत्येकी ५ MB पर्यंत.',
                  '* Mandatory; dashed outline = if applicable. Scanned copies in PDF, JPG, JPEG or PNG format, each up to 5 MB.',
                )}
              </p>
            </section>
          ) : null}
        </div>

        <div className="auth-foot">
          © {new Date().getFullYear()} {brand.title}
          {brand.byline ? ` · ${brand.byline}` : ''}
        </div>
      </aside>

      {/* Whom to contact, on every screen a student sees before signing in (no centre known yet: every centre's details); set in the tracking panel, which does not need it itself. */}
      {panel === 'student' ? <HelpButton allCentres /> : null}
    </div>
  );
}

export function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <div className="lang-toggle" role="group" aria-label="Language / भाषा">
      <button type="button" className={lang === 'mr' ? 'on' : ''} aria-pressed={lang === 'mr'} onClick={() => setLang('mr')} lang="mr">
        मराठी
      </button>
      <button type="button" className={lang === 'en' ? 'on' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')} lang="en">
        English
      </button>
    </div>
  );
}
