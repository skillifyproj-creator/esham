import AuthAlert from '../../components/AuthAlert';
import { accountRequest, accountError } from '../../services/accountApi';
import { useAccountSession } from '../../context/AccountSessionContext';
import { accountDestination } from '../../services/adminUsers';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { usePreferences } from '../../context/PreferencesContext';
import RecoveryLayout from './RecoveryLayout';

const RESEND_SECONDS = 60;
const copy = {
  ar: {
    title: 'تأكيد البريد الإلكتروني', intro: 'أرسلنا رمزًا من 6 أرقام إلى بريدك الإلكتروني. أدخله هنا لتفعيل حسابك.',
    fromLogin: 'حسابك لم يُفعَّل بعد. أرسلنا رمز تحقق إلى بريدك الإلكتروني، أدخله هنا لإكمال الدخول.',
    email: 'البريد الإلكتروني', code: 'رمز التحقق', codeHint: 'تحقق من صندوق الوارد أو الرسائل غير المرغوب فيها. الرمز صالح لمدة 10 دقائق تقريبًا.',
    submit: 'تأكيد الحساب', resend: 'إعادة إرسال الرمز', resendIn: s => `يمكنك طلب رمز جديد بعد ${s} ثانية`, resent: 'إذا كان الحساب بحاجة إلى تأكيد، أرسلنا رمزًا جديدًا إلى بريدك.',
    emailError: 'أدخل بريدًا إلكترونيًا صحيحًا.', codeError: 'أدخل الرمز المكوّن من 6 أرقام.',
    locked: 'محاولات خاطئة كثيرة. انتظر بضع دقائق ثم اطلب رمزًا جديدًا.',
  },
  en: {
    title: 'Confirm your email', intro: 'We sent a 6-digit code to your email. Enter it here to activate your account.',
    fromLogin: 'Your account is not activated yet. We sent a verification code to your email; enter it here to finish signing in.',
    email: 'Email address', code: 'Verification code', codeHint: 'Check your inbox or spam folder. The code is valid for about 10 minutes.',
    submit: 'Confirm account', resend: 'Resend code', resendIn: s => `You can request a new code in ${s}s`, resent: 'If the account needs confirming, we sent a new code to your email.',
    emailError: 'Enter a valid email address.', codeError: 'Enter the 6-digit code.',
    locked: 'Too many wrong attempts. Wait a few minutes, then request a new code.',
  },
};

export default function VerifyEmailPage() {
  const { language } = usePreferences();
  const t = copy[language] || copy.ar;
  const location = useLocation();
  const navigate = useNavigate();
  const sessionState = useAccountSession();
  const [email, setEmail] = useState(location.state?.email || '');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [status, setStatus] = useState('');
  const [wait, setWait] = useState(location.state?.email ? RESEND_SECONDS : 0);
  const codeInput = useRef(null);
  const emailInput = useRef(null);

  useEffect(() => { (location.state?.email ? codeInput : emailInput).current?.focus(); }, [location.state?.email]);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function submit(event) {
    event.preventDefault();
    const next = {};
    if (!validEmail) next.email = true;
    if (!/^\d{6}$/.test(code)) next.code = true;
    setErrors(next);
    if (next.email) { emailInput.current?.focus(); return; }
    if (next.code) { codeInput.current?.focus(); return; }
    if (busy) return;
    setBusy(true); setRequestError(''); setStatus('');
    try {
      await accountRequest('/auth/verify-email', { email: email.trim(), code });
      const session = await sessionState.refresh();
      navigate(accountDestination(session));
    } catch (error) {
      // 429 here means the account was locked after repeated wrong codes (or the rate limit).
      setRequestError(error?.status === 429 ? t.locked : accountError(error, language));
      setCode(''); codeInput.current?.focus();
    } finally { setBusy(false); }
  }

  async function resend() {
    if (!validEmail) { setErrors(current => ({ ...current, email: true })); emailInput.current?.focus(); return; }
    if (wait > 0 || busy) return;
    setRequestError(''); setStatus('');
    try { await accountRequest('/auth/resend-verification', { email: email.trim() }); setStatus(t.resent); setWait(RESEND_SECONDS); }
    catch (error) { setRequestError(accountError(error, language)); }
  }

  return <RecoveryLayout title={t.title} intro={location.state?.fromLogin ? t.fromLogin : t.intro}>
    <form onSubmit={submit} noValidate>
      <div className="auth-field">
        <label htmlFor="verify-email">{t.email}</label>
        <div className={`auth-input-wrap${errors.email ? ' has-error' : ''}`}>
          <input ref={emailInput} id="verify-email" name="email" type="email" dir="ltr" autoComplete="email" placeholder="name@example.com" value={email}
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'verify-email-error' : undefined}
            onChange={event => { setEmail(event.target.value); setErrors(current => ({ ...current, email: false })); setRequestError(''); }} />
        </div>
        {errors.email && <p className="auth-error" id="verify-email-error">{t.emailError}</p>}
      </div>
      <div className="auth-field">
        <label htmlFor="verify-code">{t.code}</label>
        <div className={`auth-input-wrap${errors.code ? ' has-error' : ''}`}>
          <input ref={codeInput} id="verify-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} placeholder="000000"
            style={{ letterSpacing: '0.5em', textAlign: 'center', fontSize: '1.25rem' }} value={code}
            aria-invalid={Boolean(errors.code)} aria-describedby={errors.code ? 'verify-code-error' : 'verify-code-hint'}
            onChange={event => { setCode(event.target.value.replace(/\D/g, '').slice(0, 6)); setErrors(current => ({ ...current, code: false })); setRequestError(''); }} />
        </div>
        {errors.code ? <p className="auth-error" id="verify-code-error">{t.codeError}</p> : <small id="verify-code-hint">{t.codeHint}</small>}
      </div>
      {requestError && <AuthAlert>{requestError}</AuthAlert>}
      <button className="auth-submit" type="submit" disabled={busy} aria-busy={busy}>{t.submit}<span aria-hidden="true">{language === 'ar' ? '←' : '→'}</span></button>
      <p className="auth-existing" style={{ marginTop: '1rem', textAlign: 'center' }}>
        {wait > 0 ? <span>{t.resendIn(wait)}</span> : <button type="button" className="auth-link-button" onClick={resend} style={{ background: 'none', border: 0, padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', fontWeight: 700 }}>{t.resend}</button>}
      </p>
      {status && <p className="auth-status" role="status">{status}</p>}
    </form>
  </RecoveryLayout>;
}
