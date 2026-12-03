// Usernames are 3-24 English letters, digits or underscores (matches the backend).
export const validUsername = value => typeof value === 'string' && /^[a-zA-Z0-9_]{3,24}$/.test(value);

// Builds a valid starting username from the email's local part (sameras@gmail.com -> sameras),
// falling back to the name. Sign-up stores the email as the account username, which is not valid here.
export function suggestUsername(email, name) {
  const clean = value => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 24);
  let base = clean(String(email || '').split('@')[0]);
  if (base.length < 3) base = clean(name);
  if (base.length < 3) base = (base + 'user').slice(0, 24);
  return base;
}
