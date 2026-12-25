'use client';
import { useCallback, useEffect, useState } from 'react';
import { request, send } from './lib/api';

export default function TournamentBracket({ id, token, canManage, onClose, onChanged }:
  { id: string; token: string; canManage: (t: any) => boolean; onClose: () => void; onChanged: () => void }) {
  const [t, setT] = useState<any>(null);
  const [scores, setScores] = useState<Record<string, [string, string]>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => request(`/tournaments/${id}`, token).then(setT).catch(e => setMessage(e.message)), [id, token]);
  useEffect(() => { setT(null); setMessage(''); load(); }, [load]);

  async function run(path: string, method: string, body?: unknown) {
    setBusy(true); setMessage('');
    try { setT(await send(path, token, method, body)); onChanged(); }
    catch (e: any) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  if (!t) return <div className="form-card">{message || 'Loading…'}</div>;
  const manage = canManage(t);
  const rounds = [...new Set<number>(t.matches.map((m: any) => m.round))];
  const final = t.matches.find((m: any) => m.round === rounds.length && m.status === 'COMPLETED');

  return <div className="form-card">
    <div className="section-head"><h3 data-no-translate>{t.title}</h3><button className="ghost compact" onClick={onClose}>Close</button></div>
    {message && <div className="notice" role="status">{message}</div>}
    <div className="permission-tags" data-no-translate>{t.teams.map((x: any) => <span className="status" key={x.id}>{x.name}</span>)}</div>
    {final && <p className="champion">🏆 <b data-no-translate>{final.scoreA > final.scoreB ? final.teamA : final.teamB}</b></p>}
    {!t.matches.length && manage && t.status === 'APPROVED' &&
      <button className="primary" disabled={busy || t.teams.length < 2} onClick={() => run(`/tournaments/${id}/bracket`, 'POST')}>Start tournament and draw bracket</button>}
    {!t.matches.length && !manage && <p className="muted">The bracket has not been drawn yet.</p>}
    <div className="bracket">{rounds.map(round => <div className="round" key={round}>
      <small>{t.matches.find((m: any) => m.round === round).label}</small>
      {t.matches.filter((m: any) => m.round === round).map((m: any) => {
        const ready = manage && t.status === 'LIVE' && m.teamA && m.teamB && m.status !== 'BYE';
        const value = scores[m.id] || [m.scoreA ?? '', m.scoreB ?? ''];
        return <div className="match" key={m.id}>
          {[m.teamA, m.teamB].map((team, i) => <div key={i} className={m.status === 'COMPLETED' && (i === 0 ? m.scoreA > m.scoreB : m.scoreB > m.scoreA) ? 'side win' : 'side'}>
            <span data-no-translate>{team || (m.status === 'BYE' ? '—' : 'TBD')}</span>
            {ready ? <input type="number" min="0" aria-label={`Score for ${team}`} value={value[i]}
              onChange={e => { const next = [...value] as [string, string]; next[i] = e.target.value; setScores(s => ({ ...s, [m.id]: next })); }} />
              : <b>{(i === 0 ? m.scoreA : m.scoreB) ?? ''}</b>}
          </div>)}
          {ready && <button className="ghost compact" disabled={busy || value[0] === '' || value[1] === ''}
            onClick={() => run(`/tournaments/${id}/matches/${m.id}`, 'PATCH', { scoreA: Number(value[0]), scoreB: Number(value[1]) })}>Save result</button>}
        </div>;
      })}
    </div>)}</div>
  </div>;
}
