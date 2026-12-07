// Whether the assistant can answer this visitor, and a plain reason for every failure.
// The assistant answers signed-in accounts that finished setting up; everyone else is told why
// and where to go, instead of a generic "unable to answer".

export function assistantAccess(session) {
  if (!session?.profile?.id) return 'guest';
  if (session.onboardingRequired === true) return 'onboarding';
  return 'ready';
}

const notices = {
  guest: {
    ar: { title: 'سجّل الدخول أولًا', body: 'المساعد الذكي متاح للمستخدمين المسجّلين فقط. سجّل الدخول أو أنشئ حسابًا ليتمكّن من الإجابة عن أسئلتك.' },
    en: { title: 'Sign in first', body: 'The assistant is available to signed-in users only. Sign in or create an account so it can answer your questions.' },
    links: [['/login', { ar: 'تسجيل الدخول', en: 'Sign in' }], ['/signup', { ar: 'إنشاء حساب', en: 'Create account' }]],
  },
  onboarding: {
    ar: { title: 'أكمل إعداد حسابك أولًا', body: 'لم يكتمل إعداد حسابك بعد. اختر نوع حسابك وأكمل الخطوات ليتمكّن المساعد من الإجابة عن أسئلتك.' },
    en: { title: 'Finish setting up your account', body: 'Your account setup is not finished yet. Choose your account type and complete the steps so the assistant can answer your questions.' },
    links: [['/onboarding/role', { ar: 'إكمال إعداد الحساب', en: 'Finish account setup' }]],
  },
};

// The notice shown instead of an answer when the visitor cannot use the assistant yet.
export function assistantNotice(access, lang) {
  const notice = notices[access];
  if (!notice) return null;
  const l = lang === 'ar' ? 'ar' : 'en';
  return { ...notice[l], links: notice.links.map(([href, label]) => ({ href, label: label[l] })) };
}

const reasons = {
  'assistant-unauthorized': { ar: 'انتهت جلسة تسجيل الدخول. سجّل الدخول مرة أخرى ثم أعد إرسال سؤالك.', en: 'Your sign-in session has ended. Sign in again, then resend your question.', link: '/login' },
  'assistant-account-changed': { ar: 'تغيّر الحساب المسجّل في هذا المتصفح أو انتهت جلسته. حدّث الصفحة ثم أعد إرسال سؤالك.', en: 'The account signed in on this browser changed or its session ended. Refresh the page, then resend your question.' },
  'assistant-rate-limit': { ar: 'تم الوصول إلى الحد المسموح من الأسئلة حاليًا. انتظر قليلًا ثم حاول مرة أخرى.', en: 'The question limit has been reached for now. Wait a little, then try again.' },
  'assistant-timeout': { ar: 'استغرقت الإجابة وقتًا أطول من المسموح. جرّب سؤالًا أقصر أو حاول بعد قليل.', en: 'The answer took longer than allowed. Try a shorter question or try again shortly.' },
  'assistant-size': { ar: 'السؤال أو المرفق أكبر من الحد المسموح. اختصر السؤال أو اختر ملفًا أصغر.', en: 'The question or attachment is too large. Shorten the question or choose a smaller file.' },
  'assistant-input': { ar: 'تعذّر فهم الطلب. أعد صياغة سؤالك ثم أرسله مرة أخرى.', en: 'The request could not be understood. Rephrase your question and send it again.' },
  'assistant-proxy': { ar: 'خدمة المساعد تبدأ العمل الآن بعد فترة توقف. انتظر نصف دقيقة ثم اضغط «حاول مرة أخرى».', en: 'The assistant service is starting up after being idle. Wait half a minute, then press Try again.' },
  'assistant-unavailable': { ar: 'خدمة المساعد غير متاحة حاليًا. حاول لاحقًا.', en: 'The assistant service is unavailable right now. Try again later.' },
  'Failed to fetch': { ar: 'تعذّر الاتصال بخدمة المساعد. تحقّق من اتصالك بالإنترنت ثم حاول مرة أخرى.', en: 'Could not reach the assistant service. Check your internet connection, then try again.' },
  'assistant-data-missing': { ar: 'بيانات الدورات غير مجهّزة في خدمة المساعد. أبلغ فريق إسهام.', en: 'Course data is not prepared in the assistant service. Let the Esham team know.' },
};
// Overload and limit messages describe the assistant itself, never the service behind it.
const busyReason = { ar: 'يواجه المساعد ضغطًا كبيرًا في الطلبات حاليًا. عادةً ما يكون هذا الضغط مؤقتًا، يرجى المحاولة مرة أخرى بعد قليل.', en: 'The assistant is experiencing high demand right now. Spikes in demand are usually temporary. Please try again shortly.' };
const limitReason = { ar: 'تم الوصول إلى الحد المسموح لاستخدام المساعد حاليًا. يرجى المحاولة مرة أخرى لاحقًا.', en: 'The assistant has reached its usage limit for now. Please try again later.' };
const unavailableReason = { ar: 'المساعد غير متاح حاليًا. يرجى المحاولة مرة أخرى لاحقًا.', en: 'The assistant is unavailable right now. Please try again later.' };

// A plain explanation for an assistant error code; null means "use the generic message".
export function assistantErrorReason(code, lang) {
  const l = lang === 'ar' ? 'ar' : 'en';
  if (typeof code !== 'string') return null;
  if (code.startsWith('image-')) return { text: l === 'ar' ? 'تعذّر تجهيز الصورة. جرّب صورة أصغر بصيغة JPG أو PNG أو WebP.' : 'Unable to prepare the image. Try a smaller JPG, PNG or WebP image.' };
  if (code.startsWith('document-')) return { text: l === 'ar' ? 'تعذّر قراءة الملف. اختر TXT أو PDF غير محمي يحتوي على نص، وليس صورًا ممسوحة، بحجم حتى 10 ميغابايت.' : 'Unable to read the document. Choose a TXT or an unprotected PDF with extractable text, not scanned images, up to 10 MB.' };
  if (code === 'assistant-provider') return { text: busyReason[l] };
  if (code === 'assistant-provider-balance') return { text: limitReason[l] };
  if (code.startsWith('assistant-provider') || code === 'assistant-key-missing' || code === 'assistant-configuration') return { text: unavailableReason[l] };
  const reason = reasons[code];
  return reason ? { text: reason[l], ...(reason.link ? { link: reason.link } : {}) } : null;
}
