'use client';
import { useEffect, useState } from 'react';
import Hero3D from './hero3d';
import { byPopularity } from './lib/catalog';
import GameGrid from './game-grid';
import { peek, request } from './lib/api';

function usePublic(path: string) {
  const [rows, setRows] = useState<any[] | null>(() => peek(path, '') ?? null);
  useEffect(() => { request(path, '').then(setRows).catch(() => setRows([])); }, [path]);
  return rows;
}

export default function Home({ user, games, onOpen }: { user: any; games: any[]; onOpen: (s: string) => void }) {
  const live = usePublic('/live-now');
  const cups = usePublic('/tournaments');
  return <div className="home">
    <section className="stage">
      <div className="stage-copy">
        <h1 className="headline"><span>Play together.</span> <span>Rise together.</span></h1>
        <p>Your gaming identity, streaming community, squads and tournaments — connected in one place.</p>
        <div className="hero-actions">
          {user ? <button className="primary" onClick={() => onOpen('Find Squad')}>Find your squad</button>
            : <a className="primary" href="/account">Join NEXORA</a>}
          <button className="ghost" onClick={() => onOpen('Live Now')}>Watch live streams</button>
        </div>
      </div>
      <Hero3D />
    </section>

    <section className="band">
      <header><h2>On air now</h2><button className="link-button" onClick={() => onOpen('Streamers')}>All streamers</button></header>
      {live === null ? <div className="loading-bar" /> : live.length ? <div className="rail">{live.map(u => {
        const stream = u.streams[0];
        return <a className="live-tile" key={u.id} href={stream.streamUrl} target="_blank" rel="noreferrer">
          <span className="live-dot">LIVE</span>
          <b data-no-translate>{u.creatorProfile?.displayName || u.username}</b>
          <small data-no-translate>{stream.title}</small>
        </a>;
      })}</div> : <div className="quiet">
        <p>Nobody is live right now. Approved streamers appear here the moment their Kick stream starts.</p>
        <button className="ghost" onClick={() => onOpen(user ? 'Settings' : 'Streamers')}>{user ? 'Connect Kick' : 'Meet the streamers'}</button>
      </div>}
    </section>

    {!!games.length && <section className="band">
      <header><h2>Pick your game</h2><button className="link-button" onClick={() => onOpen('Games Library')}>All games</button></header>
      <GameGrid games={[...games].sort(byPopularity).slice(0, 8)} onOpen={onOpen} />
    </section>}

    <section className="band">
      <header><h2>Tournaments</h2><button className="link-button" onClick={() => onOpen('Tournaments')}>All tournaments</button></header>
      {cups === null ? <div className="loading-bar" /> : cups.length ? <div className="cup-list">{cups.slice(0, 5).map(c =>
        <button className="cup-row" key={c.id} onClick={() => onOpen('Tournaments')}>
          <b data-no-translate>{c.title}</b><span data-no-translate>{c.game?.name}</span>
          <span data-no-translate>{c._count?.teams || 0} / {c.maxTeams}</span><span className="status">{c.status}</span>
        </button>)}</div> : <div className="quiet"><p>No tournaments are open yet. New brackets show up here after review.</p></div>}
    </section>
  </div>;
}
