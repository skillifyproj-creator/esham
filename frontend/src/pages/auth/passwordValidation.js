// Mirrors the backend PasswordPolicy: 8+ characters with an uppercase letter,
// a lowercase letter, a number and a symbol (spaces do not count as symbols).
export function passwordRequirements(value) {
  return {
    length: Array.from(value).length >= 8,
    upper: /\p{Lu}/u.test(value),
    lower: /\p{Ll}/u.test(value),
    number: /\p{Nd}/u.test(value),
    symbol: /[^\p{L}\p{Nd}\s]/u.test(value),
  };
}
export function passwordMeetsPolicy(value) {
  return Object.values(passwordRequirements(value)).every(Boolean);
}
export function passwordStrength(value) {
  if (!passwordMeetsPolicy(value)) return 1;
  return Array.from(value).length >= 12 ? 3 : 2;
}
export const passwordRuleLabels = {
  ar: { length: '8 أحرف على الأقل', upper: 'حرف كبير (A-Z)', lower: 'حرف صغير (a-z)', number: 'رقم (0-9)', symbol: 'رمز مثل ! @ # $' },
  en: { length: 'At least 8 characters', upper: 'An uppercase letter (A-Z)', lower: 'A lowercase letter (a-z)', number: 'A number (0-9)', symbol: 'A symbol such as ! @ # $' },
};
export const passwordPolicyMessage = {
  ar: 'كلمة المرور لا تستوفي كل الشروط: 8 أحرف على الأقل، وحرف كبير، وحرف صغير، ورقم، ورمز.',
  en: 'The password does not meet every rule: at least 8 characters, an uppercase letter, a lowercase letter, a number and a symbol.',
};
