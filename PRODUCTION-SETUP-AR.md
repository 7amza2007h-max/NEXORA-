# NEXORA v0.8 — إعداد الإنتاج وربط تسجيل الدخول

هذه الحزمة توسّع أساس v0.7. شغّل الاختبارات على بيئة Staging قبل توصيل الدومين الأساسي.

## المعمارية

- الواجهة: Next.js Static Export على Cloudflare Pages.
- الـAPI: NestJS يحتاج خدمة Node.js مستقلة تدعم تشغيل Node process.
- قاعدة البيانات: PostgreSQL.
- رفع الملفات الحالي: تخزين محلي على خادم API؛ انقله إلى R2 قبل الاعتماد على أكثر من نسخة API أو إطلاق عام.
- Cloudflare Pages وحده لا يشغّل خادم NestJS/Express كخدمة Node دائمة.

## 1) نشر الواجهة على Cloudflare Pages

إعداد المشروع:
- Git repository: مستودع NEXORA الخاص.
- Production branch: `main`.
- Root directory: `apps/web`.
- Framework preset: `Next.js (Static HTML Export)`.
- Build command: `npx next build`.
- Build output directory: `out`.

متغيرات البناء على Pages:
- `NEXT_PUBLIC_API_URL=https://api.example.com/api`
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID=YOUR_GOOGLE_WEB_CLIENT_ID`

استبدل `api.example.com` بعنوان API الحقيقي. لا تستخدم `localhost` في موقع منشور.

## 2) تشغيل الـAPI

انشر مجلد `apps/api` في استضافة تدعم Node.js 20+ وخدمة مستمرة، أو على VPS. لا تضع أسرار API داخل Cloudflare Pages.

أوامر البناء والتشغيل:
```bash
npm install
npx prisma generate
npx prisma db push
npm run build
npm run start
```

اضبط أسرار الخادم التالية في لوحة استضافة API:
- `DATABASE_URL`: رابط PostgreSQL الإنتاجي.
- `JWT_SECRET`: قيمة عشوائية طويلة وفريدة (32 حرفاً أو أكثر).
- `PORT` (تستخدمه خدمة الاستضافة تلقائياً إن وجد)، أو `API_PORT`، وإلا 4000.
- `API_PUBLIC_URL`: عنوان API العام مثل `https://api.example.com`.
- `WEB_ORIGIN`: `https://nexora-8wo.pages.dev` أو الدومين النهائي.
- `GOOGLE_CLIENT_ID`: Web OAuth Client ID نفسه المسموح به للواجهة.
- `KICK_CLIENT_ID`.
- `KICK_CLIENT_SECRET`.
- `KICK_REDIRECT_URI`: يجب أن يكون مطابقاً حرفياً لما سُجل في Kick Developer settings، مثال:
  `https://api.example.com/api/auth/kick/callback`.

لا ترفع ملف `.env` إلى GitHub ولا ترسل الأسرار في المحادثة.

## 3) إعداد Google Sign-In

1. أنشئ مشروعاً من Google Cloud Console.
2. أنشئ OAuth Client من النوع Web application.
3. أضف Authorized JavaScript origins:
   - `https://nexora-8wo.pages.dev`
   - `http://localhost:3000` للاختبار المحلي فقط.
   - أضف الدومين النهائي لاحقاً.
4. ضع Client ID في `NEXT_PUBLIC_GOOGLE_CLIENT_ID` على Pages، وفي `GOOGLE_CLIENT_ID` على خادم API.
5. لا تضع Google Client Secret في الواجهة. هذا التدفق يستخدم Google Identity Services ID credential، ويتحقق الخادم منه باستخدام Google Auth Library.

الزر لا يعمل قبل ضبط Client ID ونشر خادم API. يعتمد الخادم على `sub` كهوية Google الثابتة، ويتحقق من التوقيع والجمهور والصلاحية والبريد الموثق.

## 4) إعداد Kick OAuth

1. أنشئ تطبيقاً من بوابة Kick Developer.
2. سجّل Callback URL:
   `https://api.example.com/api/auth/kick/callback`
3. ضع Client ID وClient Secret في أسرار خادم API فقط.
4. اضبط `KICK_REDIRECT_URI` على نفس الرابط حرفياً.
5. التطبيق يطلب `user:read` فقط لربط هوية الحساب. تدفق OAuth يستخدم Authorization Code + PKCE S256 وstate قصير العمر.

المستخدم العادي يستطيع التسجيل بدون Kick. من يريد تقديم طلب اعتماد Streamer يجب أن يربط حساب Kick أولاً. عند إرسال الطلب، يتحقق الخادم من وجود حساب Kick موثّق مرتبط بحساب NEXORA ومن أن رابط القناة ضمن نطاق kick.com.

## 5) تحديث مخطط قاعدة البيانات

أُضيفت جداول:
- `AdminPermission`: صلاحيات مستقلة للـAdmins.
- `PlatformModule`: إعدادات الأقسام.
- `OAuthState`: حالات Kick OAuth المؤقتة وPKCE.
- `SessionTicket`: تذكرة تسجيل دخول مؤقتة أحادية الاستخدام بعد Kick callback.

بعد نشر ملفات API وضبط `DATABASE_URL`، نفّذ:
```bash
npx prisma generate
npx prisma db push
```
خذ نسخة احتياطية قبل أي تعديل على قاعدة بيانات قديمة. `db push` يزامن المخطط ولا ينشئ سجل migrations تاريخي. قبل إطلاق تجاري، أنشئ migrations مُدارة واختبر تطبيقها على نسخة Staging من قاعدة البيانات.

## 6) إدارة الصلاحيات

- Owner فقط يغيّر تشغيل الأقسام وظهورها والأدوار المسموح بها.
- تعطيل القسم يُفرض أيضاً في ModuleAccessGuard على عائلات API المرتبطة به.
- Owner يستطيع منح وسحب صلاحيات Admin من شاشة Owner داخل Admin Dashboard.
- صلاحيات Admin الحساسة مفصولة: عرض المستخدمين، مراجعة طلبات الستريمرز، مراجعة البطولات، مراجعة المقاطع، وسجل التدقيق.
- Owner يتجاوز حظر القسم حتى يستطيع إعادة تشغيله.
- صلاحيات الحساب الحالية تُقرأ من قاعدة البيانات عند كل طلب محمي؛ لا تعتمد على الدور القديم الموجود في JWT.
- الصفحات المخصصة التي ينشئها Owner محتوى/وصف ورابط HTTPS فقط؛ لا تُشغّل كوداً عشوائياً أو وحدات وظيفية جديدة من قاعدة البيانات.

## 7) الوظائف المتاحة وحدود التكاملات

النسخة تحتوي على:
- ملفات Gamer والألعاب والمتابعة والبحث عن Squad.
- رسائل قاعدة بيانات أساسية (ليست WebSocket فورية).
- مجتمعات ومنشورات وانضمام.
- مراجعة طلبات Streamer وقبول/رفض وسبب القرار وإشعار وسجل تدقيق.
- Creator Dashboard وروابط البث والمقاطع والبطولات الخاصة به وفق الدور والصلاحيات.
- Admin Dashboard وOwner controls ومدير الأقسام وصلاحيات Admin.
- أقسام الأنشطة العامة (Challenges/Watch Party/Voice Rooms/Market/Talent Arena/Clip Battle/Stream Schedule) عبر نظام Feature Items.

لا تُعلن هذه العناصر كميزات إنتاجية مكتملة حتى تُربط الخدمات اللازمة:
- حالة Live الحالية تُدار يدوياً، وليست مزامنة تلقائية من Kick/Twitch/YouTube.
- Voice Rooms تحتاج WebRTC/SFU ومزود وسائط.
- Watch Party يحتاج مزامنة تشغيل حقيقية ومصدر فيديو مسموحاً به.
- Gaming Market لا يتضمن مدفوعات أو Escrow.
- Zom Short يحتاج تخزين R2/روابط موقعة وفحص وسائط وسياسة حقوق قبل الإنتاج.
- الرسائل حالياً عبر REST وقاعدة البيانات، وليست دردشة لحظية.
- تكامل Google/Kick يحتاج إدخال بيانات OAuth وتحديد نطاقات/Origins/Callback في لوحات المطورين، ثم اختباره على الدومين الحقيقي.

## 8) ملاحظة الجلسات قبل الإنتاج

نسخة v0.8 ما زالت تستخدم Bearer JWT في واجهة العميل مع تخزينه في `localStorage` للتوافق مع المشروع السابق. هذا مناسب للاختبار الأولي، لكنه ليس الخيار المفضل لمنصة إنتاج عامة. قبل الإطلاق التجاري، انقل جلسات المتصفح إلى Cookies من نوع `HttpOnly; Secure; SameSite` مع تدفق CSRF مناسب، وأضف إدارة الأجهزة وإبطال الجلسات. لا تعتبر هذا الإصدار مراجعة أمنية نهائية.

## 9) اختبار قبل استبدال الموقع الحالي

- اختبر Google login وتعارض الحسابات.
- اختبر Kick login وربط Kick بحساب مسجل مسبقاً.
- جرّب تقديم طلب Streamer دون Kick؛ يجب أن يرفضه الخادم.
- اربط Kick ثم أرسل الطلب.
- اختبر Admin بدون `creator_applications.review` وتأكد أن الخادم يمنعه من المراجعة.
- امنح Admin الصلاحية من Owner ثم جرّب القبول والرفض.
- عطّل قسم من Section Manager، وتأكد أن القائمة تخفيه وأن API يمنع الوصول إليه.
- جرّب إعادة تفعيله من Owner.
- اختبر Creator Dashboard بحساب معتمد، وبحساب USER غير معتمد.
- لا تغيّر DNS أو تحذف الموقع القديم قبل إكمال الاختبارات والنسخ الاحتياطي.

## ملاحظة التحقق

أُجري فحص صياغة TypeScript للملفات، لكن لم يكتمل تثبيت npm في بيئة إعداد الحزمة؛ لذلك لم يتم تأكيد `next build` أو `nest build` أو Prisma Client generation أو اتصال PostgreSQL. هذه خطوات إلزامية قبل اعتبار النسخة صالحة للإنتاج.
