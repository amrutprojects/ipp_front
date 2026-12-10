import { Link } from 'react-router-dom';
import { useLang } from '../i18n';
import { useOptions } from './ui';

/*
 * Student self-registration (Super Admin → Settings → Student self-registration; GET /edp/options → registration_open). While it
 * is closed, students register at their centre, where the centre's staff fill in the form with them; logging in, a forgotten
 * password and the forms of accounts made earlier keep working. Until the options are known (or when the API does not say)
 * registration counts as open: the server refuses a sign-up anyway once it is closed (403 REGISTRATION_CLOSED).
 */
export function useRegistrationOpen(): boolean {
  const options = useOptions();
  return options?.registration_open !== false;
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
      <p className="center fs13 mt16" style={{ marginBottom: 0 }}>
        <span lang="mr">आधीच खाते आहे?</span> / <span lang="en">Already have an account?</span>{' '}
        <Link to="/login">
          <span lang="mr">लॉगिन करा</span> / <span lang="en">Login</span>
        </Link>
      </p>
    </section>
  );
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
