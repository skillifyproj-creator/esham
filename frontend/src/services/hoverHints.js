// Hover explanations for controls whose job is not obvious from their label.
// One place for the whole site: a control's visible label (Arabic or English) picks
// the explanation in the same language and it is shown as the native hover tooltip.
// Icon-only controls fall back to their aria-label. A title written in the JSX wins.

// [Arabic label, English label, Arabic hint, English hint]
const entries = [
  // Account navigation
  ['نشاطي', 'My activity', 'افتح قائمة صفحات تعلّمك: الدورات، المهام، التقدّم، النقاط والشهادات.', 'Open your learning pages: courses, tasks, progress, points and certificates.'],
  ['إدارة التعليم', 'Teaching', 'افتح قائمة صفحات التعليم: دوراتك، التسليمات، الأداء، النقاط والشهادات.', 'Open your teaching pages: courses, submissions, performance, points and certificates.'],

  // Course catalog
  ['مسح الفلاتر', 'Clear filters', 'ألغِ كل الفلاتر وكلمة البحث لعرض جميع الدورات.', 'Remove every filter and the search text to show all courses.'],
  ['شارك مهارتك', 'Share your skill', 'ابدأ إنشاء دورة تعلّم فيها مهارتك وتكسب نقاطًا من المسجّلين.', 'Start a course that teaches your skill and earn points from learners who enroll.'],

  // Profile and settings
  ['مسح الاختيارات', 'Clear selections', 'ألغِ كل المجالات التي اخترتها في هذا القسم.', 'Unselect every area you picked in this section.'],
  ['إضافة +', 'Add +', 'أضف المهارة التي كتبتها في الحقل إلى قائمة مهاراتك.', 'Add the skill you typed in the field to your skills.'],
  ['إضافة صورة', 'Add a photo', 'اختر صورة JPG أو PNG من جهازك لتظهر في ملفك الشخصي.', 'Pick a JPG or PNG from your device to show on your profile.'],
  ['استخدام الأحرف الأولى', 'Use initials', 'أزل الصورة الشخصية واعرض الحروف الأولى من اسمك بدلًا منها.', 'Remove the profile photo and show the initials of your name instead.'],
  ['إلغاء التعديلات', 'Discard edits', 'أرجِع الحقول إلى آخر نسخة محفوظة دون حفظ ما غيّرته.', 'Put the fields back to the last saved version without saving your changes.'],
  ['حفظ نوع الحساب', 'Save account type', 'احفظ نوع حسابك: متعلّم أو معلّم أو الاثنان. يحدد الصفحات المتاحة لك.', 'Save your account type: learner, instructor or both. It decides which pages you can use.'],
  ['الانتقال إلى التعليم', 'Go to teaching', 'انتقل إلى لوحة المعلّم لإدارة دوراتك وطلابك.', 'Switch to the instructor area to manage your courses and learners.'],
  ['الانتقال إلى التعلّم', 'Go to learning', 'انتقل إلى لوحة المتعلّم لمتابعة دوراتك.', 'Switch to the learner area to continue your courses.'],
  ['تسجيل الخروج من كل الجلسات', 'Sign out all sessions', 'سجّل خروج حسابك من كل الأجهزة والمتصفحات، ومنها هذا الجهاز. اكتب كلمة المرور الحالية أولًا.', 'Sign your account out on every device and browser, this one included. Enter your current password first.'],

  // Assistant
  ['المحادثة التعليمية', 'Learning chat', 'المحادثة الحالية مع مساعد إسهام.', 'Your current conversation with the Esham assistant.'],
  ['سجل الجلسات', 'Sessions', 'محادثاتك السابقة المحفوظة على هذا الجهاز. اختر واحدة لتكملها.', 'Your earlier conversations saved on this device. Pick one to continue it.'],
  ['المصادر والمراجع', 'Resources', 'المراجع التي اعتمد عليها المساعد في إجاباته بهذه المحادثة.', 'The references the assistant used for its answers in this conversation.'],
  ['محادثة جديدة', 'New chat', 'ابدأ محادثة فارغة. تبقى المحادثة الحالية في سجل الجلسات.', 'Start an empty conversation. The current one stays in Sessions.'],

  // Course editor and review
  ['حفظ المسودة', 'Save draft', 'احفظ تغييراتك دون نشرها أو إرسالها للمراجعة.', 'Save your changes without publishing them or sending them for review.'],
  ['الإرسال للمراجعة', 'Submit for review', 'أرسل الدورة لفريق إسهام ليراجعها قبل نشرها للمتعلّمين.', 'Send the course to the Esham team to review before learners can see it.'],
  ['إنشاء مسودة للتعديل', 'Create a draft to edit', 'أنشئ نسخة مسودة من الدورة تعدّل عليها، وتبقى النسخة الحالية كما هي حتى تُرسل التعديل للمراجعة.', 'Make a draft copy of the course to edit. The current version stays as it is until you send the edit for review.'],

  // Lesson video studio
  ['إعداد التسجيل', 'Recording setup', 'انتقل إلى تسجيل فيديو الدرس مباشرة: كاميرا، شاشة، وايت بورد أو ملف عرض.', 'Go to recording the lesson video yourself: camera, screen, whiteboard or a presentation file.'],
  ['معاينة الأجهزة', 'Preview devices', 'شغّل الكاميرا والميكروفون لتتأكد منهما قبل التسجيل. لا يُسجَّل شيء.', 'Turn on the camera and microphone to check them before recording. Nothing is recorded.'],
  ['بدء التسجيل', 'Start recording', 'ابدأ تسجيل الفيديو بما يظهر الآن في المعاينة.', 'Start recording the video with what the preview shows now.'],
  ['إيقاف مؤقت', 'Pause', 'أوقف التسجيل مؤقتًا. تكمل لاحقًا في نفس الفيديو.', 'Pause the recording. You can continue later in the same video.'],
  ['متابعة التسجيل', 'Resume recording', 'كمّل التسجيل من حيث توقفت في نفس الفيديو.', 'Continue recording from where you stopped, in the same video.'],
  ['إنهاء التسجيل', 'Stop recording', 'أنهِ التسجيل وجهّز الفيديو للمعاينة والقص قبل حفظه.', 'Finish recording and get the video ready to preview and trim before saving.'],
  ['إيقاف مشاركة الشاشة', 'Stop screen sharing', 'أوقف عرض شاشتك في الفيديو.', 'Stop showing your screen in the video.'],
  ['تغيير الشاشة المشاركة', 'Change shared screen', 'اختر شاشة أو نافذة أخرى لعرضها في الفيديو.', 'Pick a different screen or window to show in the video.'],
  ['عرض الوايت بورد', 'Show whiteboard', 'اجعل الوايت بورد هو ما يظهر في الفيديو بدل الشاشة.', 'Show the whiteboard in the video instead of the screen.'],
  ['تعديل وحفظ الفيديو', 'Edit and save video', 'انتقل إلى قص بداية الفيديو ونهايته ثم احفظه في الدرس.', 'Go to trimming the start and end of the video, then save it to the lesson.'],
  ['تنزيل نسخة', 'Download a copy', 'نزّل نسخة من الفيديو المسجّل على جهازك.', 'Download a copy of the recorded video to your device.'],
  ['العودة إلى المعاينة', 'Back to preview', 'ارجع لمشاهدة الفيديو كاملًا دون حفظ القص.', 'Go back to watching the full video without saving the trim.'],
  ['قص البداية عند موضع التشغيل', 'Set start at playhead', 'اجعل بداية الفيديو عند اللحظة التي يقف عندها المشغّل الآن. ما قبلها يُحذف.', 'Make the video start where the player is now. Everything before it is cut.'],
  ['قص النهاية عند موضع التشغيل', 'Set end at playhead', 'اجعل نهاية الفيديو عند اللحظة التي يقف عندها المشغّل الآن. ما بعدها يُحذف.', 'Make the video end where the player is now. Everything after it is cut.'],
  ['معاينة الجزء المحدد', 'Preview selected segment', 'شغّل الجزء بين البداية والنهاية اللتين اخترتهما فقط، لتتأكد من القص.', 'Play only the part between your chosen start and end to check the trim.'],
  ['حفظ الفيديو للدرس', 'Save video to lesson', 'قصّ الفيديو حسب البداية والنهاية المحددتين واحفظه فيديو لهذا الدرس.', 'Trim the video to the chosen start and end and save it as this lesson\'s video.'],
  ['إلغاء التصدير', 'Cancel export', 'أوقف تجهيز الفيديو المقصوص. يبقى الفيديو الأصلي كما هو.', 'Stop preparing the trimmed video. The original video stays as it is.'],
  ['تسوية مستوى الصوت', 'Level audio', 'وحّد ارتفاع الصوت في الفيديو حتى لا يكون جزء عاليًا وجزء منخفضًا.', 'Even out the loudness so no part of the video is much louder or quieter.'],
  ['فحص الفيديو الآن', 'Screen video now', 'يفحص الذكاء الاصطناعي الفيديو بحثًا عن محتوى مخالف قبل إرساله للمراجعة. قد يستغرق دقيقة.', 'AI checks the video for content that breaks the rules before review. It can take a minute.'],
  ['إعادة فحص الفيديو', 'Rescan video', 'افحص الفيديو مرة أخرى بالذكاء الاصطناعي، مثلًا بعد تعديله.', 'Check the video with AI again, for example after editing it.'],
  ['إلغاء الفحص', 'Cancel scan', 'أوقف فحص الفيديو الجاري.', 'Stop the running video check.'],
  ['مسح التعليقات', 'Clear annotations', 'احذف كل ما رسمته فوق الشاشة.', 'Delete everything you drew over the screen.'],
  ['إزالة الملف من العرض', 'Remove presentation', 'أزل ملف العرض من الفيديو. لا يُحذف من جهازك.', 'Take the presentation file out of the video. It is not deleted from your device.'],
];

const hints = new Map();
for (const [ar, en, hintAr, hintEn] of entries) { hints.set(ar, hintAr); hints.set(en, hintEn); }

const label = element => (element.innerText || element.textContent || '').replace(/[←→]/g, '').replace(/\s+/g, ' ').trim();

export function hintFor(element) {
  const text = label(element);
  if (hints.has(text)) return hints.get(text);
  // Icon-only controls: the accessible name says what they do.
  if (!text) return element.getAttribute('aria-label') || '';
  return '';
}

const controls = 'button, a.button, [role="button"], summary, label';

function apply(root) {
  // A wrapper's data-hover-hint explains the control inside it, replacing a title that only
  // repeats the label (e.g. the drawing library's own menu items).
  for (const wrapper of root.querySelectorAll('[data-hover-hint]')) {
    const hint = wrapper.dataset.hoverHint;
    const target = wrapper.querySelector(controls) || wrapper;
    if (hint && target.title !== hint) target.title = hint;
  }
  for (const element of root.querySelectorAll(controls)) {
    if (element.closest('[data-hover-hint]')) continue;
    if (element.closest('.excalidraw')) continue; // The drawing library titles its own tools.
    const auto = element.dataset.hintAuto === 'true';
    if (element.hasAttribute('title') && !auto) continue;
    const hint = hintFor(element);
    if (hint) { if (element.title !== hint) element.title = hint; element.dataset.hintAuto = 'true'; }
    else if (auto) { element.removeAttribute('title'); delete element.dataset.hintAuto; }
  }
}

// Keeps hints current as pages render, labels change language, or toggles flip (e.g. Pause/Resume).
export function installHoverHints(root = document.body) {
  if (typeof MutationObserver === 'undefined' || !root) return () => {};
  let timer = null;
  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; apply(root); }, 150); };
  const observer = new MutationObserver(schedule);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  apply(root);
  return () => { observer.disconnect(); clearTimeout(timer); };
}
