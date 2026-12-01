import { Link } from 'react-router';
import { usePreferences } from '../../context/PreferencesContext';

// Shown by account-gated areas until the server session is authenticated.
// Only a real 'loading' state shows the checking message; unconfigured or failed
// sessions explain the problem instead of waiting forever.
export default function AccountGateStatus({ account }) {
  const { language } = usePreferences();
  const ar = language === 'ar';
  if (account.status === 'loading')
    return <p role="status">{ar ? 'جارٍ التحقق من الحساب…' : 'Checking account…'}</p>;
  const message = account.status === 'unconfigured'
    ? (ar ? 'خدمة الحسابات غير متاحة حاليًا.' : 'The account service is currently unavailable.')
    : (ar ? 'تعذّر الاتصال بخدمة الحسابات. حاول مجددًا.' : 'Unable to reach the account service. Please try again.');
  return (
    <main className="section container empty-state">
      <p role={account.status === 'unconfigured' ? 'status' : 'alert'}>{message}</p>
      <div className="account-actions">
        {account.status !== 'unconfigured' && <button className="button" onClick={() => account.refresh?.().catch(() => {})}>{ar ? 'إعادة المحاولة' : 'Try again'}</button>}
        <Link className="button button-outline" to="/login">{ar ? 'تسجيل الدخول' : 'Sign in'}</Link>
      </div>
    </main>
  );
}
