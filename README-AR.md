# NEXORA v0.8 — Gaming & Streaming Platform Foundation

NEXORA تجمع اللاعبين وصنّاع المحتوى والمجتمعات والبطولات في منصة واحدة. هذه الحزمة تطوّر نسخة v0.7 وتضيف أساس تسجيل Google وKick، طلبات اعتماد الستريمرز المرتبطة بحساب Kick، صلاحيات المدراء، مركز تحكم المالك، ومدير الأقسام.

> **تنبيه صريح:** هذه دفعة تطوير قابلة للاختبار وليست إعلان إطلاق إنتاج نهائي. يلزم نشر خادم API وقاعدة البيانات بشكل منفصل عن Cloudflare Pages، وإكمال إعداد OAuth، وتشغيل اختبارات البناء والتكامل على بيئة Staging قبل نشرها للمستخدمين.

## البنية التقنية

- واجهة Next.js + React + TypeScript، معدّة لـ Static Export.
- API مستقل باستخدام NestJS.
- PostgreSQL عبر Prisma.
- Cloudflare Pages للواجهة.
- خادم Node.js منفصل لتشغيل NestJS API.
- PWA لإضافة الموقع إلى شاشة iPhone الرئيسية، وتهيئة Capacitor لـ Android.

## مكونات v0.8 المضافة

### تسجيل الدخول
- تسجيل البريد وكلمة المرور الحالي.
- Google Identity Services: يرسل المتصفح ID token ويتحقق الخادم منه باستخدام Google Auth Library.
- Kick OAuth 2.1 Authorization Code + PKCE S256.
- ربط حساب Kick بحساب NEXORA مسجّل.
- تذكرة تسجيل دخول قصيرة العمر وأحادية الاستخدام بعد Kick callback.

### اعتماد الستريمرز
- المستخدم يربط Kick أولاً عبر OAuth.
- لا يقبل Backend طلب Streamer بدون حساب Kick مرتبط.
- رابط القناة يجب أن يكون من `kick.com`.
- الطلب يظهر في لوحة الإدارة.
- Owner أو Admin لديه `creator_applications.review` يستطيع القبول أو الرفض مع سبب.
- القبول ينشئ Creator Profile ويحوّل الدور إلى CREATOR.
- Owner يستطيع تعليق الاعتماد أو إعادته أو سحبه، مع إشعار وسجل تدقيق.

### الإدارة والمالك
- Owner يستطيع تعيين دور ADMIN للمستخدمين.
- Owner يمنح ويسحب صلاحيات Admin بشكل منفصل.
- صلاحيات Admin المتاحة: عرض المستخدمين، تعليق الحسابات، مراجعة طلبات الستريمرز، البطولات، المقاطع، الإشراف على منشورات المجتمعات، عرض سجل التدقيق، وإرسال الإشعارات العامة.
- Owner Control Center داخل Admin Dashboard.
- مدير الأقسام: تفعيل/تعطيل، إظهار/إخفاء، ترتيب، اسم عرض، وتحديد الأدوار المسموحة.
- إنشاء صفحات مخصصة معلوماتية بوصف ورابط HTTPS آمن.
- تعطيل الأقسام يُفرض على مسارات API المرتبطة بها، وليس على القائمة فقط.

## تشغيل محلي

المتطلبات:
- Node.js 20 أو أحدث.
- PostgreSQL 15 أو أحدث.
- قاعدة بيانات PostgreSQL فارغة أو مخصصة للتطوير.
- متغير `JWT_SECRET` عشوائي بطول 32 حرفاً أو أكثر.

1. جهّز `apps/api/.env` من `apps/api/.env.example`، وأدخل `DATABASE_URL` و`JWT_SECRET` وبيانات Owner (`OWNER_EMAIL`, `OWNER_PASSWORD`). لا تضع هذه الأسرار في GitHub.
2. ثبّت الاعتماديات داخل `apps/api` و`apps/web`.
3. أنشئ Prisma Client وطبّق المخطط ثم أنشئ Owner:
   ```bash
   cd apps/api
   npm install
   npx prisma generate
   npx prisma db push
   npm run db:seed
   ```
4. شغّل API:
   ```bash
   npm run start:dev
   ```
5. في نافذة ثانية، جهّز `apps/web/.env.local`:
   ```env
   NEXT_PUBLIC_API_URL=http://localhost:4000/api
   ```
   ثم:
   ```bash
   cd apps/web
   npm install
   npm run dev
   ```
6. افتح `http://localhost:3000`، وفحص API هو `http://localhost:4000/api/health`.

لا توجد حسابات Player أو Streamer تجريبية تُنشأ تلقائياً في هذا الإصدار. ينشأ Owner فقط عندما تكون `OWNER_EMAIL` و`OWNER_PASSWORD` موجودتين عند تشغيل seed. إذا كان الحساب موجوداً مسبقاً، يقوم seed بترقية دوره إلى OWNER ولا يغيّر كلمة مروره.

## متغيرات OAuth

### واجهة Cloudflare Pages (Build Variables)
- `NEXT_PUBLIC_API_URL`: عنوان NestJS API الحقيقي متبوعاً بـ `/api`.
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: Web Client ID العام من Google.

### خادم API (Server Secrets)
- `DATABASE_URL`
- `JWT_SECRET`
- `WEB_ORIGIN`
- `API_PUBLIC_URL`
- `GOOGLE_CLIENT_ID`
- `KICK_CLIENT_ID`
- `KICK_CLIENT_SECRET`
- `KICK_REDIRECT_URI`
- `OWNER_EMAIL`
- `OWNER_PASSWORD`
- `OWNER_USERNAME` (اختياري)

Google Client ID في Pages يجب أن يطابق القيمة على API. أسرار Kick وJWT وقاعدة البيانات توضع على خادم API فقط، ولا توضع داخل المتصفح أو مستودع GitHub.

اقرأ `PRODUCTION-SETUP-AR.md` للتعليمات التفصيلية لإعداد Google Origins وKick Callback ونشر API.

## النشر على Cloudflare + GitHub

إعداد Cloudflare Pages للواجهة:
- Production branch: `main`
- Root directory: `apps/web`
- Framework: `Next.js (Static HTML Export)`
- Build command: `npx next build`
- Output directory: `out`

**Pages ينشر الواجهة فقط.** خادم NestJS يحتاج خدمة Node.js مستقلة أو VPS وقاعدة PostgreSQL. لا تستخدم عنوان `localhost` في `NEXT_PUBLIC_API_URL` بعد النشر. لا تغيّر DNS أو تستبدل موقعك القديم قبل اختبار Staging.

يوجد GitHub Actions workflow أساسي في `.github/workflows/ci.yml` لفحص بناء API والواجهة.

## الأقسام والجاهزية

الأقسام الأساسية الموجودة في المشروع تشمل: Profile، Games، Streamers، Live Now، Zom Short، Find Squad، Messages، Tournaments، Challenges، Communities، Watch Party، Talent Arena، Gaming Market، Game Radar، Voice Rooms، Gamer Match، Clip Battle، Stream Schedule، Notifications، Creator Dashboard وAdmin Dashboard.

بعض الأقسام لها CRUD/مشاركة أولية وتحتاج خدمات وتوسعة قبل اعتبارها وظائف إنتاجية كاملة:
- Live Now يعتمد حالة البث المسجلة حالياً؛ لم يُنفذ مزامنة تلقائية كاملة من منصات البث.
- الرسائل عبر REST وقاعدة البيانات، وليست WebSocket فورية.
- Voice Rooms تُنشئ سجلات غرف ومشاركين؛ الصوت الحي يحتاج WebRTC/SFU.
- Watch Party تنشئ نشاطاً ورابطاً؛ مزامنة تشغيل الفيديو غير مكتملة.
- Gaming Market إعلانات معلوماتية؛ لا يوجد دفع أو Escrow.
- Zom Short يحتاج تخزين R2 بروابط رفع موقعة وفحص وسائط وسياسة حقوق قبل الإنتاج العام. الرفع الحالي محلي على خادم API.
- Challenges وTalent Arena وClip Battle وStream Schedule تعتمد Feature Items أساسية؛ أنظمة التصويت والجوائز والتقويم والتنبيهات المتقدمة تحتاج تطويراً إضافياً.
- لا يوجد استخراج تلقائي لمقاطع الآخرين. يجب أن يملك الرافع حقوق المحتوى أو إذناً باستخدامه.

## أوامر الاختبار

بعد تثبيت الاعتماديات:
```bash
cd apps/api
npx prisma generate
npm run build
npm test
```
وفي مجلد `apps/web`:
```bash
npm run build
```

## قبل الإطلاق العام

- نفّذ Prisma migrations مُدارة بعد اختبار المخطط على نسخة Staging؛ `db push` مناسب للتطوير وليس سجل ترحيلات إنتاجياً.
- انقل رفع الوسائط إلى R2 أو Object Storage مع Signed URLs.
- اختبر OAuth فعلياً على الدومين المنشور.
- أضف تأكيد البريد واستعادة كلمة المرور، وإدارة جلسات/إبطالها.
- راجع Rate Limiting وCSRF/XSS ورفع الملفات وCORS.
- أضف نسخاً احتياطية ومراقبة وسجلات وأخطاء وتنبيهات.
- نفّذ اختبارات E2E وSecurity وLoad.
- اختبر iPhone Safari PWA وAndroid Capacitor.

## ملاحظة التحقق لهذه الحزمة

تم فحص صياغة ملفات TypeScript/TSX والتحقق من ملفات JSON. لم يكتمل تثبيت حزم npm في بيئة تجهيز هذه النسخة؛ لذلك لم يتم تأكيد `next build` أو `nest build` أو Prisma generation/validation أو الاتصال بقاعدة PostgreSQL. هذه الفحوص ضرورية قبل اعتمادها للإنتاج.
