'use client';

import { useCallback, useEffect, useState } from 'react';
import { request, send } from './lib/api';
import { useT } from './lib/use-t';

/** Owner only. The server enforces it; this only shows the controls. */
export default function OwnerContent({ token, onChanged }: { token: string; onChanged: () => void }) {
  const { t, locale, dir } = useT();
  const [type, setType] = useState('tournaments');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [message, setMessage] = useState('');
  const types: [string, string][] = [['tournaments', t('Tournaments', 'البطولات')], ['notifications', t('Notifications', 'الإشعارات')], ['announcements', t('Announcements', 'الإعلانات')],
    ['shorts', 'Shorts'], ['posts', t('Community posts', 'منشورات المجتمعات')], ['communities', t('Communities', 'المجتمعات')], ['squad', t('Squad posts', 'طلبات الفرق')],
    ['items', t('Challenges, rooms and schedule', 'التحديات والغرف والمواعيد')], ['streams', t('Stream links', 'روابط البث')], ['games', t('Games', 'الألعاب')], ['users', t('Accounts', 'الحسابات')]];
  const renamable = ['tournaments', 'shorts', 'squad', 'communities', 'items', 'streams'];

  const load = useCallback(() => request(`/owner/content/${type}?q=${encodeURIComponent(q)}`, token).then(setRows).catch(e => setMessage(e.message)), [type, q, token]);
  useEffect(() => { const wait = window.setTimeout(load, 300); return () => window.clearTimeout(wait); }, [load]);

  async function run(path: string, method: string, body?: unknown) {
    setMessage('');
    try { await send(path, token, method, body); setMessage(t('Done', 'تم')); await load(); onChanged(); }
    catch (e: any) { setMessage(e.message); }
  }
  function remove(row: any) {
    if (type === 'users') {
      if (window.prompt(t(`This cannot be undone. Type ${row.title} to remove the account.`, `هذا لا يمكن التراجع عنه. اكتب ${row.title} لحذف الحساب.`)) !== row.title) return;
    } else if (!window.confirm(t(`Delete “${row.title}” permanently?`, `تحذف «${row.title}» نهائيًا؟`))) return;
    run(`/owner/content/${type}/${encodeURIComponent(row.id)}`, 'DELETE');
  }
  function rename(row: any) {
    const title = window.prompt(t('New name', 'الاسم الجديد'), row.title);
    if (title && title !== row.title) run(`/owner/content/${type}/${encodeURIComponent(row.id)}`, 'PATCH', { title });
  }

  return <div className="admin-section" data-no-translate dir={dir}>
    <h3>{t('Control all content', 'التحكم بكل المحتوى')}</h3>
    <div className="chips">{types.map(([key, label]) => <button type="button" key={key} className="chip" aria-pressed={type === key} onClick={() => { setType(key); setRows([]); setMessage(''); }}>{label}</button>)}</div>
    <input type="search" value={q} maxLength={60} aria-label={t('Search', 'بحث')} placeholder={t('Search', 'بحث')} onChange={e => setQ(e.target.value)} />
    {type === 'notifications' && <p className="muted">{t('Deleting removes it from everyone’s list. A phone alert already delivered cannot be recalled.', 'الحذف بيشيله من قائمة الكل. إشعار الهاتف اللي وصل ما بينسحب.')}</p>}
    {message && <p role="status" className="muted">{message}</p>}
    {rows.map(row => <div className="review-row" key={row.id}>
      <div><b>{row.title}</b><small>{[row.sub, row.createdAt && new Date(row.createdAt).toLocaleDateString(locale)].filter(Boolean).join(' · ')}</small></div>
      <div className="inline-actions">
        {renamable.includes(type) && <button className="ghost compact" onClick={() => rename(row)}>{t('Rename', 'عدّل الاسم')}</button>}
        <button className="ghost compact danger" onClick={() => remove(row)}>{t('Delete', 'احذف')}</button>
      </div>
    </div>)}
    {!rows.length && <p className="muted">{t('Nothing here.', 'ما في إشي هون.')}</p>}
  </div>;
}
