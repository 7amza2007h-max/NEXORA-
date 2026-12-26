'use client';
import Effects from '../effects';
import { FormEvent, useCallback, useEffect, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function CreatorPage() {
  const [role, setRole] = useState('');
  const [mine, setMine] = useState<any>(null);
  const [kickLinked, setKickLinked] = useState(false);
  const [kickBusy, setKickBusy] = useState(false);
  const [queue, setQueue] = useState<any[]>([]);
  const [msg, setMsg] = useState('');

  const call = useCallback(async (path: string, method = 'GET', body?: object) => {
    const r = await fetch(API + path, { method, body: body && JSON.stringify(body), headers: {
      'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('nexora_access_token')}` } });
    const text = await r.text(), data = text ? JSON.parse(text) : null;
    if (!r.ok) throw new Error(String(data?.message || r.status));
    return data;
  }, []);

  const load = useCallback(async () => {
    try {
      const me = await call('/me'); setRole(me.role);
      setKickLinked((me.connectedAccounts || []).some((x: any) => x.provider === 'KICK'));
      if (['OWNER', 'ADMIN'].includes(me.role)) setQueue(await call('/creator-applications'));
      else setMine(await call('/creator-applications/me'));
    } catch { setMsg('سجّل الدخول أولاً، أو تأكد أن الخادم يعمل.'); }
  }, [call]);
  useEffect(() => { load(); }, [load]);
  // Returning from Kick: the account that started the link confirms it.
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('kick_link');
    if (!token) return;
    window.history.replaceState({}, '', window.location.pathname);
    call('/auth/kick/link/confirm', 'POST', { token })
      .then((r: any) => { setMsg(r.eventsSubscribed ? 'تم ربط حساب Kick وتفعيل تحديث البث التلقائي.' : 'تم ربط حساب Kick، لكن تعذّر الاشتراك في الأحداث. أعد المحاولة من الإعدادات.'); return load(); })
      .catch((e: any) => setMsg(e.message));
  }, [call, load]);

  async function run(p: Promise<unknown>) {
    try { await p; setMsg('تم الحفظ'); await load(); } catch (e: any) { setMsg(e.message); }
  }
  async function connectKick() {
    setKickBusy(true); setMsg('');
    try {
      const result: any = await call('/auth/kick/link/start', 'POST', {});
      if (!result?.url) throw new Error('Kick authorization URL was not returned');
      window.location.href = result.url;
    } catch (e: any) { setMsg(e.message || 'Could not start Kick linking'); setKickBusy(false); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run(call('/creator-applications', 'POST', Object.fromEntries(new FormData(e.currentTarget))));
  }
  const decide = (id: string, status: string) => {
    const reason = (document.getElementById('r' + id) as HTMLInputElement).value;
    run(call('/creator-applications/' + id, 'PATCH', { status, reason }));
  };

  return <><Effects/><main className="creator">
    <h1>اعتماد الستريمر</h1>
    <p role="status">{msg}</p>
    {mine && <p>حالة طلبك: <b>{mine.status}</b> {mine.reason}</p>}
    {role === 'USER' && <section style={{display:'grid',gap:12,maxWidth:620}}>
      <article style={{padding:14,border:'1px solid #39415c',borderRadius:12}}>
        <b>ربط حساب Kick إلزامي</b>
        <p>لا يمكنك إرسال طلب اعتماد Streamer قبل ربط حساب Kick والتحقق من ملكيته عبر تسجيل الدخول الرسمي.</p>
        {kickLinked ? <strong style={{color:'#42d7a3'}}>✓ حساب Kick موثّق ومربوط</strong> :
          <button type="button" disabled={kickBusy} onClick={connectKick}>{kickBusy?'جارٍ التحويل إلى Kick…':'ربط حساب Kick الآن'}</button>}
      </article>
      {kickLinked && (!mine || mine.status === 'REJECTED') && <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        <input name="channelName" placeholder="اسم قناة Kick" required minLength={3} />
        <input name="platform" type="hidden" value="KICK" />
        <input name="channelUrl" type="url" placeholder="https://kick.com/your-channel" required dir="ltr" />
        <textarea name="description" placeholder="عرّفنا عن محتواك وخبرتك (20 حرفاً على الأقل)" required minLength={20} />
        <button>إرسال طلب اعتماد الستريمر</button>
      </form>}
      {kickLinked && mine?.status === 'PENDING_REVIEW' && <p>طلبك قيد المراجعة حالياً.</p>}
    </section>}
    {['OWNER', 'ADMIN'].includes(role) && (queue.length === 0 ? <p>لا توجد طلبات معلقة.</p> : queue.map(a => <article key={a.id} style={{ display: 'grid', gap: 6 }}>
      <b>{a.channelName} ({a.user.username})</b>
      <a href={a.channelUrl} target="_blank" rel="noreferrer">{a.channelUrl}</a>
      <p>{a.description}</p>
      <input id={'r' + a.id} placeholder="سبب القرار (إلزامي للرفض)" />
      <button onClick={() => decide(a.id, 'APPROVED')}>قبول</button>
      <button onClick={() => decide(a.id, 'REJECTED')}>رفض</button>
    </article>))}
  </main></>;
}
