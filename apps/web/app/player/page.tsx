'use client';

import { useEffect, useState } from 'react';
import Effects from '../effects';
import FollowButton from '../follow-button';
import PlayerCard from '../player-card';
import { request, TOKEN_KEY } from '../lib/api';
import { useT } from '../lib/use-t';

export default function PlayerPage() {
  const { t, dir } = useT();
  const [player, setPlayer] = useState<any>(null);
  const [token, setToken] = useState('');
  const [myId, setMyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const username = new URLSearchParams(window.location.search).get('u') || '';
    const stored = localStorage.getItem(TOKEN_KEY) || '';
    setToken(stored);
    if (stored) request('/me', stored).then(m => setMyId(m.id)).catch(() => {});
    request(`/players/${encodeURIComponent(username)}`, '').then(setPlayer).catch(e => setError(e.message));
  }, []);

  return <><Effects /><main className="public-page narrow" data-no-translate dir={dir}>
    <nav className="public-nav"><a href="/">NEXORA</a></nav>
    {!player ? <p className="muted">{error || t('Loading…', 'جارِ التحميل…')}</p> : <>
      <PlayerCard player={player} />
      <div className="head-actions">
        {player.id !== myId && <FollowButton userId={player.id} token={token} streamer={player.creatorProfile?.status === 'ACTIVE'} />}
        {player.role === 'CREATOR' && player.creatorProfile?.status === 'ACTIVE' && <a className="ghost" href={`/streamer?u=${encodeURIComponent(player.username)}`}>{t('Watch channel', 'صفحة البث')}</a>}
      </div>
    </>}
  </main></>;
}
