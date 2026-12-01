import { Link } from 'react-router';
import { usePreferences } from '../context/PreferencesContext';
import '../styles/platform-help.css';

// Public privacy policy (also used as the Google OAuth consent-screen privacy URL).
// Keep it accurate to what the code actually does; update it whenever data handling changes.
const CONTACT_EMAIL = 'skillifyproj@gmail.com';
const UPDATED = { ar: '1 كانون الأول 2026', en: 'December 1, 2026' };

const sections = [
  {
    id: 'collect',
    ar: ['المعلومات التي نجمعها', 'عند إنشاء حساب أو تسجيل الدخول نعالج اسمك وبريدك الإلكتروني وكلمة مرورك (تُحفظ مشفّرة بصيغة hash ولا يمكن قراءتها). إذا استخدمت الدخول بحساب Google تزوّدنا Google باسمك وبريدك الإلكتروني الموثّق، ولا نستخدم صورة حسابك في Google. نحفظ أيضًا ما تضيفه بنفسك إلى ملفك: اسم المستخدم ونوع الحساب والصورة الشخصية والنبذة والاهتمامات ومجالات التدريس والمهارات والهدف التعليمي.'],
    en: ['Information we collect', 'When you create an account or sign in, we process your name, email address and password (stored only as a one-way hash). If you sign in with Google, Google provides your name and verified email address; we do not use your Google profile picture. We also store what you add to your profile: username, account type, profile photo, bio, interests, teaching areas, skills and learning goal.'],
  },
  {
    id: 'activity',
    ar: ['بيانات استخدام المنصة', 'نحفظ نشاطك التعليمي لتقديم الخدمة: التسجيل في الدورات، والتقدم في الدروس، وتسليمات المهام ومرفقاتها، والشهادات، والتقييمات، ورصيد النقاط وحركاته، والإشعارات. وللمدرّبين: الدورات والدروس والمهام والفيديوهات والملفات التي يرفعونها. تُحفظ هذه البيانات في قاعدة بيانات SQL Server الخاصة بالمنصة وعلى خوادم التخزين التابعة لها.'],
    en: ['Platform activity', 'To provide the service we store your learning activity: enrollments, lesson progress, task submissions and attachments, certificates, reviews, points balance and transactions, and notifications. For instructors: the courses, lessons, tasks, videos and files they upload. This data is stored in the platform’s SQL Server database and its file storage.'],
  },
  {
    id: 'use',
    ar: ['كيف نستخدم معلوماتك', 'نستخدم معلوماتك لتسجيل دخولك وحماية حسابك، وتشغيل ميزات التعلّم والتعليم التي تختارها، ومراجعة الدورات قبل نشرها، وإصدار الشهادات والتحقق منها، وإرسال رسائل الحساب الضرورية مثل رابط استعادة كلمة المرور. لا نبيع معلوماتك الشخصية ولا نستخدمها للإعلانات.'],
    en: ['How we use your information', 'We use your information to sign you in and protect your account, run the learning and teaching features you choose, review courses before publication, issue and verify certificates, and send essential account emails such as password-reset links. We do not sell your personal information or use it for advertising.'],
  },
  {
    id: 'providers',
    ar: ['الخدمات الخارجية', 'نعتمد على مزوّدين لتشغيل بعض الميزات، ولا نرسل إليهم إلا ما تحتاجه الميزة: Google لتسجيل الدخول بحساب Google؛ ومزوّد ذكاء اصطناعي (Google Gemini أو DeepSeek) لمعالجة أسئلتك والملفات والصور التي ترفعها في «مساعد إسهام» — ويظهر لك تنبيه قبل إرسال أي ملف؛ وGoogle لفحص فيديوهات الدروس التي يرفعها المدرّبون قبل نشرها؛ ومزوّد البريد الإلكتروني لإرسال رسائل الحساب. تخضع معالجة هذه الجهات لسياسات الخصوصية الخاصة بها.'],
    en: ['Third-party services', 'Some features rely on providers, and we send them only what the feature needs: Google for Google sign-in; an AI provider (Google Gemini or DeepSeek) to process the questions, files and images you send to the Esham assistant — you are notified before any file is sent; Google to screen lesson videos that instructors upload before publication; and an email provider to deliver account emails. These providers process data under their own privacy policies.'],
  },
  {
    id: 'cookies',
    ar: ['ملفات تعريف الارتباط والتخزين في المتصفح', 'نستخدم ملف تعريف ارتباط واحدًا للجلسة (Esham.Identity) لإبقائك مسجّل الدخول، وهو محمي ولا يمكن لشيفرة الصفحة قراءته، إضافة إلى ملفات مؤقتة تُحذف تلقائيًا أثناء الدخول بحساب Google. ونحفظ في متصفحك تفضيلات مثل اللغة والوضع الداكن، ومسودات مؤقتة، وسجل محادثات المساعد لجلسة التبويب الحالية فقط. لا نستخدم ملفات تتبّع إعلانية.'],
    en: ['Cookies and browser storage', 'We use one session cookie (Esham.Identity) to keep you signed in; it is HTTP-only and cannot be read by page scripts. Short-lived cookies are also used during Google sign-in and removed automatically. Your browser also stores preferences such as language and dark mode, temporary drafts, and the assistant chat history for the current tab session only. We do not use advertising trackers.'],
  },
  {
    id: 'visibility',
    ar: ['ما يراه الآخرون', 'يرى المتعلّمون اسم المدرّب ومحتوى دوراته المنشورة. ويرى المدرّب تسليمات المتعلّمين في دوراته وتقييماتهم. تظهر التقييمات في صفحة الدورة العامة. وتعرض صفحة التحقق من الشهادة اسمك مخفيًا جزئيًا مع اسم الدورة وتاريخها. ويطّلع فريق الإدارة على ما يلزم لمراجعة المحتوى والبلاغات.'],
    en: ['What others can see', 'Learners see an instructor’s name and published course content. Instructors see learners’ submissions and reviews for their courses. Reviews appear on the public course page. The certificate verification page shows your name partially masked with the course name and date. Administrators access what is needed to review content and reports.'],
  },
  {
    id: 'rights',
    ar: ['حقوقك والاحتفاظ بالبيانات', 'يمكنك تعديل ملفك الشخصي وتغيير كلمة المرور وتسجيل الخروج من كل الأجهزة من إعدادات حسابك. ولطلب نسخة من بياناتك أو تصحيحها أو حذف حسابك راسلنا على البريد أدناه. نحتفظ ببياناتك ما دام حسابك قائمًا، وقد نحتفظ ببعض السجلات (مثل حركات النقاط والشهادات الصادرة) بالقدر اللازم لسلامة المنصة والتحقق.'],
    en: ['Your rights and retention', 'You can edit your profile, change your password and sign out of all devices from your account settings. To request a copy of your data, a correction or account deletion, email us at the address below. We keep your data while your account exists and may retain some records (such as points transactions and issued certificates) as needed for platform integrity and verification.'],
  },
  {
    id: 'contact',
    ar: ['التواصل معنا', 'لأي سؤال عن الخصوصية أو بياناتك راسلنا على'],
    en: ['Contact us', 'For any question about privacy or your data, email us at'],
  },
];

export default function PrivacyPolicy() {
  const { language } = usePreferences();
  const ar = language === 'ar';
  const t = (a, e) => (ar ? a : e);
  return <main className="platform-help" dir={ar ? 'rtl' : 'ltr'}>
    <div className="platform-help-container">
      <nav className="platform-help-breadcrumb" aria-label={t('مسار الصفحة', 'Breadcrumb')}>
        <Link to="/">{t('الرئيسية', 'Home')}</Link>
        <span aria-hidden="true">/</span>
        <span>{t('سياسة الخصوصية', 'Privacy policy')}</span>
      </nav>
      <header className="platform-help-header">
        <span className="platform-help-eyebrow">{t('آخر تحديث:', 'Last updated:')} {UPDATED[language]}</span>
        <h1>{t('سياسة الخصوصية', 'Privacy policy')}</h1>
        <p>{t('توضّح هذه السياسة المعلومات التي تعالجها منصة إسهام، ولماذا، ومع من تُشارَك، وكيف تتحكم بها.', 'This policy explains what information Esham processes, why, who it is shared with, and how you control it.')}</p>
      </header>
      <div className="platform-help-layout">
        <aside className="platform-help-sidebar">
          <nav className="platform-help-contents" aria-label={t('محتويات الصفحة', 'On this page')}>
            <h2>{t('في هذه الصفحة', 'On this page')}</h2>
            {sections.map(s => <a href={`#privacy-${s.id}`} key={s.id}>{s[language][0]}</a>)}
          </nav>
        </aside>
        <div className="platform-help-articles">
          {sections.map((s, index) => <section className="platform-help-card" id={`privacy-${s.id}`} key={s.id} aria-labelledby={`privacy-${s.id}-title`}>
            <span className="platform-help-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <div>
              <h2 id={`privacy-${s.id}-title`}>{s[language][0]}</h2>
              <p>{s[language][1]}{s.id === 'contact' && <> <a href={`mailto:${CONTACT_EMAIL}`} dir="ltr">{CONTACT_EMAIL}</a>.</>}</p>
            </div>
          </section>)}
          <Link className="platform-help-back" to="/help/terms">{t('شروط المنصة', 'Platform terms')} <span aria-hidden="true">{ar ? '←' : '→'}</span></Link>
        </div>
      </div>
    </div>
  </main>;
}
