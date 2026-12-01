import { useEffect, useState } from 'react';
import AuthAlert from '../../components/AuthAlert';
import { Link, useNavigate } from 'react-router';
import { useAccountSession } from '../../context/AccountSessionContext';
import { accountDestination } from '../../services/adminUsers';
import { accountError } from '../../services/accountApi';
import { usePreferences } from '../../context/PreferencesContext';
import '../../styles/auth.css';

export default function GoogleAuthComplete() {
  const { language } = usePreferences();
  const navigate = useNavigate();
  const sessionState = useAccountSession();
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    // The backend redirects with an error marker after denial; never display raw URL text.
    const code = new URLSearchParams(window.location.search).get('error');
    if (code !== null) {
      const ar = language === 'ar';
      const messages = {
        denied: [ 'تم إلغاء الدخول باستخدام Google.', 'Google sign-in was cancelled.' ],
        expired: [ 'انتهت صلاحية محاولة الدخول. حاول مجددًا.', 'The sign-in attempt expired. Please try again.' ],
        email: [ 'لم يؤكد Google بريدك الإلكتروني. استخدم حسابًا ببريد موثّق أو سجّل بالبريد الإلكتروني.', 'Google did not confirm your email. Use a verified account or sign in with email.' ],
        locked: [ 'هذا الحساب مقفل مؤقتًا. حاول لاحقًا.', 'This account is temporarily locked. Try again later.' ],
        unavailable: [ 'الدخول باستخدام Google غير متاح حاليًا. استخدم بريدك الإلكتروني.', 'Google sign-in is currently unavailable. Use your email.' ],
      };
      const [arText, enText] = messages[code] || [ 'لم يكتمل الدخول باستخدام Google. حاول مجددًا أو استخدم بريدك الإلكتروني.', 'Google sign-in did not complete. Retry or use your email.' ];
      setError(ar ? arText : enText);
      return;
    }
    sessionState.refresh().then(session => { if (!cancelled) navigate(accountDestination(session), { replace: true }); }).catch(cause => { if (!cancelled) setError(accountError(cause, language)); });
    return () => { cancelled = true; };
  }, [language, navigate, sessionState.refresh]);
  return <main className="container section" dir={language === 'ar' ? 'rtl' : 'ltr'}>
    <h1>{language === 'ar' ? 'الدخول باستخدام Google' : 'Sign in with Google'}</h1>
    {error ? <><AuthAlert>{error}</AuthAlert><Link className="button" to="/login">{language === 'ar' ? 'العودة لتسجيل الدخول' : 'Back to sign in'}</Link></> : <p role="status">{language === 'ar' ? 'جاري التحقق من حسابك…' : 'Verifying your account…'}</p>}
  </main>;
}
