'use client';

import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { request, send } from './lib/api';
import { useT } from './lib/use-t';

/** Centre-crops to a 256px square JPEG, small enough to store with the profile. */
async function shrink(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const side = Math.min(img.width, img.height);
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#07060f'; g.fillRect(0, 0, 256, 256);
    g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}

export default function AccountEditor({ user, token, onChanged }: { user: any; token: string; onChanged: () => void }) {
  const { t, dir } = useT();
  const [username, setUsername] = useState<string>(user.username);
  const [avatar, setAvatar] = useState<string>(user.profile?.avatarUrl || '');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { request('/me', token).then(me => { setUsername(me.username); setAvatar(me.profile?.avatarUrl || ''); }).catch(() => {}); }, [token]);

  async function save(body: Record<string, unknown>) {
    setBusy(true); setMessage('');
    try { await send('/me/account', token, 'PATCH', body); setMessage(t('Saved', 'تم الحفظ')); onChanged(); return true; }
    catch (e: any) { setMessage(e.message); return false; }
    finally { setBusy(false); }
  }
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    let next: string;
    try { next = await shrink(file); }
    catch { return setMessage(t('Could not read this picture. Try another one.', 'ما قدرنا نقرأ الصورة. جرّب صورة ثانية.')); }
    if (await save({ avatar: next })) setAvatar(next);
  }
  const submit = (e: FormEvent) => { e.preventDefault(); save({ username }); };

  return <form className="form-card" onSubmit={submit} data-no-translate dir={dir}>
    <h3>{t('My name and picture', 'اسمي وصورتي')}</h3>
    <div className="head-actions">
      <div className="big-avatar">{avatar ? <img src={avatar} alt="" /> : username.slice(0, 1).toUpperCase()}</div>
      <label className="ghost file-button">{t('Choose a picture', 'اختار صورة')}<input type="file" accept="image/*" disabled={busy} onChange={pick} /></label>
      {avatar && <button type="button" className="ghost compact" disabled={busy} onClick={async () => { if (await save({ avatar: null })) setAvatar(''); }}>{t('Remove picture', 'شيل الصورة')}</button>}
    </div>
    <label>{t('Username (English letters, numbers or _)', 'اسم المستخدم (أحرف إنجليزية أو أرقام أو _)')}
      <input required minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" value={username} onChange={e => setUsername(e.target.value)} /></label>
    <p className="muted">{t('Changing your name changes your page link.', 'تغيير الاسم بيغيّر رابط صفحتك.')}</p>
    <button className="primary" disabled={busy}>{t('Save name', 'احفظ الاسم')}</button>
    {message && <p role="status" className="muted">{message}</p>}
  </form>;
}
