'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import Icon from './icons';

type Item = { name: string; icon: string; label: string };
const GROUPS: [string, string[]][] = [
  ['Play', ['Games Library', 'Find Squad', 'Gamer Match', 'Tournaments', 'Challenges', 'Game Radar']],
  ['Watch', ['Live Now', 'Streamers', 'Zom Short', 'Watch Party', 'Clip Battle', 'Stream Schedule']],
  ['Community', ['Communities', 'Messages', 'Voice Rooms', 'Talent Arena', 'Gaming Market']],
  ['You', ['My Profile', 'Notifications', 'Settings', 'Creator Dashboard', 'Admin Dashboard']]
];
const TABS = ['Home', 'Live Now', 'Tournaments', 'Messages'];

export default function Nav({ sections, active, onOpen, footer }:
  { sections: Item[]; active: string; onOpen: (s: string) => void; footer: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const known = new Set(['Home', ...GROUPS.flatMap(g => g[1])]);
  const groups: [string, Item[]][] = [
    ['', sections.filter(s => s.name === 'Home')],
    ...GROUPS.map(([title, names]) => [title, sections.filter(s => names.includes(s.name))] as [string, Item[]]),
    ['More', sections.filter(s => !known.has(s.name))]
  ];
  const go = (name: string) => { setOpen(false); setQuery(''); onOpen(name); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); setOpen(true); search.current?.focus(); }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  // Match on what is on screen, so searching works in both languages.
  useEffect(() => {
    const q = query.trim().toLocaleLowerCase();
    list.current?.querySelectorAll<HTMLElement>('.nav').forEach(b => { b.hidden = !!q && !b.textContent!.toLocaleLowerCase().includes(q); });
    list.current?.querySelectorAll<HTMLElement>('.nav-group').forEach(g => { g.hidden = !g.querySelector('.nav:not([hidden])'); });
  }, [query, sections]);

  return <>
    <aside className={open ? 'dock glass open' : 'dock glass'}>
      <button className="brand" onClick={() => go('Home')}><img src="/icon-192.png" alt="" /><b data-no-translate>NEXORA</b></button>
      <input ref={search} className="dock-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search sections" aria-label="Search sections"
        onKeyDown={e => { if (e.key === 'Enter') list.current?.querySelector<HTMLButtonElement>('.nav:not([hidden])')?.click(); }} />
      <div className="dock-list" ref={list}>{groups.filter(g => g[1].length).map(([title, items]) => <div className="nav-group" key={title || 'home'}>
        {title && <div className="nav-label">{title}</div>}
        {items.map(s => <button key={s.name} className={active === s.name ? 'nav active' : 'nav'} aria-current={active === s.name ? 'page' : undefined} onClick={() => go(s.name)}>
          <Icon name={s.name} />{s.label}
        </button>)}
      </div>)}</div>
      <div className="side-foot"><span className="pulse" /> {footer}</div>
    </aside>
    <nav className="tabbar glass" aria-label="Main">
      {TABS.map(name => sections.find(s => s.name === name)).filter(Boolean).map(s => <button key={s!.name} className={!open && active === s!.name ? 'active' : ''} onClick={() => go(s!.name)}>
        <Icon name={s!.name} /><small>{s!.label}</small>
      </button>)}
      <button className={open ? 'active' : ''} aria-expanded={open} onClick={() => setOpen(v => !v)}><Icon name="Menu" /><small>Menu</small></button>
    </nav>
  </>;
}
