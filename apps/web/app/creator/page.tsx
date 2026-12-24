'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export default function CreatorPage() {
  const [role, setRole] = useState('');
  const [mine, setMine] = useState<any>(null);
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
      if (['OWNER', 'ADMIN'].includes(me.role)) setQueue(await call('/creator-applications'));
      else setMine(await call('/creator-applications/me'));
    } catch { setMsg('سجّل الدخول أولاً، أو تأكد أن الخادم يعمل.'); }
  }, [call]);
  useEffect(() => { load(); }, [load]);

  async function run(p: Promise<unknown>) {
    try { await p; setMsg('تم الحفظ'); await load(); } catch (e: any) { setMsg(e.message); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run(call('/creator-applications', 'POST', Object.fromEntries(new FormData(e.currentTarget))));
  }
  const decide = (id: string, status: string) => {
    const reason = (document.getElementById('r' + id) as HTMLInputElement).value;
    run(call('/creator-applications/' + id, 'PATCH', { status, reason }));
  };

  return <main className="creator">
    <h1>اعتماد الستريمر</h1>
    <p role="status">{msg}</p>
    {mine && <p>حالة طلبك: <b>{mine.status}</b> {mine.reason}</p>}
    {role === 'USER' && (!mine || mine.status === 'REJECTED') && <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
      <input name="channelName" placeholder="اسم القناة" required minLength={3} />
      <select name="platform"><option>KICK</option><option>TWITCH</option><option>YOUTUBE</option></select>
      <input name="channelUrl" type="url" placeholder="https://" required dir="ltr" />
      <textarea name="description" placeholder="وصف المحتوى (20 حرفاً على الأقل)" required minLength={20} />
      <button>إرسال الطلب</button>
    </form>}
    {['OWNER', 'ADMIN'].includes(role) && (queue.length === 0 ? <p>لا توجد طلبات معلقة.</p> : queue.map(a => <article key={a.id} style={{ display: 'grid', gap: 6 }}>
      <b>{a.channelName} ({a.user.username})</b>
      <a href={a.channelUrl} target="_blank" rel="noreferrer">{a.channelUrl}</a>
      <p>{a.description}</p>
      <input id={'r' + a.id} placeholder="سبب القرار (إلزامي للرفض)" />
      <button onClick={() => decide(a.id, 'APPROVED')}>قبول</button>
      <button onClick={() => decide(a.id, 'REJECTED')}>رفض</button>
    </article>))}
  </main>;
}
