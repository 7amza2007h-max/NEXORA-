'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Effects from '../effects';
import FollowButton from '../follow-button';
import { BadgeRow } from '../player-card';
import { request, send, TOKEN_KEY } from '../lib/api';
import { useT } from '../lib/use-t';

export default function StreamerPage() {
  const { t, locale, dir } = useT();
  const [username, setUsername] = useState('');
  const [token, setToken] = useState('');
  const [me, setMe] = useState<any>(null);
  const [s, setS] = useState<any>(null);
  const [error, setError] = useState('');
  const [post, setPost] = useState('');
  const [now, setNow] = useState(0);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    setUsername(new URLSearchParams(window.location.search).get('u') || '');
    const stored = localStorage.getItem(TOKEN_KEY) || '';
    setToken(stored); setNow(Date.now());
    if (stored) request('/me', stored).then(setMe).catch(() => {});
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(clock);
  }, []);

  const load = useCallback(() => {
    if (!username) return;
    request(`/streamers/${encodeURIComponent(username)}`, '').then(x => { setS(x); setError(''); }).catch(e => setError(e.message));
  }, [username]);
  // Refresh while the tab is visible, so going live or changing game shows up without a reload.
  useEffect(() => {
    load();
    const poll = window.setInterval(() => { if (!document.hidden) load(); }, 45_000);
    return () => window.clearInterval(poll);
  }, [load]);

  async function publish(e: FormEvent) {
    e.preventDefault();
    try { await send('/announcements', token, 'POST', { body: post }); setPost(''); load(); }
    catch (x: any) { setError(x.message); }
  }
  async function share() {
    const data = { title: `${s.creatorProfile.displayName} · NEXORA`, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); setShared(true); }
    } catch { /* the person closed the share sheet */ }
  }
  const when = (d: string) => new Date(d).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const countdown = (d: string) => {
    const minutes = Math.max(0, Math.round((new Date(d).getTime() - now) / 60_000));
    if (!minutes) return t('starting now', 'بيبدأ هلأ');
    const days = Math.floor(minutes / 1440), hours = Math.floor(minutes / 60) % 24;
    return days ? t(`in ${days}d ${hours}h`, `بعد ${days} يوم و ${hours} ساعة`) : t(`in ${hours}h ${minutes % 60}m`, `بعد ${hours} س و ${minutes % 60} د`);
  };

  if (!s) return <><Effects /><main className="public-page" data-no-translate dir={dir}>
    <a href="/#Streamers">{t('All streamers', 'كل الستريمرز')}</a>
    <p className="muted">{error || t('Loading…', 'جارِ التحميل…')}</p>
  </main></>;

  const name = s.creatorProfile.displayName;
  const mine = me?.id === s.id;
  const next = s.schedule[0];

  return <><Effects /><main className="public-page" data-no-translate dir={dir}>
    <nav className="public-nav"><a href="/#Streamers">{t('All streamers', 'كل الستريمرز')}</a><a href="/">NEXORA</a></nav>

    <section className={`live-stage${s.stream ? ' is-live' : ''}`}>
      {s.kickSlug
        ? <iframe src={`https://player.kick.com/${encodeURIComponent(s.kickSlug)}`} title={`${name} Kick`} allow="autoplay; fullscreen" allowFullScreen />
        : <p className="muted">{t('No Kick channel is linked yet.', 'ما في قناة Kick مربوطة لسا.')}</p>}
    </section>

    <header className="streamer-head">
      <div className="big-avatar">{s.profile?.avatarUrl ? <img src={s.profile.avatarUrl} alt="" /> : name.slice(0, 1).toUpperCase()}</div>
      <div className="who">
        <h1>{name} <span className="verified" title={t('Verified streamer', 'ستريمر موثّق')}>✓</span></h1>
        <p>@{s.username} · {s.followers} {t('followers', 'متابع')}</p>
        {s.stream
          ? <p className="live-line"><b>● {t('LIVE', 'مباشر')}</b> {s.stream.title}{s.stream.gameName ? ` · ${s.stream.gameName}` : ''}</p>
          : next ? <p className="live-line">{t('Next stream', 'البث الجاي')} {countdown(next.startsAt)}</p> : <p className="muted">{t('Offline right now', 'مش فاتح بث هلأ')}</p>}
      </div>
      <div className="head-actions">
        {!mine && <FollowButton userId={s.id} token={token} streamer onCount={d => setS((x: any) => ({ ...x, followers: x.followers + d }))} />}
        <button className="ghost" onClick={share}>{shared ? t('Link copied', 'انتسخ الرابط') : t('Share page', 'شارك الصفحة')}</button>
        {s.kickSlug && <a className="ghost" href={`https://kick.com/${encodeURIComponent(s.kickSlug)}`} target="_blank" rel="noopener noreferrer">{t('Chat on Kick', 'الشات على Kick')}</a>}
      </div>
    </header>
    {error && <p role="alert" className="form-error">{error}</p>}
    <BadgeRow badges={s.badges} />
    {(s.creatorProfile.bio || s.profile?.bio) && <p className="bio">{s.creatorProfile.bio || s.profile.bio}</p>}

    <div className="stats-grid">
      <div className="stat-card"><b>{s.stats.streams}</b><span>{t('Streams in 30 days', 'بث خلال 30 يوم')}</span></div>
      <div className="stat-card"><b>{s.stats.hours}</b><span>{t('Hours live', 'ساعات البث')}</span></div>
      <div className="stat-card"><b>{s.stats.games.join('، ') || '—'}</b><span>{t('Most played', 'أكثر ألعابه')}</span></div>
    </div>

    <section className="block">
      <h2>{t('Announcements', 'الإعلانات')}</h2>
      {mine && <form className="announce" onSubmit={publish}>
        <textarea value={post} onChange={e => setPost(e.target.value)} maxLength={500} required placeholder={t('Tell your followers something', 'احكي لمتابعينك إشي')} />
        <button className="primary">{t('Publish and notify', 'انشر وابعت إشعار')}</button>
      </form>}
      {s.announcements.map((a: any) => <article className="note" key={a.id}><p>{a.body}</p><small>{when(a.createdAt)}</small>
        {mine && <button className="ghost compact" onClick={() => send(`/announcements/${a.id}`, token, 'DELETE').then(load)}>{t('Delete', 'احذف')}</button>}</article>)}
      {!s.announcements.length && <p className="muted">{t('No announcements yet.', 'ما في إعلانات لسا.')}</p>}
    </section>

    {s.schedule.length > 0 && <section className="block"><h2>{t('Schedule', 'مواعيد البث')}</h2>
      {s.schedule.map((x: any) => <div className="review-row" key={x.id}><b>{x.title}</b><span>{when(x.startsAt)}</span></div>)}</section>}

    {s.shorts.length > 0 && <section className="block"><h2>Shorts</h2><div className="short-strip">
      {s.shorts.map((x: any) => <figure key={x.id}>{/\.(mp4|webm)(\?|$)/i.test(x.mediaUrl)
        ? <video src={x.mediaUrl} controls playsInline preload="metadata" />
        : <a href={x.mediaUrl} target="_blank" rel="noopener noreferrer">▶</a>}<figcaption>{x.title}</figcaption></figure>)}
    </div></section>}

    {s.tournaments.length > 0 && <section className="block"><h2>{t('Tournaments', 'البطولات')}</h2>
      {s.tournaments.map((x: any) => <a className="review-row" href="/#Tournaments" key={x.id}><b>{x.title}</b><span>{x.game.name}</span><span className="status">{x.status}</span></a>)}</section>}

    {s.sessions.length > 0 && <section className="block"><h2>{t('Recent streams', 'آخر البثوث')}</h2>
      {s.sessions.map((x: any) => <div className="review-row" key={x.id}><b>{x.title}</b><span>{x.gameName}</span><small>{when(x.startedAt)}</small></div>)}</section>}

    <p><a href={`/player?u=${encodeURIComponent(s.username)}`}>{t('View player card', 'شوف بطاقة اللاعب')}</a></p>
  </main></>;
}
