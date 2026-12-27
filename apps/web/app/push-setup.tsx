'use client';

import { useEffect, useState } from 'react';
import { request, send } from './lib/api';
import { currentSubscription, disablePush, enablePush, isInstalled, isIos, pushSupported } from './lib/push';
import { useT } from './lib/use-t';
import Switch from './switch';

/** Install on the iPhone home screen, then turn on device notifications. */
export default function PushSetup({ token }: { token: string }) {
  const { t, dir } = useT();
  const [state, setState] = useState<'loading' | 'install' | 'unsupported' | 'unconfigured' | 'off' | 'on'>('loading');
  const [key, setKey] = useState('');
  const [tournaments, setTournaments] = useState(true);
  const [note, setNote] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    (async () => {
      if (isIos() && !isInstalled()) return setState('install');
      if (!pushSupported()) return setState('unsupported');
      const { key } = await request('/push/key', '');
      if (!key) return setState('unconfigured');
      setKey(key);
      const sub = await currentSubscription();
      if (!sub || Notification.permission !== 'granted' || !token) return setState('off');
      const saved = await send('/push/subscribe', token, 'POST', sub.toJSON());
      setTournaments(saved.topicTournaments); setState('on');
    })().catch(() => setState('unsupported'));
  }, [token]);

  async function turnOn() {
    setNote('');
    try { const r = await enablePush(token, key); setTournaments(r.topicTournaments); setState('on'); }
    catch (e: any) {
      setNote(e.message === 'denied'
        ? t('Notifications are blocked. Allow them for NEXORA in your device settings.', 'الإشعارات ممنوعة. اسمح فيها لـ NEXORA من إعدادات جهازك.')
        : t('Could not turn on notifications. Try again.', 'ما قدرنا نفعّل الإشعارات. جرّب مرة ثانية.'));
    }
  }
  async function toggleTournaments(next: boolean) {
    const sub = await currentSubscription();
    if (!sub) return setState('off');
    setTournaments(next);
    await send('/push/subscribe', token, 'POST', { ...sub.toJSON(), topicTournaments: next }).catch(() => setTournaments(!next));
  }

  async function test() {
    setNote(''); setResult('');
    try {
      const r = await send('/push/test', token);
      if (r.delivered) setResult(t('Sent. It should appear within a few seconds.', 'انبعت. لازم يوصلك خلال ثواني.'));
      else if (!r.devices) setNote(r.error || t('This device is not registered. Turn notifications off and on again.', 'هذا الجهاز مش مسجّل. أوقف الإشعارات وفعّلها من جديد.'));
      else setNote(`${t('The notification service refused it:', 'خدمة الإشعارات رفضته:')} ${r.error || ''}`);
    } catch (e: any) { setNote(e.message); }
  }

  if (state === 'loading') return null;
  return <div className="form-card push-setup" data-no-translate dir={dir}>
    <h3>{t('NEXORA on your phone', 'NEXORA على تلفونك')}</h3>
    {state === 'install' && <>
      <p className="muted">{t('On iPhone, add NEXORA to your Home Screen to receive notifications (iOS 16.4 or later).', 'على الآيفون لازم تضيف NEXORA للشاشة الرئيسية عشان توصلك الإشعارات (iOS 16.4 أو أحدث).')}</p>
      <ol className="steps">
        <li>{t('Open this site in Safari', 'افتح الموقع بمتصفح Safari')}</li>
        <li>{t('Tap the Share button', 'اضغط زر المشاركة (المربع والسهم)')}</li>
        <li>{t('Choose “Add to Home Screen”, then “Add”', 'اختار «إضافة إلى الشاشة الرئيسية» ثم «إضافة»')}</li>
        <li>{t('Open NEXORA from the new icon, sign in, and turn on notifications', 'افتح NEXORA من الأيقونة الجديدة، سجّل دخولك، وفعّل الإشعارات')}</li>
      </ol>
    </>}
    {state === 'unsupported' && <p className="muted">{t('This browser does not support notifications.', 'هذا المتصفح لا يدعم الإشعارات.')}</p>}
    {state === 'unconfigured' && <p className="muted">{t('Phone notifications are not switched on for this site yet.', 'إشعارات الهاتف لسا مش مفعّلة على هذا الموقع.')}</p>}
    {state === 'off' && (token
      ? <button className="primary" onClick={turnOn}>{t('Turn on notifications', 'فعّل الإشعارات')}</button>
      : <a className="primary" href="/account">{t('Sign in to turn on notifications', 'سجّل دخولك لتفعيل الإشعارات')}</a>)}
    {state === 'on' && <>
      <Switch on={tournaments} onChange={toggleTournaments} label={t('New tournaments', 'البطولات الجديدة')} />
      <div className="inline-actions">
        <button className="ghost compact" onClick={test}>{t('Send a test', 'جرّب إشعار')}</button>
        <button className="ghost compact" onClick={async () => { await disablePush(token); setState('off'); }}>{t('Turn off on this device', 'أوقفها على هذا الجهاز')}</button>
      </div>
    </>}
    {result && <p role="status" className="muted">{result}</p>}
    {note && <p role="alert" className="form-error">{note}</p>}
  </div>;
}
