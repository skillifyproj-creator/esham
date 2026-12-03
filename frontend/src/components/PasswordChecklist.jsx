import { passwordRequirements, passwordRuleLabels } from '../pages/auth/passwordValidation';
import '../styles/password-checklist.css';

// Live list of the password rules; each rule turns green with a check mark once met.
export default function PasswordChecklist({ value, language, id }) {
  const labels = passwordRuleLabels[language] || passwordRuleLabels.ar;
  const rules = passwordRequirements(value || '');
  return <ul className="password-checklist" id={id} aria-live="polite">
    {Object.entries(rules).map(([rule, met]) => <li key={rule} className={met ? 'met' : ''}>
      <span aria-hidden="true">{met ? '✓' : '○'}</span>{labels[rule]}
      <span className="visually-hidden">{met ? (language === 'en' ? ' (done)' : ' (متحقق)') : (language === 'en' ? ' (missing)' : ' (غير متحقق)')}</span>
    </li>)}
  </ul>;
}
