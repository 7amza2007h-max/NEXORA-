'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { request, send } from './lib/api';
import { useT } from './lib/use-t';

/** Owner, or an Admin holding badges.manage. The server enforces it; this only shows the controls. */
export default function BadgesAdmin({ token }: { token: string }) {
  const { t, dir } = useT();
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', icon: '🏆', color: '#ffc53d', description: '' });
  const [usernames, setUsernames] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const load = useCallback(() => request('/admin/badges', token).then(setRows).catch(e => setMessage(e.message)), [token]);
  useEffect(() => { load(); }, [load]);

  async function run(path: string, method: string, body?: unknown, done = t('Done', 'تم')) {
    setMessage('');
    try { await send(path, token, method, body); setMessage(done); await load(); return true; }
    catch (e: any) { setMessage(e.message); return false; }
  }
  async function create(e: FormEvent) {
    e.preventDefault();
    if (await run('/admin/badges', 'POST', form)) setForm(f => ({ ...f, name: '', description: '' }));
  }

  return <div className="admin-section" data-no-translate dir={dir}>
    <h3>{t('Badges', 'الشارات')}</h3>
    <form onSubmit={create}>
      <div className="form-grid">
        <label>{t('Name', 'الاسم')}<input required maxLength={40} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label>{t('Icon (emoji)', 'الأيقونة (إيموجي)')}<input required maxLength={8} value={form.icon} onChange={e => setForm({ ...form, icon: e.target.value })} /></label>
        <label>{t('Colour', 'اللون')}<input type="color" value={form.color} onChange={e => setForm({ ...form, color: e.target.value })} /></label>
        <label>{t('Description', 'الوصف')}<input maxLength={300} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
      </div>
      <button className="primary">{t('Create badge', 'أنشئ الشارة')}</button>
    </form>
    {message && <p role="status" className="muted">{message}</p>}
    {rows.map(b => <div className="badge-admin" key={b.id}>
      <ul className="badges"><li style={{ ['--badge' as any]: b.color }}><i>{b.icon}</i>{b.name}</li></ul>
      <div className="inline-actions">
        <input aria-label={t('Username', 'اسم المستخدم')} placeholder={t('Username', 'اسم المستخدم')} value={usernames[b.id] || ''} onChange={e => setUsernames({ ...usernames, [b.id]: e.target.value })} />
        <button className="primary compact" onClick={() => run(`/admin/badges/${b.id}/grant`, 'POST', { username: usernames[b.id] }, t('Badge granted', 'انمنحت الشارة'))}>{t('Grant', 'امنح')}</button>
        <button className="ghost compact" onClick={() => { if (window.confirm(t('Delete this badge from everyone?', 'تحذف الشارة من الجميع؟'))) run(`/admin/badges/${b.id}`, 'DELETE'); }}>{t('Delete', 'احذف')}</button>
      </div>
      <div className="chips">{b.holders.map(({ user }: any) => <button className="chip" key={user.id} onClick={() => run(`/admin/badges/${b.id}/holders/${user.id}`, 'DELETE')} title={t('Remove', 'اسحبها')}>@{user.username} ✕</button>)}</div>
    </div>)}
  </div>;
}
