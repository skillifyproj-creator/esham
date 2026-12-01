# دليل نشر إسهام على الإنترنت

الموقع يُنشر على ثلاث خدمات، والمستخدم يرى **عنوانًا واحدًا** فقط:

| الجزء | الاستضافة | العنوان |
|---|---|---|
| الواجهة (React) | Netlify | `https://<اسم-الموقع>.netlify.app` |
| الباك (ASP.NET) | MonsterASP | يصل إليه Netlify عبر `/backend/*` |
| الذكاء الاصطناعي (Node) | Render | يصل إليه Netlify عبر `/ai/*` |
| قاعدة البيانات | databaseasp.net | موجودة مسبقًا |

لماذا عنوان واحد؟ جلسة الدخول كوكي، والمتصفحات تمنع الكوكي بين دومينات مختلفة. Netlify يحوّل `/backend` و`/ai` من خلف الكواليس فيبقى كل شيء على نفس العنوان.

> **الترتيب مهم:** اختر اسم موقع Netlify أولًا، لأن نشر الباك يحتاجه.

---

## 1. Netlify — اختيار عنوان الموقع

1. ادخل [app.netlify.com](https://app.netlify.com) وافتح الموقع الموجود، أو **Add new site ← Import an existing project ← GitHub** واختر المستودع `esham`. إعدادات البناء تُقرأ تلقائيًا من `netlify.toml`.
2. **Site configuration ← Change site name**: اختر اسمًا، مثل `esham` ← يصبح العنوان `https://esham.netlify.app`.
3. لا تنشر بعد؛ نحتاج عنواني الباك والذكاء الاصطناعي أولًا (الخطوة 4).

## 2. MonsterASP — الباك

1. أنشئ حسابًا مجانيًا على [monsterasp.net](https://www.monsterasp.net) ثم **Create Website**، مثل `esham-api` ← العنوان `https://esham-api.runasp.net`. اختر **.NET 9** إن طُلب.
2. على جهازك، من مجلد المشروع:

   ```powershell
   .\backend\scripts\Publish-Backend.ps1 -SiteUrl 'https://esham.netlify.app'
   ```

   يبني الباك وينشئ `backend/esham-api.zip`، ومعه ملف إعدادات خاص للإنتاج من User Secrets على جهازك (قاعدة البيانات، Google، البريد، تفعيل الميزات) بعد تحويل العناوين إلى عنوان الموقع. **الملف سري: لا ترفعه على GitHub ولا تشاركه.**
   إذا ظهر خطأ أن ‎.NET 9 غير متوفر على الاستضافة، أعد التشغيل مع `-SelfContained`.
3. في لوحة MonsterASP: **File Manager** ← مجلد الموقع (`wwwroot`) ← ارفع الملف المضغوط وفكّه، أو استخدم FTP / Web Deploy من نفس اللوحة. ثم **Restart**.
4. تحقق: افتح `https://esham-api.runasp.net/api/categories` ← يجب أن تظهر قائمة JSON بالتصنيفات.

## 3. Render — الذكاء الاصطناعي

1. أنشئ حسابًا على [render.com](https://render.com) بحساب GitHub.
2. **New ← Blueprint** ← اختر المستودع `esham`. يقرأ Render ملف `render.yaml` وينشئ خدمة `esham-ai` (Docker، خطة مجانية).
3. املأ المتغيرات (القيم من `ai/.env` على جهازك):

   | المتغير | القيمة |
   |---|---|
   | `CHAT_PROVIDER` | `google` أو `deepseek` |
   | `GEMINI_API_KEY` / `GEMINI_MODEL` | مفتاح Gemini والنموذج |
   | `DEEPSEEK_API_KEY` / `DEEPSEEK_MODEL` | عند استخدام DeepSeek |
   | `PUBLIC_ORIGIN` | `https://esham.netlify.app` |
   | `BACKEND_SESSION_URL` | `https://<موقع-Netlify>/backend/auth/session` (عبر Netlify ليبقى الاتصال مشفّرًا حتى لو كان الباك http) |

4. بعد البناء يظهر العنوان، مثل `https://esham-ai.onrender.com`. تحقق من `.../health`.
5. الخطة المجانية تنام بعد 15 دقيقة دون استخدام؛ أول طلب بعدها يأخذ نحو دقيقة.

## 4. Netlify — الربط والنشر

1. **Site configuration ← Environment variables**، أضف:

   | المتغير | القيمة |
   |---|---|
   | `ESHAM_BACKEND_ORIGIN` | `http://esham-api.runasp.net` (أو https إذا فُعّلت الشهادة) |
   | `ESHAM_AI_ORIGIN` | `https://esham-ai.onrender.com` |

2. **Deploys ← Trigger deploy**. سكربت `frontend/scripts/netlify-redirects.mjs` يكتب قواعد التحويل تلقائيًا.

## 5. Google Cloud

1. **Clients ← (العميل) ← Authorized redirect URIs**: أضف `<Frontend:PublicOrigin>/backend/signin-google` (حاليًا `https://charming-empanada-14c0df.netlify.app/backend/signin-google`) وأبقِ `http://localhost:5206/signin-google` للتطوير. قيمة `Frontend:PublicOrigin` تُضبط من `-SiteUrl` في سكربت النشر، وهي مصدر الدومين الموحد لتسجيل Google وروابط الرجوع.
2. **Branding**: الصفحة الرئيسية `https://esham.netlify.app`، وسياسة الخصوصية `https://esham.netlify.app/privacy-policy`، والشروط `https://esham.netlify.app/help/terms`.
3. **Audience ← Publish app** ليتمكن أي حساب Gmail من الدخول.

## 6. الفحص بعد النشر

- الصفحة الرئيسية والكتالوج تعمل.
- إنشاء حساب وتسجيل الدخول والخروج.
- الدخول بـGoogle بحساب ليس في Test users.
- «نسيت كلمة المرور» ← الرابط في الإيميل يفتح `https://esham.netlify.app/reset-password?...`.
- سؤال لمساعد إسهام، ورفع صورة غلاف لدورة.

## ملاحظات

- عند تغيير الكود: Netlify وRender ينشران تلقائيًا من `main`؛ الباك يحتاج تشغيل `Publish-Backend.ps1` ورفع الملف من جديد.
- ملفات الدورات والفيديو تُحفظ على MonsterASP في `App_Data/media`، ومفاتيح الجلسات في `App_Data/keys`. لا تحذف `App_Data` عند إعادة الرفع.
- الإعدادات العامة فقط في `netlify.toml`؛ لا تضع أي مفتاح في متغيرات `VITE_*`.

## الباك بدون https (الخطة المجانية في MonsterASP)

الخطة المجانية لا تفعّل https تلقائيًا. الموقع يبقى https للزوار عبر Netlify، و`ESHAM_BACKEND_ORIGIN` يقبل `http://esham-api.runasp.net`؛ فقط الاتصال الداخلي بين Netlify والباك غير مشفّر. لتشفيره لاحقًا: افتح تذكرة دعم في MonsterASP لطلب https، ثم غيّر المتغير إلى https وأعد النشر.
خدمة الذكاء الاصطناعي تتصل بالجلسة عبر عنوان Netlify (`https://<موقع-Netlify>/backend/auth/session`)، لذلك لا تحتاج `ALLOW_INTERNAL_HTTP`.
