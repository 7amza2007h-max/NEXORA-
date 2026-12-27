'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

type Language = 'en' | 'ar';
type LanguageContextValue = { language: Language; setLanguage: (language: Language) => void };
const LanguageContext = createContext<LanguageContextValue | null>(null);

/* UI-only dictionary. Usernames, game names, messages, clip titles and other user content are left unchanged. */
const enToAr: Record<string, string> = {
  'Play': 'العب',
  'Watch': 'شاهد',
  'Community': 'المجتمع',
  'You': 'أنت',
  'More': 'المزيد',
  'Menu': 'القائمة',
  'Search sections': 'ابحث في الأقسام',
  'Watch live streams': 'شاهد البث المباشر',
  'On air now': 'على الهواء الآن',
  'All streamers': 'كل الستريمرز',
  'Nobody is live right now. Approved streamers appear here the moment their Kick stream starts.': 'لا يوجد بث مباشر الآن. يظهر الستريمرز المعتمدون هنا فور بدء بثهم على Kick.',
  'Connect Kick': 'اربط Kick',
  'Meet the streamers': 'تعرّف على الستريمرز',
  'Pick your game': 'اختر لعبتك',
  'All games': 'كل الألعاب',
  'All tournaments': 'كل البطولات',
  'No tournaments are open yet. New brackets show up here after review.': 'لا توجد بطولات مفتوحة بعد. تظهر هنا بعد مراجعتها.',
  'Match with players': 'طابقني مع لاعبين',
  'No tournaments for this game yet.': 'لا توجد بطولات لهذه اللعبة بعد.',
  'Verify my email': 'تأكيد بريدي الإلكتروني',
  'Email verified': 'البريد مؤكد',
  'Email verified.': 'تم تأكيد البريد.',
  'Verification email sent.': 'أُرسلت رسالة التأكيد.',
  'Change password': 'تغيير كلمة المرور',
  'Current password': 'كلمة المرور الحالية',
  'New password': 'كلمة المرور الجديدة',
  'Set new password': 'تعيين كلمة مرور جديدة',
  'Forgot password?': 'نسيت كلمة المرور؟',
  'Unlink Google': 'فصل Google',
  'Unlink Kick': 'فصل Kick',
  'Refresh Kick events': 'تحديث أحداث Kick',
  'Team name': 'اسم الفريق',
  'Teams and bracket': 'الفرق وجدول المباريات',
  'Start tournament and draw bracket': 'بدء البطولة وإجراء القرعة',
  'Save result': 'حفظ النتيجة',
  'Final': 'النهائي',
  'Semi-final': 'نصف النهائي',
  'Automatic from Kick': 'تلقائي من Kick',
  'The bracket has not been drawn yet.': 'لم تُجرَ القرعة بعد.',
  'If an account exists for this email, a reset link has been sent.': 'إذا كان هناك حساب بهذا البريد فقد أُرسل رابط الاستعادة.',
  'Home': 'الرئيسية',
  'My Profile': 'ملفي الشخصي',
  'Streamers': 'الستريمرز',
  'Live Now': 'البث المباشر',
  'Zom Short': 'Zom Short',
  'Games Library': 'مكتبة الألعاب',
  'Find Squad': 'ابحث عن فريق',
  'Messages': 'الرسائل',
  'Tournaments': 'البطولات',
  'Challenges': 'التحديات',
  'Communities': 'المجتمعات',
  'Watch Party': 'مشاهدة جماعية',
  'Talent Arena': 'ساحة المواهب',
  'Gaming Market': 'سوق الألعاب',
  'Game Radar': 'رادار الألعاب',
  'Voice Rooms': 'الغرف الصوتية',
  'Gamer Match': 'مطابقة اللاعبين',
  'Clip Battle': 'تحدي المقاطع',
  'Stream Schedule': 'جدول البث',
  'Notifications': 'الإشعارات',
  'Settings': 'الإعدادات',
  'Creator Dashboard': 'لوحة صانع المحتوى',
  'Admin Dashboard': 'لوحة الإدارة',
  'PLATFORM': 'المنصة',
  'GAMING HUB': 'مجتمع الألعاب',
  'YOUR GAMING UNIVERSE': 'عالمك للألعاب',
  'One Account. Every Game. One Community.': 'حساب واحد. كل الألعاب. مجتمع واحد.',
  'Log out': 'تسجيل الخروج',
  'Log in': 'تسجيل الدخول',
  'Create account': 'إنشاء حساب',
  'Continue with Kick': 'المتابعة عبر Kick',
  'or use email': 'أو استخدم البريد الإلكتروني',
  'For Streamer applications, linking a verified Kick account is mandatory.': 'للتقديم كستريمر يجب ربط حساب Kick موثّق.',
  'My player card': 'بطاقتي',
  'Verified streamers who are on air.': 'الستريمرز الموثّقون اللي على الهوا.',
  'Verified streamers. Open a page to watch and follow.': 'الستريمرز الموثّقون. افتح صفحة أي واحد للمشاهدة والمتابعة.',
  'Username (English letters, numbers or _ only)': 'اسم المستخدم (أحرف إنجليزية أو أرقام أو _ بدون فراغات)',
  'Guest mode': 'وضع الزائر',
  'THE NEXT LEVEL STARTS HERE': 'مستواك القادم يبدأ هنا',
  'Play together.': 'العبوا معاً.',
  'Rise together.': 'وتقدّموا معاً.',
  'Your gaming identity, streaming community, squads and tournaments — connected in one place.': 'هويتك كلاعب، ومجتمع البث، والفرق والبطولات — كلها في مكان واحد.',
  'Explore streamers': 'استكشف الستريمرز',
  'Find your squad': 'اعثر على فريقك',
  'DISCOVER': 'اكتشف',
  'Explore the platform': 'استكشف المنصة',
  'API connected': 'الخادم متصل',
  'Local platform preview': 'معاينة محلية للمنصة',
  'WATCH LIVE': 'شاهد البث المباشر',
  'QUICK HIGHLIGHTS': 'أبرز اللقطات',
  'PLAY AS ONE': 'العبوا كفريق',
  'Find creators and discover live streams.': 'اكتشف صناع المحتوى والبثوث المباشرة.',
  'Short-form moments with creator attribution.': 'لحظات ألعاب قصيرة مع توضيح صاحب المقطع.',
  'Meet teammates who match your playstyle.': 'اعثر على لاعبين يناسبون أسلوب لعبك.',
  'Explore ↗': 'استكشف ↗',
  'Your gaming universe starts here.': 'عالمك للألعاب يبدأ من هنا.',
  'Your account is connected to the local API.': 'حسابك متصل بالخادم المحلي.',
  'Create an account to join squads, communities and tournaments.': 'أنشئ حساباً للانضمام إلى الفرق والمجتمعات والبطولات.',
  'GAMER IDENTITY': 'هوية اللاعب',
  'Your public identity across the NEXORA community.': 'هويتك العامة ضمن مجتمع NEXORA.',
  'Guest': 'زائر',
  'Edit profile': 'تعديل الملف الشخصي',
  'Bio': 'نبذة شخصية',
  'Tell the community about your playstyle': 'عرّف المجتمع بأسلوب لعبك',
  'Country': 'الدولة',
  'Language': 'اللغة',
  'Save profile': 'حفظ الملف الشخصي',
  'My games': 'ألعابي',
  'Game': 'اللعبة',
  'Choose game': 'اختر لعبة',
  'Player ID': 'معرّف اللاعب',
  'Optional in-game ID': 'معرّفك داخل اللعبة (اختياري)',
  'Platform': 'المنصة',
  'PC / PS5 / Mobile': 'كمبيوتر / PS5 / موبايل',
  'Rank': 'الرتبة',
  'Your rank': 'رتبتك',
  'Region': 'المنطقة',
  'MENA / EU / NA': 'الشرق الأوسط وشمال أفريقيا / أوروبا / أمريكا الشمالية',
  'Role': 'الدور',
  'Support / Duelist...': 'داعم / مبارز...',
  'Save game profile': 'حفظ ملف اللعبة',
  'Unranked': 'بدون رتبة',
  'Become a streamer': 'انضم كستريمر',
  'Submit an application. Your account will only become a creator after Owner approval.': 'قدّم طلب اعتماد. لن يتحول حسابك إلى صانع محتوى إلا بعد موافقة المالك أو الإدارة المخوّلة.',
  'Creator display name': 'اسم العرض كصانع محتوى',
  'Apply to become a creator': 'تقديم طلب اعتماد كستريمر',
  'Gaming XP': 'نقاط خبرة اللعب',
  'Watching XP': 'نقاط خبرة المشاهدة',
  'Community XP': 'نقاط خبرة المجتمع',
  'GAME LIBRARY': 'مكتبة الألعاب',
  'The launch catalog for your gaming identity and squad matching.': 'كتالوج الألعاب لهويتك كلاعب والبحث عن فريق.',
  'CREATOR DISCOVERY': 'اكتشاف صناع المحتوى',
  'Follow creators and open their connected streaming destinations.': 'تابع صناع المحتوى وانتقل إلى قنوات البث المرتبطة بهم.',
  'No active creator profiles yet. Activate a demo creator from the Admin Dashboard.': 'لا توجد ملفات لصناع محتوى نشطة حالياً.',
  'TEAM FINDER': 'البحث عن فريق',
  'Create an LFG post and find players by game, region and rank.': 'أنشئ طلباً للبحث عن لاعبين حسب اللعبة والمنطقة والرتبة.',
  'Create squad post': 'إنشاء طلب للبحث عن فريق',
  'Open squad posts': 'طلبات البحث عن فريق المفتوحة',
  'Title': 'العنوان',
  'Description': 'الوصف',
  'Create': 'إنشاء',
  'Publish': 'نشر',
  'OPEN': 'مفتوح',
  'VERTICAL CLIP FEED': 'مقاطع فيديو عمودية',
  'Short gaming moments with the streamer name visible on every clip.': 'لحظات ألعاب قصيرة مع إظهار اسم الستريمر على كل مقطع.',
  'Submit a Zom Short': 'إرسال مقطع Zom Short',
  'Clip title': 'عنوان المقطع',
  'Clutch of the day': 'أفضل لقطة اليوم',
  'No published clips yet. Upload a clip as a creator or approve one from the Admin Dashboard.': 'لا توجد مقاطع منشورة بعد. ارفع مقطعاً بصفتك صانع محتوى أو اعتمد مقطعاً من لوحة الإدارة.',
  'Open media': 'فتح الوسائط',
  'COMPETITIVE PLAY': 'اللعب التنافسي',
  'Browse approved events. Creator-organized events remain pending until reviewed.': 'تصفح الفعاليات المعتمدة. تبقى البطولات التي ينشئها صناع المحتوى قيد المراجعة حتى اعتمادها.',
  'Submit a tournament': 'تقديم بطولة',
  'NEXORA weekly cup': 'كأس NEXORA الأسبوعي',
  'No approved tournaments are available right now.': 'لا توجد بطولات معتمدة حالياً.',
  'COMMUNITY SPACES': 'مساحات المجتمع',
  'Create a home for your game, squad or creator community.': 'أنشئ مساحة للعبتك أو فريقك أو مجتمع صانع المحتوى.',
  'Create community': 'إنشاء مجتمع',
  'Name': 'الاسم',
  'MENA Gamers': 'لاعبو الشرق الأوسط وشمال أفريقيا',
  'Community feed': 'منشورات المجتمع',
  'Share an update with members': 'شارك تحديثاً مع الأعضاء',
  'DIRECT MESSAGES': 'الرسائل الخاصة',
  'Find a NEXORA username, choose the recipient, then send a direct message.': 'ابحث عن اسم مستخدم في NEXORA، واختر المستلم، ثم أرسل رسالة خاصة.',
  'New message': 'رسالة جديدة',
  'Find user': 'البحث عن مستخدم',
  'Type at least 2 characters': 'اكتب حرفين على الأقل',
  'Selected': 'تم الاختيار',
  'Choose': 'اختيار',
  'Select a user above': 'اختر مستخدماً من الأعلى',
  'Selected recipient ID': 'معرّف المستلم المحدد',
  'Message': 'الرسالة',
  'Write a message': 'اكتب رسالة',
  'YOUR UPDATES': 'تحديثاتك',
  'Account, community and platform updates.': 'تحديثات الحساب والمجتمع والمنصة.',
  'Mark as read': 'تحديد كمقروء',
  'You are all caught up. New notifications will appear here.': 'أنت على اطلاع بكل جديد. ستظهر الإشعارات الجديدة هنا.',
  'CREATOR WORKSPACE': 'مساحة صانع المحتوى',
  'Manage creator presence, streaming links, clips and delegated abilities.': 'أدر حضورك وروابط البث والمقاطع والصلاحيات الممنوحة لك.',
  'Followers': 'المتابعون',
  'My clips': 'مقاطعي',
  'My tournaments': 'بطولاتي',
  'My stream link': 'رابط البث الخاص بي',
  'Add a public HTTPS link to your Twitch, Kick or YouTube channel. Live status is manually controlled until official OAuth/webhook integration is configured.': 'أضف رابط HTTPS عاماً لقناتك على Twitch أو Kick أو YouTube. تُحدّد حالة البث يدوياً حتى إعداد تكامل OAuth وWebhooks الرسمي.',
  'Open channel ↗': 'فتح القناة ↗',
  'Offline': 'غير مباشر',
  'Marked live': 'مباشر',
  'Creator permissions': 'صلاحيات صانع المحتوى',
  'No additional permissions have been granted yet.': 'لم يتم منح صلاحيات إضافية حتى الآن.',
  'My recent clips': 'أحدث مقاطعي',
  'No clips submitted yet.': 'لم يتم إرسال مقاطع بعد.',
  'OWNER & ADMIN CONTROL': 'تحكم المالك والإدارة',
  'Manage users, creators, moderation queues and audit history. Backend permissions are enforced per action.': 'إدارة المستخدمين وصناع المحتوى وقوائم المراجعة وسجل التدقيق. يتم التحقق من الصلاحيات على الخادم لكل إجراء.',
  'Users and roles': 'المستخدمون والأدوار',
  'User': 'المستخدم',
  'Email': 'البريد الإلكتروني',
  'Creator actions': 'إجراءات صانع المحتوى',
  'Activate creator': 'اعتماد كستريمر',
  'Set role': 'تعيين الدور',
  'Grant': 'منح الصلاحية',
  'Revoke': 'سحب',
  'Pending tournament review': 'بطولات بانتظار المراجعة',
  'Approve': 'قبول',
  'Reject': 'رفض',
  'Pending Zom Short moderation': 'مقاطع Zom Short بانتظار المراجعة',
  'Recent audit log': 'سجل التدقيق الأخير',
  'No tournaments awaiting review.': 'لا توجد بطولات بانتظار المراجعة.',
  'No clips awaiting review.': 'لا توجد مقاطع بانتظار المراجعة.',
  'COMMUNITY MODULE': 'وحدة المجتمع',
  'Give it a title': 'أدخل عنواناً',
  'Stream URL': 'رابط البث',
  'External URL': 'رابط خارجي',
  'Date and time': 'التاريخ والوقت',
  'Add details, rules or requirements': 'أضف التفاصيل أو القواعد أو المتطلبات',
  'Creating this type of item is restricted by account role or Owner-granted permission.': 'إنشاء هذا النوع من العناصر يتطلب دوراً مناسباً أو صلاحية يمنحها المالك.',
  'Rooms and membership are available locally; actual voice calls are not connected yet.': 'الغرف والعضوية متاحتان محلياً؛ المكالمات الصوتية الفعلية غير موصولة بعد.',
  'This creates a shared room and link; synchronized playback is not implemented yet.': 'ينشئ هذا غرفة مشتركة ورابطاً؛ مزامنة تشغيل الفيديو غير منفذة بعد.',
  'Listings are informational only. No checkout, payments or seller verification are active.': 'الإعلانات للمعلومات فقط. الدفع وإتمام الشراء والتحقق من البائع غير مفعّلة.',
  'By': 'بواسطة',
  'Join / Participate': 'انضم / شارك',
  'No items yet. Create the first one.': 'لا توجد عناصر بعد. كن أول من ينشئ واحداً.',
  'DISCOVERY SIGNALS': 'مؤشرات الاكتشاف',
  'See which games have player profiles and community activity in this local database.': 'اكتشف الألعاب التي تضم ملفات لاعبين ونشاطاً مجتمعياً في قاعدة البيانات المحلية.',
  'PLAYER COMPATIBILITY': 'توافق اللاعبين',
  'Find players with the same game profile and optionally filter by region.': 'اعثر على لاعبين يشاركونك ملف اللعبة، مع إمكانية التصفية حسب المنطقة.',
  'Rank not set': 'لم يتم تحديد الرتبة',
  'Platform not set': 'لم يتم تحديد المنصة',
  'Region not set': 'لم يتم تحديد المنطقة',
  'Choose a game and search to find compatible players.': 'اختر لعبة وابحث عن لاعبين متوافقين.',
  'This module is part of the NEXORA roadmap.': 'هذه الوحدة جزء من خطة تطوير NEXORA.',
  'Search failed': 'فشل البحث',
  'Match search failed': 'فشل البحث عن لاعبين متوافقين',
  'Saved successfully': 'تم الحفظ بنجاح',
  'Choose a video file first': 'اختر ملف فيديو أولاً',
  'Upload failed': 'فشل رفع الملف',
  'Profile updated': 'تم تحديث الملف الشخصي',
  'Game profile saved': 'تم حفظ ملف اللعبة',
  'Streamer followed': 'تمت متابعة الستريمر',
  'Squad post created': 'تم إنشاء طلب الفريق',
  'Like updated': 'تم تحديث الإعجاب',
  'Team registered': 'تم تسجيل الفريق',
  'Stream status updated': 'تم تحديث حالة البث',
  'Creator application submitted': 'تم إرسال طلب اعتماد الستريمر',
  'You cannot follow yourself': 'لا يمكنك متابعة نفسك',
  'Owner permission required for role changes and creator grants.': 'تغيير الأدوار ومنح صلاحيات صناع المحتوى يتطلب صلاحية المالك.',
  'LOCAL DEVELOPMENT BUILD': 'نسخة التطوير المحلية',
  'Join NEXORA': 'انضم إلى NEXORA',
  'YOUR GAMING IDENTITY': 'هويتك في عالم الألعاب',
  'Welcome back': 'مرحباً بعودتك',
  'Create one account for your gaming universe.': 'أنشئ حساباً واحداً لعالمك في الألعاب.',
  'Username': 'اسم المستخدم',
  'Your gamer tag': 'اسمك كلاعب',
  'you@example.com': 'you@example.com',
  'Password': 'كلمة المرور',
  'At least 8 characters': '8 أحرف على الأقل',
  'Please wait…': 'يرجى الانتظار…',
  'Create my account': 'إنشاء حسابي',
  'Welcome,': 'مرحباً،',
  'Opening NEXORA…': 'جارٍ فتح NEXORA…',
  'Something went wrong': 'حدث خطأ ما',
  'Back to NEXORA': 'العودة إلى NEXORA',
  'Demo logins are documented in the project README. Never use these credentials on a public server.': 'بيانات الدخول التجريبية موضحة في دليل المشروع. لا تستخدمها على خادم عام.',
  'Streamer Approval': 'اعتماد الستريمر',
  'Submit application': 'إرسال طلب',
  'Application status': 'حالة الطلب',
  'Your request is awaiting review.': 'طلبك بانتظار المراجعة.',
  'No pending applications.': 'لا توجد طلبات معلقة.',
  'Reason for decision (required for rejection)': 'سبب القرار (إلزامي عند الرفض)',
  'Approve application': 'قبول الطلب',
  'Reject application': 'رفض الطلب',
  'Apply to become a streamer': 'التقديم لاعتماد حسابك كستريمر',
  'Channel name': 'اسم القناة',
  'Primary platform': 'المنصة الأساسية',
  'Channel URL': 'رابط القناة',
  'Content description (at least 20 characters)': 'وصف المحتوى (20 حرفاً على الأقل)',
  'Submit request': 'إرسال الطلب',
  'Pending': 'قيد المراجعة',
  'Approved': 'مقبول',
  'Rejected': 'مرفوض',
  'Suspended': 'معلّق',
  'Welcome to NEXORA': 'مرحباً بك في NEXORA',
  'COMPETE': 'نافس',
  'Join competitions and climb the ranks.': 'شارك في المنافسات وتقدم في التصنيفات.',
  'Need 2 players for ranked': 'أحتاج لاعبين اثنين للعب المصنف',
  'EU / MENA / NA': 'أوروبا / الشرق الأوسط وشمال أفريقيا / أمريكا الشمالية',
  'Any region': 'أي منطقة',
  'Any rank': 'أي رتبة',
  'Microphone required': 'يشترط وجود مايكروفون',
  'Publish squad post': 'نشر طلب الفريق',
  'posts': 'منشورات',
  'Posted by': 'نُشر بواسطة',
  'Video file': 'ملف الفيديو',
  'Local upload limit: 150 MB. New clips enter moderation before publishing.': 'الحد الأقصى للرفع محلياً 150 ميغابايت. تخضع المقاطع الجديدة للمراجعة قبل النشر.',
  'Upload for review': 'رفع للمراجعة',
  'Organizer:': 'المنظّم:',
  'teams': 'فرق',
  'Register team': 'تسجيل فريق',
  'Create a community': 'إنشاء مجتمع',
  'Join community': 'الانضمام للمجتمع',
  'members': 'أعضاء',
  'Publish post': 'نشر المنشور',
  'Follow': 'متابعة',
  'Log in to follow': 'سجّل الدخول للمتابعة',
  'followers': 'متابعون',
  'LIVE': 'مباشر',
  'APPLICATION': 'الطلب',
  'PENDING': 'قيد المراجعة',
  'APPROVED': 'مقبول',
  'REJECTED': 'مرفوض',
  'SUSPENDED': 'معلّق',
  'USER': 'مستخدم',
  'ADMIN': 'مدير',
  'CREATOR': 'صانع محتوى',
  'OWNER': 'المالك',
  'Gaming': 'ألعاب',
  'No': 'لا يوجد',
  'CURRENTLY IN PROGRESS': 'قيد التطوير',
  'FOUNDATION MODULE · IN PROGRESS': 'وحدة تأسيسية · قيد التطوير',
  'Challenge definitions and participation workflows are prepared for a later module.': 'تم تجهيز أساس تعريف التحديات وآلية المشاركة لوحدة لاحقة.',
  'Synchronized group playback requires a media provider and real-time session service.': 'تتطلب المشاهدة الجماعية المتزامنة مزود وسائط وخدمة جلسات فورية.',
  'Creator discovery and talent applications are planned for the competition expansion.': 'تم التخطيط لاكتشاف صناع المحتوى وطلبات المواهب ضمن توسعة المنافسات.',
  'Marketplace listing and payment integration are intentionally disabled until trust and payment controls are ready.': 'تم تعطيل إعلانات السوق وتكامل الدفع مؤقتاً حتى تجهيز ضوابط الثقة والدفع.',
  'Game discovery and activity signals will be connected to provider APIs in a later module.': 'سيتم ربط اكتشاف الألعاب ومؤشرات النشاط بواجهات المزودين في وحدة لاحقة.',
  'Live voice needs a dedicated WebRTC/SFU service; this local build does not simulate real audio.': 'يحتاج الصوت المباشر إلى خدمة WebRTC/SFU مخصصة؛ هذه النسخة المحلية لا تحاكي صوتاً حقيقياً.',
  'Player compatibility matching will build on game profiles and squad preferences.': 'ستعتمد مطابقة اللاعبين على ملفات الألعاب وتفضيلات الفرق.',
  'Creator clip battles need voting, anti-abuse rules and moderation.': 'تحتاج مسابقات المقاطع إلى تصويت وقواعد لمكافحة الإساءة وإشراف.',
  'Stream calendar and reminders will be connected to authorized platform data.': 'سيتم ربط تقويم البث والتذكيرات ببيانات المنصات المصرّح بها.',
  'Account settings and connected-account management are being expanded.': 'يجري توسيع إعدادات الحساب وإدارة الحسابات المرتبطة.',
  'Save': 'حفظ',
  'Cancel': 'إلغاء',
  'Close': 'إغلاق',
  'APPROVE': 'قبول',
  'REJECT': 'رفض',
  'Enabled': 'مفعّل',
  'Disabled': 'معطّل',
  'Original clip ↗': 'المقطع الأصلي ↗',
  '♡ Like ·': '♡ إعجاب ·',
  'Choose game (optional)': 'اختر لعبة (اختياري)',
  'Creator submissions are sent for admin review before publication.': 'تُرسل طلبات صناع المحتوى إلى الإدارة للمراجعة قبل النشر.',
  'Tournament creation is restricted. A platform Owner can grant a creator the create_tournament permission.': 'إنشاء البطولات مقيّد. يمكن لمالك المنصة منح صانع المحتوى صلاحية create_tournament.',
  'Maximum teams': 'الحد الأقصى للفرق',
  'Start date': 'تاريخ البداية',
  'Rules, format and requirements': 'القواعد والنظام والمتطلبات',
  'Submit tournament': 'إرسال البطولة',
  'Register a team': 'تسجيل فريق',
  'What is this community about?': 'ما موضوع هذا المجتمع؟',
  'Join': 'انضمام',
  'Open': 'فتح',
  'Post published.': 'تم نشر المنشور.',
  'Could not post': 'تعذر نشر المنشور',
  'Search users': 'البحث عن مستخدمين',
  'Send message': 'إرسال الرسالة',
  'No tournaments created yet.': 'لم يتم إنشاء بطولات بعد.',
  'Stream title': 'عنوان البث',
  'Playing ranked tonight': 'ألعب Ranked الليلة',
  'Valorant': 'Valorant',
  'Save stream link': 'حفظ رابط البث',
  'Set offline': 'تعيين غير مباشر',
  'Mark live': 'تعيين مباشر',
  'Tournament creation appears here only when the Owner grants create_tournament.': 'يظهر إنشاء البطولات هنا فقط عندما يمنح المالك صلاحية create_tournament.',
  'Manage Zom Short': 'إدارة Zom Short',
  'Create tournament': 'إنشاء بطولة',
  'Open tournaments': 'عرض البطولات',
  'Creator application pending': 'طلب اعتماد الستريمر قيد المراجعة',
  'Action failed': 'فشل تنفيذ الإجراء',
  'Admin action completed.': 'تم تنفيذ إجراء الإدارة.',
  'Admin action failed': 'فشل إجراء الإدارة',
  'Current status': 'الحالة الحالية',
  'Welcome back,': 'مرحباً بعودتك،',
  'Switch language to Arabic': 'تغيير اللغة إلى العربية',
  'Switch language to English': 'تغيير اللغة إلى الإنجليزية',
  'Arabic': 'العربية',
  'English': 'الإنجليزية',
  'Application status:': 'حالة الطلب:',
  'Search language': 'لغة البحث',
  'NEXORA emblem': 'شعار NEXORA',
  '© 2026 NEXORA Gaming Hub': '© 2026 NEXORA — منصة الألعاب',
  'LOCAL DEVELOPMENT BUILD · v0.4.0': 'شبكة NEXORA للألعاب · v0.8.0',
  'Joined': 'تاريخ الانضمام',
  '● LIVE ·': '● مباشر ·',
  'Role, playstyle and schedule': 'الدور وأسلوب اللعب والجدول',
  'Posted by @': 'نشره @',
  'Open clip ↗': 'فتح المقطع ↗',
  'Organizer: @': 'المنظّم: @',
  'members ·': 'أعضاء ·',
  'By @': 'بواسطة @',
  'participants': 'مشاركون',
  'Open link ↗': 'فتح الرابط ↗',
  'items yet. Create the first one.': 'لا توجد عناصر بعد. أنشئ أول عنصر.',
  'player profiles': 'ملفات لاعبين',
  'related activities': 'أنشطة مرتبطة',
  'Optional region filter': 'تصفية اختيارية حسب المنطقة',
  'Find players': 'ابحث عن لاعبين',
  '← Back to NEXORA': '← العودة إلى NEXORA',
  'NEXORA GAMING NETWORK · v0.8.0': 'شبكة NEXORA للألعاب · v0.8.0',
  'Creator': 'صانع المحتوى',
  'Source not specified': 'المصدر غير محدد',
  'Mic required': 'يشترط مايكروفون',
  'challenges': 'التحديات',
  'watch party': 'مشاهدة جماعية',
  'voice rooms': 'الغرف الصوتية',
  'talent arena': 'ساحة المواهب',
  'gaming market': 'سوق الألعاب',
  'clip battle': 'تحدي المقاطع',
  'stream schedule': 'جدول البث',
  'users': 'المستخدمون',
  'creators': 'صناع المحتوى',
  'communities': 'المجتمعات',
  'open squads': 'الفرق المفتوحة',
  'tournaments Pending': 'البطولات قيد المراجعة',
  'shorts Pending': 'المقاطع قيد المراجعة',
  'Section Manager · إدارة أقسام المنصة': 'إدارة أقسام المنصة',
  'Control the platform, creators, sections, permissions and moderation. Server-side authorization is enforced for sensitive actions.': 'تحكم بالمنصة وصناع المحتوى والأقسام والصلاحيات والإشراف. يتم فرض الصلاحيات الحساسة على الخادم.',
  'Owner · Admin permission control': 'تحكم المالك بصلاحيات المدراء',
  'Streamer applications': 'طلبات اعتماد الستريمرز',
  'Community moderation': 'إدارة محتوى المجتمعات',
  'Platform notification broadcast': 'إرسال إشعار عام للمنصة',
  'No Admins currently. Create a manager in Users first.': 'لا يوجد مدراء حالياً. أنشئ مديراً من قسم المستخدمين أولاً.',
  'No pending streamer applications.': 'لا توجد طلبات اعتماد ستريمر معلقة.',
  'No recent community posts.': 'لا توجد منشورات مجتمعات حديثة.',
  'Community moderation permission is required.': 'تحتاج إلى صلاحية الإشراف على المجتمعات.',
  'Notification broadcast permission is required.': 'تحتاج إلى صلاحية إرسال الإشعارات العامة.',
  'Creator application review permission is required.': 'تحتاج إلى صلاحية مراجعة طلبات الستريمرز.',
  'Tournament review permission is required.': 'تحتاج إلى صلاحية مراجعة البطولات.',
  'Clip moderation permission is required.': 'تحتاج إلى صلاحية مراجعة المقاطع.',
  'Audit log permission is required.': 'تحتاج إلى صلاحية سجل التدقيق.',
  'Read-only. Owner manages roles and Creator permissions.': 'عرض فقط. المالك يدير الأدوار وصلاحيات صانع المحتوى.',
  'Your Admin account needs the users.view permission to view user management.': 'يحتاج حساب الإدارة إلى صلاحية users.view لعرض المستخدمين.',
  'Suspend Creator': 'تعليق الستريمر',
  'Reactivate Creator': 'إعادة تفعيل الستريمر',
  'Revoke approval': 'سحب الاعتماد',
  'Suspend user': 'تعليق المستخدم',
  'Reactivate user': 'إعادة تفعيل المستخدم',
  'Active': 'نشط',
  'Visible': 'ظاهر',
  'Order': 'الترتيب',
  'Target': 'المستهدفون',
  'All active users': 'كل المستخدمين النشطين',
  'Creators only': 'الستريمرز فقط',
  'Gamers only': 'اللاعبون فقط',
  'Write your announcement': 'اكتب إعلانك',
  'Send notification': 'إرسال الإشعار',
  'Kick account linking is required': 'ربط حساب Kick إلزامي',
  'You must connect and verify your Kick account before sending a Streamer application.': 'يجب ربط حساب Kick والتحقق منه قبل إرسال طلب اعتماد الستريمر.',
  'Connect Kick account': 'ربط حساب Kick',
  'Kick account verified and linked': 'تم التحقق من حساب Kick وربطه',
  'Streamer channel URL must be a Kick channel URL.': 'يجب أن يكون رابط قناة الستريمر من Kick.',
  'Connect and verify your Kick account before applying to become a Streamer.': 'اربط حساب Kick وتحقق منه قبل التقديم لتصبح ستريمر.',
  'A verified Kick account is required for Streamer applications.': 'يلزم حساب Kick موثّق للتقديم كستريمر.',
  'Your Creator access is suspended or not approved.': 'تم تعليق صلاحية الستريمر أو لم يتم اعتمادها.',
  'Streamer account status changed': 'تغيّرت حالة حساب الستريمر',
  'Your Creator access has been restored.': 'تمت إعادة تفعيل صلاحية الستريمر.',
  'Your Streamer approval has been revoked.': 'تم سحب اعتماد الستريمر الخاص بك.',
  'Your Creator access has been suspended by the platform.': 'تم تعليق صلاحية الستريمر من إدارة المنصة.',
  'ACCOUNT': 'الحساب',
  'GOOGLE': 'جوجل',
  'Connected': 'متصل',
  'Not connected': 'غير متصل',
  'Google sign-in is not linked to this account.': 'تسجيل Google غير مربوط بهذا الحساب.',
  'OPTIONAL': 'اختياري',
  'KICK': 'كيك',
  'Verified and linked': 'موثّق ومربوط',
  'A verified Kick account is required before submitting a Streamer application.': 'يلزم ربط حساب Kick موثّق قبل إرسال طلب اعتماد الستريمر.',
  'KICK VERIFIED': 'حساب KICK موثّق',
  'Streamer eligibility': 'أهلية اعتماد الستريمر',
  'To apply to become a NEXORA Streamer, connect your own Kick account. NEXORA verifies the link using Kick OAuth; entering another channel URL alone is not enough.': 'للتقديم كستريمر في NEXORA، اربط حساب Kick الخاص بك. تتحقق NEXORA من الملكية عبر Kick OAuth؛ إدخال رابط قناة فقط لا يكفي.',
  'Language and display': 'اللغة والعرض',
  'Use the floating language switcher at the bottom of the page to switch between Arabic and English. Your choice is saved in this browser.': 'استخدم زر تغيير اللغة أسفل الصفحة للتبديل بين العربية والإنجليزية. يتم حفظ اختيارك في هذا المتصفح.'
};

const arToEnBase = Object.fromEntries(Object.entries(enToAr).map(([en, ar]) => [ar, en])) as Record<string, string>;
const arToEn = {
  ...arToEnBase,
  'تم الحفظ': 'Saved',
  'سجّل الدخول أولاً، أو تأكد أن الخادم يعمل.': 'Please sign in first, or make sure the server is running.',
  'اعتماد الستريمر': 'Streamer approval',
  'حالة طلبك:': 'Application status:',
  'لا توجد طلبات معلقة.': 'No pending applications.',
  'اسم القناة': 'Channel name',
  'وصف المحتوى (20 حرفاً على الأقل)': 'Content description (at least 20 characters)',
  'إرسال الطلب': 'Submit application',
  'سبب القرار (إلزامي للرفض)': 'Reason for decision (required for rejection)',
  'قبول': 'Approve',
  'رفض': 'Reject'
};
const dictionaries: Record<Language, Record<string, string>> = { en: arToEn, ar: enToAr };
const protectedSelectors = 'script,style,noscript,textarea,input,code,pre,[contenteditable="true"],[data-no-translate],.language-switcher,.profile-card,.user-pill,.side-foot b,.avatar,.message-row p,.short-meta h3,.data-card h3,.data-card p,.review-row b';

const sortedEntries: Partial<Record<Language, [string, string][]>> = {};

function translateValue(value: string, language: Language): string {
  const dictionary = dictionaries[language];
  if (dictionary[value] !== undefined) return dictionary[value];
  let translated = value;
  const entries = sortedEntries[language] ??= Object.entries(dictionary).sort((a, b) => b[0].length - a[0].length);
  for (const [source, target] of entries) {
    if (source.length < 3 || !translated.includes(source)) continue;
    const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const boundaryPattern = new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{N}_])`, 'giu');
    translated = translated.replace(boundaryPattern, (_match, prefix) => prefix + target);
  }
  return translated;
}

function translateElement(element: Element, language: Language) {
  const protectedContent = element.matches(protectedSelectors);
  for (const attr of ['placeholder', 'title', 'aria-label', 'alt']) {
    const current = element.getAttribute(attr);
    if (current) {
      const next = translateValue(current, language);
      if (next !== current) element.setAttribute(attr, next);
    }
  }
  if (protectedContent) return;
  if (element.tagName === 'OPTION' && !element.hasAttribute('value')) {
    element.setAttribute('value', element.textContent || '');
  }
}

function translateNode(node: Node, language: Language) {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    if (!parent || parent.closest(protectedSelectors)) return;
    const current = node.nodeValue || '';
    const leading = current.match(/^\s*/)?.[0] || '';
    const trailing = current.match(/\s*$/)?.[0] || '';
    const core = current.slice(leading.length, current.length - trailing.length);
    if (!core) return;
    const next = translateValue(core, language);
    if (next !== core) node.nodeValue = leading + next + trailing;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as Element;
  translateElement(element, language);
  if (element.matches(protectedSelectors)) return;
  for (const child of Array.from(element.childNodes)) translateNode(child, language);
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
}

export default function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    const saved = window.localStorage.getItem('nexora_language');
    if (saved === 'ar' || saved === 'en') setLanguageState(saved);
  }, []);

  const setLanguage = useCallback((next: Language) => {
    window.localStorage.setItem('nexora_language', next);
    setLanguageState(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.body.dir = language === 'ar' ? 'rtl' : 'ltr';

    translateNode(document.body, language);
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') translateNode(mutation.target, language);
        mutation.addedNodes.forEach((node) => translateNode(node, language));
        if (mutation.type === 'attributes' && mutation.target instanceof Element) translateElement(mutation.target, language);
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title', 'aria-label', 'alt'] });
    return () => observer.disconnect();
  }, [language]);

  return <LanguageContext.Provider value={{ language, setLanguage }}>
    {children}
    <button
      type="button"
      className="language-switcher"
      onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
      aria-label={language === 'en' ? 'Switch language to Arabic' : 'Switch language to English'}
      title={language === 'en' ? 'العربية' : 'English'}
    >
      <span aria-hidden="true">文A</span>
      {language === 'en' ? 'العربية' : 'English'}
    </button>
  </LanguageContext.Provider>;
}
