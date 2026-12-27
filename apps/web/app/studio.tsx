'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { request, send } from './lib/api';
import { useT } from './lib/use-t';

/** The streamer's own control room. */
export default function Studio({ token }: { token: string }) {
  const { t, locale, dir } = useT();
  const [d, setD] = useState<any>(null);
  const [channel, setChannel] = useState<any>(null);
  const [form, setForm] = useState({ displayName: '', bio: '' });
  const [post, setPost] = useState('');
  const [event, setEvent] = useState({ title: '', startsAt: '' });
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const x = await request('/creator/studio', token);
      setD(x); setForm({ displayName: x.profile?.displayName || x.username, bio: x.profile?.bio || '' });
      request(`/streamers/${encodeURIComponent(x.username)}`, '').then(setChannel).catch(() => {});
    } catch (e: any) { setMessage(e.message); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function run(path: string, method: string, body?: unknown, done = t('Saved', 'تم الحفظ')) {
    setMessage('');
    try { await send(path, token, method, body); setMessage(done); await load(); return true; }
    catch (e: any) { setMessage(e.message); return false; }
  }
  async function publish(e: FormEvent) {
    e.preventDefault();
    if (await run('/announcements', 'POST', { body: post }, t('Published and followers notified', 'انتشر وانبعت إشعار للمتابعين'))) setPost('');
  }
  async function plan(e: FormEvent) {
    e.preventDefault();
    if (await run('/feature-items/STREAM_SCHEDULE', 'POST', { title: event.title, startsAt: new Date(event.startsAt).toISOString() })) setEvent({ title: '', startsAt: '' });
  }
  const when = (x: string) => new Date(x).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const remove = (path: string) => { if (window.confirm(t('Delete this permanently?', 'تحذف هذا نهائيًا؟'))) run(path, 'DELETE', undefined, t('Deleted', 'انحذف')); };

  if (!d) return <p className="muted" data-no-translate>{message || t('Loading…', 'جارِ التحميل…')}</p>;
  const page = `/streamer?u=${encodeURIComponent(d.username)}`;

  return <div className="studio" data-no-translate dir={dir}>
    <div className="head-actions">
      <a className="primary" href={page}>{t('Open my page', 'افتح صفحتي')}</a>
      <button className="ghost" onClick={() => navigator.clipboard.writeText(window.location.origin + page).then(() => setMessage(t('Link copied', 'انتسخ الرابط')))}>{t('Copy my link', 'انسخ رابطي')}</button>
      <button className="ghost" onClick={() => run('/auth/kick/events/sync', 'POST', {}, t('Kick events refreshed', 'تحدّثت أحداث Kick'))}>{t('Refresh Kick events', 'تحديث أحداث Kick')}</button>
    </div>
    {message && <p role="status" className="muted">{message}</p>}
    <div className="stats-grid">
      <div className="stat-card"><b>{d.total}</b><span>{t('Followers', 'المتابعين')}</span></div>
      <div className="stat-card"><b>{d.alerts}</b><span>{t('Get live alerts', 'مفعّلين إشعار البث')}</span></div>
      <div className="stat-card"><b>{channel?.stats.streams ?? 0}</b><span>{t('Streams in 30 days', 'بث خلال 30 يوم')}</span></div>
      <div className="stat-card"><b>{channel?.stats.hours ?? 0}</b><span>{t('Hours live', 'ساعات البث')}</span></div>
    </div>

    <form className="form-card" onSubmit={e => { e.preventDefault(); run('/creator/studio', 'PATCH', form); }}>
      <h3>{t('My channel', 'قناتي')}</h3>
      <label>{t('Channel name', 'اسم القناة')}<input required maxLength={60} value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })} /></label>
      <label>{t('About me', 'نبذة عني')}<textarea maxLength={500} value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })} /></label>
      <button className="primary">{t('Save', 'احفظ')}</button>
    </form>

    <div className="form-card"><h3>{t('Announce to followers', 'إعلان للمتابعين')}</h3>
      <form className="announce" onSubmit={publish}><textarea required maxLength={500} value={post} onChange={e => setPost(e.target.value)} placeholder={t('Tell your followers something', 'احكي لمتابعينك إشي')} /><button className="primary">{t('Publish and notify', 'انشر وابعت إشعار')}</button></form>
      {d.announcements.map((a: any) => <div className="review-row" key={a.id}><div><b>{a.body}</b><small>{when(a.createdAt)}</small></div><button className="ghost compact" onClick={() => remove(`/announcements/${a.id}`)}>{t('Delete', 'احذف')}</button></div>)}
    </div>

    <div className="form-card"><h3>{t('Stream schedule', 'مواعيد البث')}</h3>
      <form className="form-grid" onSubmit={plan}>
        <label>{t('Title', 'العنوان')}<input required maxLength={120} value={event.title} onChange={e => setEvent({ ...event, title: e.target.value })} /></label>
        <label>{t('Date and time', 'التاريخ والوقت')}<input required type="datetime-local" value={event.startsAt} onChange={e => setEvent({ ...event, startsAt: e.target.value })} /></label>
        <button className="primary">{t('Add and notify', 'ضيف وابعت إشعار')}</button>
      </form>
      {d.schedule.map((x: any) => <div className="review-row" key={x.id}><div><b>{x.title}</b><small>{x.startsAt && when(x.startsAt)}</small></div><button className="ghost compact" onClick={() => remove(`/creator/studio/schedule/${x.id}`)}>{t('Delete', 'احذف')}</button></div>)}
    </div>

    <div className="form-card"><h3>{t('My clips', 'مقاطعي')}</h3>
      {d.shorts.map((x: any) => <div className="review-row" key={x.id}><div><b>{x.title}</b><small>{x.status} · ♥ {x._count.likes}</small></div><button className="ghost compact" onClick={() => remove(`/creator/studio/shorts/${x.id}`)}>{t('Delete', 'احذف')}</button></div>)}
      {!d.shorts.length && <p className="muted">{t('No clips yet. Add one from Zom Short.', 'ما في مقاطع لسا. ضيف من قسم Zom Short.')}</p>}
    </div>

    <div className="form-card"><h3>{t('Latest followers', 'آخر المتابعين')}</h3>
      {d.followers.map((f: any) => <div className="review-row" key={f.username}><a href={`/player?u=${encodeURIComponent(f.username)}`}>@{f.username}</a><small>{when(f.since)}</small></div>)}
      {!d.followers.length && <p className="muted">{t('No followers yet. Share your page link.', 'ما في متابعين لسا. شارك رابط صفحتك.')}</p>}
    </div>
  </div>;
}
