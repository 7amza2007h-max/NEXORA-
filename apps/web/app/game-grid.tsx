'use client';
import { useState } from 'react';
import MorphWindow, { morph } from './morph-window';
import { peek, request } from './lib/api';
import { byPopularity, CATALOG } from './lib/catalog';
import GameCover from './game-cover';
import { useT } from './lib/use-t';

const hue = (name: string) => [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);

export default function GameGrid({ games, onOpen, browse }: { games: any[]; onOpen: (section: string) => void; browse?: boolean }) {
  const { t, dir } = useT();
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState('');
  const shown = [...games].sort(byPopularity).filter(g =>
    g.name.toLowerCase().includes(query.trim().toLowerCase()) && (!platform || CATALOG[g.name]?.[0].includes(platform)));
  const [game, setGame] = useState<any>(null);
  const [cups, setCups] = useState<any[]>([]);
  function open(g: any, source: HTMLElement) {
    setCups((peek('/tournaments', '') || []).filter((t: any) => t.gameId === g.id));
    request('/tournaments', '').then(all => setCups(all.filter((t: any) => t.gameId === g.id))).catch(() => {});
    morph(() => setGame(g), source);
  }
  return <>
    {browse && <div className="game-filter" data-no-translate dir={dir}>
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label={t('Game name', 'اسم اللعبة')} placeholder={t('Search games', 'دوّر على لعبة')} />
      <div className="chips">{[['', t('All', 'الكل')], ['c', 'PC'], ['p', 'PlayStation'], ['m', t('Phone', 'التلفون')]].map(([key, label]) =>
        <button type="button" key={key} className="chip" aria-pressed={platform === key} onClick={() => setPlatform(key)}>{label}</button>)}</div>
      {!shown.length && <p className="muted">{t('No games match.', 'ما في لعبة بهذا الاسم.')}</p>}
    </div>}
    <div className="game-grid">{shown.map(g => <button className="game-tile" key={g.id} style={{ '--hue': hue(g.name) } as any} onClick={e => open(g, e.currentTarget)}>
      <GameCover name={g.name} />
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
