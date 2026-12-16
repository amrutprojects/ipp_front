import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { AuthLayout } from '../../components/AuthLayout';
import { Field, Notice, PasswordInput } from '../../components/ui';
import { serverMessage, toFailure, useLang, type Failure } from '../../i18n';
import { usePageTitle } from '../../pageTitles';
import { useManage } from '../../session';
import type { Admin } from '../../types';

interface ManageSession {
  token: string;
  expires_at?: string;
  admin: Admin;
}

export default function ManageLoginPage() {
  const { user, signIn } = useManage();
  usePageTitle();
  const { T } = useLang();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /* Kept as data and turned into text when drawn, so switching language translates what is shown. */
  const [failure, setFailure] = useState<Failure | 'missing' | null>(null);
  const [busy, setBusy] = useState(false);

  /* A signed-in user starts on their first page. */
  if (user) return <Navigate to="/manage/home" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFailure(null);
    if (!email.trim() || !password) return setFailure('missing');
    setBusy(true);
    try {
      const { data } = await api<ManageSession>('/manage/auth/login', { method: 'POST', body: { login: email, password } });
      signIn(data.token, data.admin);
      navigate('/manage/home', { replace: true });
    } catch (err) {
      setFailure(toFailure(err, 'LOGIN_FAILED'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout panel="manage">
      <h1>{T('ट्रॅकिंग पॅनेलमध्ये लॉगिन करा', 'Log in to the tracking panel')}</h1>
      <p className="sub">
        {T(
          '३ महिन्यांच्या इंटर्नशिप प्लेसमेंट कार्यक्रमाच्या टीमसाठी: खाते तयार होण्यापासून फॉर्म सबमिट होईपर्यंत प्रत्येक विद्यार्थ्याचा मागोवा घ्या.',
          'For the 3 Month Internship Placement Program team: track every student from account creation to submission.',
        )}
      </p>
      <form onSubmit={submit} noValidate>
        {failure ? (
          <Notice tone="error">
            {failure === 'missing' ? T('ईमेल आयडी / युजरनेम आणि पासवर्ड आवश्यक आहेत.', 'Email ID or username and password are required.') : serverMessage(T, failure)}
          </Notice>
        ) : null}
        <div className="grid one">
          <Field id="m-email" label={T('ईमेल आयडी किंवा युजरनेम', 'Email ID or username')}>
            {/* The icon is drawn by the wrapper: a browser's autofill clears an input's own background image. */}
            <div className="ic-wrap user">
              <input id="m-email" className="inp inp-icon" type="text" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            </div>
          </Field>
          <Field id="m-password" label={T('पासवर्ड', 'Password')}>
            <PasswordInput id="m-password" value={password} onChange={setPassword} autoComplete="current-password" />
          </Field>
        </div>
        <button className="btn block mt16" type="submit" disabled={busy}>
          {busy ? T('लॉगिन होत आहे…', 'Logging in…') : T('लॉगिन करा', 'Login')}
        </button>
      </form>
      <div className="sep" />
      <p className="disclaim center auth-secure" style={{ margin: 0 }}>
        {T('हे पॅनेल फक्त ३ महिन्यांच्या इंटर्नशिप प्लेसमेंट कार्यक्रमाच्या टीमसाठी आहे.', 'This panel is for the 3 Month Internship Placement Program team only.')}
      </p>
    </AuthLayout>
  );
}
