# تغييرات 1 كانون الأول 2026 — ملخص للفريق

هذا الملف يشرح التغييرات المنفّذة على الفرع المحلي فوق `main` (`1f40031`)، وما يحتاج مراجعة أو قرارًا من الفريق — خصوصًا فاطمة لأن بعضها يمسّ قاعدة البيانات المشتركة `db75401` وسياسات Phase 6A.

## 1. قاعدة البيانات المشتركة

| التغيير | التفاصيل | الحالة |
|---|---|---|
| **قيد فريد على الإيميل** | Migration جديدة `20261201154903_UniqueUserEmail`: فهرس `EmailIndex` أصبح `UNIQUE` مع `[NormalizedEmail] IS NOT NULL`. تحقق مسبق: لا يوجد أي إيميل مكرر. | **مطبّقة على `db75401`** (`__EFMigrationsHistory`) |
| **الاتصال المشفّر** | الاتصال الموصى به: `Server=db75401.public.databaseasp.net;…;Encrypt=True;TrustServerCertificate=False`. الاسم `db75401.databaseasp.net` داخلي لدى الاستضافة ولا يعمل من أجهزة التطوير. | يُضبط في User Secrets لكل جهاز |
| **حسابات اختبار** | 20 حسابًا وهميًا (8 متعلم، 6 مدرّب، 6 هايبرد) بإيميلات `@mailinator.com` عبر التسجيل الحقيقي، لكل منها محفظة 20 نقطة. السكربت: `backend/scripts/Seed-TestUsers.ps1`. كلمات السر خارج المستودع. | منشأة على `db75401` |
| **دورة اختبار** | «أساسيات Excel للمبتدئين» للحساب `jana_issa` في تصنيف «الأعمال وتطوير الذات»: اعتُمدت ونُشرت، وسجّل فيها `lina_haddad` وأكملها وحصل على شهادة وكتب تقييمًا (5/5). | منشورة |
| **أدمن عام جديد** | حساب جديد لصاحب المشروع أُضيف له دور `GeneralAdmin` مباشرة في `AspNetUserRoles` (أداة `--identity-roles` تمنع إنشاء أدمن عام جديد عن قصد). نُفّذ بطلب صريح من صاحب الحساب لأن كلمة سر حساب الأدمن العام الحالي غير متاحة. يظهر الحساب في لوحة الإدارة ← المديرون. | يحتاج علم فاطمة |

## 2. فتح العمليات على القاعدة المشتركة (يحتاج مراجعة فاطمة)

بوابات Phase 6A كانت تمنع كل الكتابة على أي قاعدة غير LocalDB المعزولة. أُضيف **opt-in صريح** بدل إزالة الحماية:

- ملف جديد `esham.BLL/Services/HostedMutationTarget.cs`، وخاصية `ApprovedHostedDatabase` في خيارات: `EnrollmentPurchases`، `LearningProgress`، `SubmissionMutations`، `CourseCompletion`، `Phase5`.
- البوابة تفتح فقط إذا: الميزة `Enabled=true` **و** `ApprovedHostedDatabase` مضبوط **و** يطابق `InitialCatalog` و`DB_NAME()` الفعلي. بدون الإعداد يبقى السلوك القديم كما هو لكل أعضاء الفريق.
- اختبارات: `HostedMutationTargetTests.cs`.

الإعدادات المحلية المستخدمة (User Secrets، ليست في المستودع):

```text
EnrollmentPurchases:Enabled=true            EnrollmentPurchases:ApprovedHostedDatabase=db75401
LearningProgress:Enabled=true               LearningProgress:ApprovedHostedDatabase=db75401
SubmissionMutations:Enabled=true            SubmissionMutations:ApprovedHostedDatabase=db75401
CourseCompletion:Enabled=true               CourseCompletion:ApprovedHostedDatabase=db75401
CourseCompletion:RecoveryEnabled=true
Phase5:ReviewsEnabled=true                  Phase5:AccountSecurityEnabled=true
Phase5:AnnouncementDeliveryEnabled=true     Phase5:RecoveryEnabled=true
Phase5:DeliverPublishedSince=<ISO timestamp> Phase5:ApprovedHostedDatabase=db75401
```

## 3. ميزات جديدة

- **إيميل استعادة كلمة المرور (SMTP):** `RecoveryEmailSender.cs`؛ قسم إعدادات `Email:*`. يرسل رابط `/reset-password?token=…` صالحًا 30 دقيقة، ويعيد `deliveryMode: "email"`. بدون إعداد يبقى سلوك الالتقاط المعزول.
- **الدخول بـGoogle:** حزمة `Microsoft.AspNetCore.Authentication.Google 9.0.21`، و`GoogleAuthEndpoints.cs` (`/auth/google/start` → Google → `/signin-google` → `/auth/google/finish`). الإيميل الموثّق يربط الحساب الموجود بنفس الإيميل أو ينشئ حسابًا جديدًا يكمل الإعداد. `Frontend:PublicOrigin` مصدر الدومين الموحد لـ`returnTo` وواجهة Google العامة. مفاتيح `Authentication:Google:*`.
- **سكربت الإعداد:** `backend/scripts/Set-AccountIntegrations.ps1` لإدخال مفاتيح Google وSMTP بشكل مخفي. التفاصيل في `backend/LOCAL-DEVELOPMENT.md`.
- **إشعارات الإعلانات التلقائية:** `Phase5:DeliverPublishedSince` — كل إعلان يُنشر بعد هذا الوقت يصل كإشعار لجمهوره مرة واحدة. الإعلانات الأقدم لا تُرسل أبدًا. بدون الخيار يبقى سلوك القائمة الصريحة.

## 4. تغييرات سياسة (تحتاج موافقة)

- **قرار المراجعة عند غياب أدمن التصنيف:** كان القرار حصرًا لأدمن التصنيف المسند. خمسة من ستة تصنيفات بلا أدمن، فكانت دوراتها ستبقى معلّقة للأبد. الآن: **أدمن التصنيف المسند يقرر، وإن لم يوجد أدمن نشط للتصنيف يقرر الأدمن العام**. المالك لا يقرر على دورته أبدًا. `CourseReviewService.MayDecide`؛ اختبارات `GeneralAdminReviewFallbackTests.cs`.
- **إخفاء الدورات التجريبية:** دورات مالكها `DemoCourseSeeder.OwnerId` لا تظهر في الكتالوج العام أو التفاصيل أو التقييمات العامة. البيانات باقية في القاعدة.
- **رصيد البداية:** يبقى 20 نقطة لكل حساب جديد بما فيه المدرّب فقط (قرار مؤكد).

## 5. إصلاحات

**الباك:** حذف `/weatherforecast` المتبقي من القالب؛ إضافة `esham.Tests` إلى `esham.sln`.

**الفرونت:**
- `courseRequest`: رفض استجابة HTML بدل انهيار صفحة «دوراتي»؛ إعادة محاولة واحدة لطلبات القراءة عند خطأ شبكة أو 502/503/504 (لا تُكرر الكتابة أبدًا).
- صفحات الأدمن وأدمن التصنيف: لا تعلق على «جارٍ التحقق» عند تعذّر خدمة الحسابات (`AccountGateStatus.jsx`).
- إزالة الاسم الوهمي «أحمد» من التنقل للزائر؛ رسالة واضحة في المحفظة للزائر وفي «نسيت كلمة المرور» عند تعذّر البريد.
- صفحة «تقييماتي»: زر «كتابة أو تعديل التقييم» معطّل حتى تُعرف هوية الحساب، لأن الضغط قبلها كان يُلغى بصمت.
- ملاحظة: ملف `frontend/.env.local` يجب أن يكون UTF-8 **بدون BOM**، وإلا يتجاهل Vite أول متغير (`VITE_API_BASE_URL`).

**الأداء:** `HostedMutationTarget` يخزّن نتيجة التحقق من اسم القاعدة لكل connection string بدل استعلام `DB_NAME()` في كل فحص. البطء المتبقي محليًا (600–900ms للطلب الموثّق، ونحو 2.7 ثانية لصفحات الدرس والمهام) سببه بُعد القاعدة (~105ms لكل round trip) مع `SecurityStampValidator.ValidationInterval = 0` الذي يتحقق من الجلسة في كل طلب. عند استضافة الباك بجانب القاعدة يختفي معظم هذا التأخير. رفع الفاصل الزمني (مثلًا 30 ثانية) يسرّع الطلبات لكنه يؤخر إلغاء الجلسات بعد تغيير كلمة المرور، وهذا قرار أمني للفريق.

## 6. الاختبارات

- الباك: 462 ناجح، 0 فاشل، 135 متخطى (اختبارات SQL المعزولة).
- الفرونت: 186 ناجح.
- فحص يدوي في المتصفح: الصفحات العامة، وكل صفحات المتعلم والمدرّب والهايبرد والأدمن العام (11 صفحة)، ووصول إيميل الاستعادة فعليًا.
- **رحلة كاملة من الواجهة:** إنشاء دورة ← إرسال للمراجعة ← اعتماد الأدمن العام (تصنيف بلا أدمن) ← تسجيل المتعلم (رصيده 20→0، والمدرّبة 20→40) ← إكمال الدرس ← تسليم المهمة ← اعتماد المدرّبة ← إكمال الدورة وإصدار الشهادة تلقائيًا ← صفحة التحقق العامة «شهادة سارية» ← تقييم 5/5 يظهر في صفحة الدورة العامة.

## 7. ما زال مفتوحًا

- نشر تطبيق Google OAuth (من Testing إلى In production) ليتمكن أي حساب Gmail من التسجيل.
- تعيين أدمن تصنيف لكل من: التصميم، التصوير، التسويق، الحرف والفنون، الأعمال وتطوير الذات.
- تجربة الدخول بـGoogle كاملة بحساب Google حقيقي (التحويل لـGoogle يعمل).
- كل عضو في الفريق يحتاج نفس الإعدادات في User Secrets ليعمل عنده ما سبق.
- النشر العام (Netlify + استضافة الباك وخدمات AI) لم يُضبط.
