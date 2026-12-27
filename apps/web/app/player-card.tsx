'use client';

import type { PointerEvent } from 'react';
import { useState } from 'react';
import { useT } from './lib/use-t';

export function BadgeRow({ badges }: { badges: any[] }) {
  if (!badges?.length) return null;
  return <ul className="badges">{badges.map(({ badge }) =>
    <li key={badge.id} style={{ ['--badge' as any]: badge.color }} title={badge.description || badge.name}><i>{badge.icon}</i>{badge.name}</li>)}</ul>;
}

export const xpOf = (p: any) => (p.levels?.gamingXp || 0) + (p.levels?.watchingXp || 0) + (p.levels?.communityXp || 0);
export const levelOf = (p: any) => Math.floor(Math.sqrt(xpOf(p) / 100)) + 1;

/** The card drawn to a 1080×1350 image, so it can be posted as a story. No remote images: they would taint the canvas. */
async function drawCard(p: any, labels: { level: string; followers: string }) {
  await document.fonts.ready;
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
  const g = c.getContext('2d')!;
  const back = g.createLinearGradient(0, 0, 1080, 1350);
  back.addColorStop(0, '#0b2a46'); back.addColorStop(.5, '#1c1147'); back.addColorStop(1, '#3d0d36');
  g.fillStyle = back; g.fillRect(0, 0, 1080, 1350);
  g.strokeStyle = '#27d3ff'; g.lineWidth = 6; g.strokeRect(45, 45, 990, 1260);
  g.textAlign = 'center'; g.fillStyle = '#eef0ff';
  const font = (size: number) => { g.font = `800 ${size}px Alexandria, 'IBM Plex Sans Arabic', sans-serif`; };
  font(44); g.fillText('NEXORA', 540, 150);
  g.beginPath(); g.arc(540, 390, 150, 0, Math.PI * 2); g.fillStyle = '#8b5cff'; g.fill();
  // Only an uploaded picture (a data: URL) is drawn; a remote one would block saving the image.
  const picture = p.profile?.avatarUrl?.startsWith('data:') ? await new Promise<HTMLImageElement | null>(ok => {
    const img = new Image(); img.onload = () => ok(img); img.onerror = () => ok(null); img.src = p.profile.avatarUrl;
  }) : null;
  if (picture) { g.save(); g.clip(); g.drawImage(picture, 390, 240, 300, 300); g.restore(); }
  else { g.fillStyle = '#fff'; font(150); g.fillText(p.username.slice(0, 1).toUpperCase(), 540, 445); }
  font(72); g.fillText(p.username, 540, 660, 900);
  font(38); g.fillStyle = '#bdeeff'; g.fillText(`${labels.level} ${levelOf(p)}   •   ${p._count.followers} ${labels.followers}`, 540, 735, 900);
  p.userGames.slice(0, 3).forEach((x: any, i: number) => { g.fillStyle = '#c9cbf0'; g.fillText(`${x.game.name}${x.rank ? ` — ${x.rank}` : ''}`, 540, 830 + i * 58, 900); });
  p.badges.slice(0, 6).forEach(({ badge }: any, i: number) => {
    const x = 270 + (i % 3) * 270, y = 1060 + Math.floor(i / 3) * 140;
    g.fillStyle = badge.color; font(64); g.fillText(badge.icon, x, y);
    g.fillStyle = '#eef0ff'; font(26); g.fillText(badge.name, x, y + 45, 240);
  });
  return new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('image'))), 'image/png'));
}

export default function PlayerCard({ player: p }: { player: any }) {
  const { t, locale } = useT();
  const [error, setError] = useState('');
  function tilt(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    e.currentTarget.style.setProperty('--rx', `${(0.5 - y) * 16}deg`);
    e.currentTarget.style.setProperty('--ry', `${(x - 0.5) * 16}deg`);
    e.currentTarget.style.setProperty('--px', `${x * 100}%`);
    e.currentTarget.style.setProperty('--py', `${y * 100}%`);
  }
  const rest = (e: PointerEvent<HTMLDivElement>) => { for (const k of ['--rx', '--ry']) e.currentTarget.style.setProperty(k, '0deg'); };
  async function save() {
    setError('');
    try {
      const blob = await drawCard(p, { level: t('Level', 'المستوى'), followers: t('followers', 'متابع') });
      const file = new File([blob], `nexora-${p.username}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5_000);
    } catch (e: any) { if (e.name !== 'AbortError') setError(t('Could not create the image.', 'ما قدرنا نعمل الصورة.')); }
  }
  const role = p.role === 'OWNER' ? t('Owner', 'المالك') : p.role === 'ADMIN' ? t('Admin', 'إدارة') : p.role === 'CREATOR' ? t('Streamer', 'ستريمر') : t('Player', 'لاعب');

  return <div className="card-wrap" data-no-translate>
    <div className="player-card" onPointerMove={tilt} onPointerLeave={rest}>
      <div className="pc-top"><span>NEXORA</span><span>{role}</span></div>
      <div className="big-avatar">{p.profile?.avatarUrl ? <img src={p.profile.avatarUrl} alt="" /> : p.username.slice(0, 1).toUpperCase()}</div>
      <h1>{p.username}</h1>
      {p.profile?.country && <p>{p.profile.country}</p>}
      <dl>
        <div><dt>{t('Level', 'المستوى')}</dt><dd>{levelOf(p)}</dd></div>
        <div><dt>XP</dt><dd>{xpOf(p)}</dd></div>
        <div><dt>{t('Followers', 'المتابعين')}</dt><dd>{p._count.followers}</dd></div>
      </dl>
      {p.userGames.length > 0 && <ul className="pc-games">{p.userGames.slice(0, 4).map((x: any) => <li key={x.id}><b>{x.game.name}</b><span>{x.rank || x.platform || ''}</span></li>)}</ul>}
      <BadgeRow badges={p.badges} />
      <small>{t('Member since', 'عضو من')} {new Date(p.createdAt).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</small>
    </div>
    <button className="primary" onClick={save}>{t('Save card image', 'احفظ البطاقة كصورة')}</button>
    {error && <p role="alert" className="form-error">{error}</p>}
  </div>;
}
