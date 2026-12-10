import type { ReactNode } from 'react';
import { docName, useLang } from '../i18n';
import { HelpButton } from './HelpButton';
import { BrandMark, useBrand, useOptions } from './ui';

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
          <div className="auth-top">
            <LangToggle />
          </div>
          {children}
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
            <h2>
              {panel === 'manage'
                ? T('प्रत्येक विद्यार्थ्याचा प्रवास — एकाच ठिकाणी.', "Every student's progress — in one place.")
                : T('खाते तयार करा, फॉर्म भरा — एकाच पोर्टलवर.', 'Create your account, fill in your form — one portal.')}
            </h2>
            <p>
              {panel === 'manage'
                ? T(
                    'खाते तयार झाले, OTP पडताळला, टप्पे १ व २ भरले, फॉर्म सबमिट झाला — प्रत्येक विद्यार्थी कुठपर्यंत पोहोचला ते पहा आणि थांबलेल्यांशी संपर्क साधा.',
                    'Account created, OTP verified, steps 1 and 2 filled, form submitted — see how far each student got and follow up with those who stopped.',
                  )
                : T(
                    '३ महिन्यांच्या इंटर्नशिप प्लेसमेंट कार्यक्रमासाठी ऑनलाइन नोंदणी: मोबाईल OTP ने खाते पडताळा, तीन टप्प्यांत फॉर्म भरा, कागदपत्रे अपलोड करा आणि आपल्या अर्जाची माहिती कधीही पहा.',
                    'Online registration for the 3 Month Internship Placement Program: verify your account with a mobile OTP, fill in the form in three steps, upload your documents and see your application any time.',
                  )}
            </p>
            <div className="mode-tags">
              <span className="mode-tag mode-off">{T('३ टप्प्यांचा ऑनलाइन फॉर्म', '3-STEP ONLINE FORM')}</span>
              <span className="mode-tag mode-on">{T('मोबाईल OTP पडताळणी', 'MOBILE OTP VERIFIED')}</span>
            </div>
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
