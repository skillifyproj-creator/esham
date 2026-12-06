// Cookie sessions keep credentials out of browser storage. Endpoint contract: docs/backend-contract.md.
export const apiBase = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');
export class AccountApiError extends Error {
  constructor(code, status = 0) { super(code); this.code = code; this.status = status; }
}
let interactiveQueue=Promise.resolve();
export function accountRequest(path,body,options={}) {
  const method=options.method||'POST';
  // Bind profile intent to the caller's verified session, never another tab's cache.
  if((path==='/me'||path==='/me/role')&&method==='PATCH'&&!options.headers?.['X-Esham-Account-Id'])
    return Promise.reject(new AccountApiError('unauthorized',401));
  const interactive=method!=='GET'&&['/auth/login','/auth/logout','/auth/register','/me','/me/role','/me/password','/me/sessions/revoke-all','/auth/reset-password','/auth/verify-email'].includes(path);
  const run=()=>performAccountRequest(path,body,options);
  if(!interactive)return run();
  const request=interactiveQueue.then(run,run);interactiveQueue=request.catch(()=>{});return request;
}
async function performAccountRequest(path, body, { method = 'POST', base = apiBase, fetcher = fetch, timeout = 15000, headers = {} } = {}) {
  if (!base) throw new AccountApiError('unconfigured');
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(`${base}${path}`, { method, credentials: 'include', signal: controller.signal, headers: { ...headers, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!response.ok) {
      // Specific server codes (email verification) take precedence over the generic status mapping.
      let problem;
      try { problem = await response.clone().json(); } catch { problem = undefined; }
      const specific = serverReason(path, response.status, problem);
      throw new AccountApiError(specific || (response.status === 401 ? 'unauthorized' : response.status === 403 ? 'forbidden' : response.status === 429 ? 'rate-limit' : 'request'), response.status);
    }
    // 202/204 (e.g. resend-verification) carry no body.
    if (response.status === 202 || response.status === 204) return null;
    try { return await response.json(); } catch { throw new AccountApiError('response'); }
  } catch (error) {
    if (error instanceof AccountApiError) throw error;
    throw new AccountApiError(error.name === 'AbortError' ? 'timeout' : 'network');
  } finally { clearTimeout(timer); }
}
// Turns the server's problem details into a specific, user-facing reason code.
export function serverReason(path, status, problem) {
  const byCode = { email_unconfirmed: 'email-unconfirmed', invalid_verification_code: 'invalid-code' }[problem?.code];
  if (byCode) return byCode;
  const text = [problem?.title, ...Object.values(problem?.errors || {}).flat()].filter(value => typeof value === 'string').join(' ').toLowerCase();
  if (status === 409 && text.includes('email')) return 'email-exists';
  if (status === 409 && text.includes('username')) return 'username-exists';
  if (status === 401 && path === '/auth/login') return 'invalid-credentials';
  if (status === 429 && path === '/auth/login') return 'login-locked';
  if (status === 400 && text.includes('password')) return 'weak-password';
  if (status === 400 && text.includes('email')) return 'invalid-email';
  if (status === 400 && text.includes('name')) return 'invalid-name';
  return undefined;
}
export function accountError(error, language) {
  const messages = {
    forbidden: ['لا يسمح دور حسابك بهذا التغيير. حدّث جلستك أو أكمل إعداد الحساب.', 'Your account role does not allow this change. Refresh your session or complete account setup.'],
    unconfigured: ['خدمة الحسابات غير متاحة حاليًا.', 'The account service is currently unavailable.'],
    unauthorized: ['تعذّر التحقق من الحساب أو انتهت الجلسة. راجع بياناتك وسجّل الدخول.', 'Account verification failed or your session expired. Check your details and sign in.'],
    'rate-limit': ['طلبات كثيرة. انتظر قليلًا ثم حاول مجددًا.', 'Too many requests. Please wait and try again.'],
    timeout: ['انتهت مهلة الاتصال. حاول مجددًا.', 'The request timed out. Try again.'],
    network: ['تعذّر الاتصال بالخادم. تحقق من اتصالك وحاول مجددًا.', 'Unable to reach the server. Check your connection and retry.'],
    response: ['استجابة الخادم غير مكتملة. حاول مجددًا.', 'The server returned an incomplete response. Try again.'],
    request: ['تعذّر تنفيذ الطلب. راجع البيانات وحاول مجددًا.', 'Unable to complete the request. Check your details and retry.'],
    'email-exists': ['هذا البريد الإلكتروني مسجّل مسبقًا. سجّل الدخول أو استخدم "نسيت كلمة المرور".', 'This email is already registered. Log in or use "Forgot password".'],
    'username-exists': ['اسم المستخدم مستخدم من قبل. اختر اسمًا آخر.', 'This username is already taken. Choose another one.'],
    'invalid-credentials': ['البريد الإلكتروني أو كلمة المرور غير صحيحة.', 'The email or password is incorrect.'],
    'login-locked': ['محاولات دخول خاطئة كثيرة. انتظر بضع دقائق ثم حاول مجددًا.', 'Too many failed sign-in attempts. Wait a few minutes and try again.'],
    'weak-password': ['كلمة المرور ضعيفة: يجب أن تتكون من 8 أحرف على الأقل وتحتوي على حرف كبير وحرف صغير ورقم ورمز.', 'The password is too weak: use at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol.'],
    'invalid-email': ['البريد الإلكتروني غير صالح. تحقق من كتابته.', 'The email address is not valid. Check how it is written.'],
    'invalid-name': ['الاسم يجب أن يتكون من 2 إلى 80 حرفًا.', 'The name must be between 2 and 80 characters.'],
    'email-unconfirmed': ['يجب تأكيد بريدك الإلكتروني أولًا. أرسلنا رمز التحقق إلى بريدك.', 'Confirm your email first. We sent a verification code to your inbox.'],
    'invalid-code': ['رمز التحقق غير صحيح أو انتهت صلاحيته. تحقق منه أو اطلب رمزًا جديدًا.', 'The verification code is incorrect or expired. Check it or request a new code.'],
    token: ['رابط الاستعادة غير صالح. اطلب رابطًا جديدًا.', 'This recovery link is invalid. Request a new link.'],
  };
  return (messages[error?.code] || messages.request)[language === 'ar' ? 0 : 1];
}
export function acceptAccountSession(result) {
  const profile = result?.profile;
  if (!profile?.id || !['learner','instructor','both'].includes(profile.role)) throw new AccountApiError('response');
  try { localStorage.setItem('esham-account-profile-v1', JSON.stringify(profile)); } catch { /* Server session remains authoritative. */ }
  window.dispatchEvent(new Event('esham-profile-updated'));
  return profile;
}
