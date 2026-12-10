import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../i18n';
import { AuthLayout } from './AuthLayout';
import { useOptions } from './ui';

/*
 * Student self-registration (Super Admin → Settings → Student self-registration; GET /edp/options → registration_open). While it
 * is closed, students register at their centre, where the centre's staff fill in the form with them and follow it up, and
 * students do not log in either (no login, no forgotten password: StudentLoginGate). Registration is done at the centres: it
 * counts as open only when the API says so, so no "Register" link shows while the options load.
 */
export function useRegistrationOpen(): boolean {
  const options = useOptions();
  return options?.registration_open === true;
}

/* The error code of POST /auth/register while self-registration is closed. */
export const REGISTRATION_CLOSED = 'REGISTRATION_CLOSED';

/* What the Register page shows instead of the form: in Marathi and in English at once, whichever language is chosen. */
export function RegistrationClosedMessage() {
  return (
    <section aria-labelledby="registration-closed-title">
      <h1 id="registration-closed-title">
        <span lang="mr">ऑनलाइन नोंदणी बंद आहे</span>
        <br />
        <span lang="en">Online registration is closed</span>
      </h1>
      <div className="notice info" role="status">
        <p lang="mr" style={{ marginTop: 0 }}>
          विद्यार्थ्यांना आता स्वतः ऑनलाइन खाते तयार करता येत नाही. <b>नोंदणीसाठी कृपया आपल्या केंद्राला भेट द्या.</b> केंद्रातील कर्मचारी
          आपल्यासोबत आपला फॉर्म भरतील. येताना आपली मूळ कागदपत्रे सोबत आणा.
        </p>
        <p lang="en" style={{ marginBottom: 0 }}>
          Students can no longer create an account online. <b>To register, please visit your centre.</b> The centre&apos;s staff will
          fill in your form with you. Please bring your original documents.
        </p>
      </div>
    </section>
  );
}

/* The error code of a student login (and of a session) while self-registration is closed. */
export const LOGIN_CLOSED = 'LOGIN_CLOSED';

/* What the login and password pages show while self-registration is closed: in Marathi and in English at once. */
export function LoginClosedMessage() {
  return (
    <section aria-labelledby="login-closed-title">
      <h1 id="login-closed-title">
        <span lang="mr">विद्यार्थी लॉगिन बंद आहे</span>
        <br />
        <span lang="en">Student login is closed</span>
      </h1>
      <div className="notice info" role="status">
        <p lang="mr" style={{ marginTop: 0 }}>
          आपला फॉर्म आपले केंद्र भरते आणि त्याचा पाठपुरावा करते. <b>आपल्या फॉर्मबद्दल माहितीसाठी कृपया आपल्या केंद्राशी संपर्क साधा.</b>
        </p>
        <p lang="en" style={{ marginBottom: 0 }}>
          Your centre fills in your form and follows it up. <b>For anything about your form, please contact your centre.</b>
        </p>
      </div>
    </section>
  );
}

/* The login and password pages: shown only while self-registration is open (or not known yet). */
export function StudentLoginGate({ children }: { children: ReactNode }) {
  const options = useOptions();
  if (options?.registration_open === false)
    return (
      <AuthLayout wide>
        <LoginClosedMessage />
      </AuthLayout>
    );
  return <>{children}</>;
}

/*
 * "New to the programme? Create an account" under the login form: while self-registration is closed, it says to register at
 * the centre instead of linking to the Register page.
 */
export function NewAccountLine({ prompt, linkText }: { prompt?: string; linkText?: string }) {
  const { T } = useLang();
  const open = useRegistrationOpen();
  if (!open)
    return (
      <p className="center fs13" style={{ margin: 0 }}>
        {T(
          'कार्यक्रमात नवीन आहात? नोंदणीसाठी कृपया आपल्या केंद्राला भेट द्या.',
          'New to the programme? Please visit your centre to register.',
        )}
      </p>
    );
  return (
    <p className="center fs13" style={{ margin: 0 }}>
      {prompt ?? T('कार्यक्रमात नवीन आहात?', 'New to the programme?')} <Link to="/register">{linkText ?? T('खाते तयार करा', 'Create an account')}</Link>
    </p>
  );
}
