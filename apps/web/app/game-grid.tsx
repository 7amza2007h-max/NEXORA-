'use client';
import { useState } from 'react';
import MorphWindow, { morph } from './morph-window';
import { peek, request } from './lib/api';

const hue = (name: string) => [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);

export default function GameGrid({ games, onOpen }: { games: any[]; onOpen: (section: string) => void }) {
  const [game, setGame] = useState<any>(null);
  const [cups, setCups] = useState<any[]>([]);
  function open(g: any, source: HTMLElement) {
    setCups((peek('/tournaments', '') || []).filter((t: any) => t.gameId === g.id));
    request('/tournaments', '').then(all => setCups(all.filter((t: any) => t.gameId === g.id))).catch(() => {});
    morph(() => setGame(g), source);
  }
  return <>
    <div className="game-grid">{games.map(g => <button className="game-tile" key={g.id} style={{ '--hue': hue(g.name) } as any} onClick={e => open(g, e.currentTarget)}>
      <span className="game-glyph" aria-hidden="true" data-no-translate>{g.name.slice(0, 1)}</span>
      <b data-no-translate>{g.name}</b>
    </button>)}</div>
    {game && <MorphWindow label={game.name} onClose={() => setGame(null)}>
      <div className="window-banner" style={{ '--hue': hue(game.name) } as any}><h2 data-no-translate>{game.name}</h2></div>
      <div className="hero-actions">
        <button className="primary" onClick={() => onOpen('Find Squad')}>Find your squad</button>
        <button className="ghost" onClick={() => onOpen('Gamer Match')}>Match with players</button>
      </div>
      <h3>Tournaments</h3>
      {cups.length ? cups.map(c => <div className="review-row" key={c.id}><div><b data-no-translate>{c.title}</b></div><span className="status">{c.status}</span></div>)
        : <p className="muted">No tournaments for this game yet.</p>}
    </MorphWindow>}
  </>;
}
