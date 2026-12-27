'use client';

import { useEffect, useState } from 'react';
import { request, send } from './lib/api';
import { useT } from './lib/use-t';
import MorphWindow from './morph-window';
import PushSetup from './push-setup';
import Switch from './switch';

/** Follow, plus the per-person choice of which alerts to receive. */
export default function FollowButton({ userId, token, streamer, onCount }:
  { userId: string; token: string; streamer?: boolean; onCount?: (delta: number) => void }) {
  const { t, dir } = useT();
  const [state, setState] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [games, setGames] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState('');

  useEffect(() => { if (token) request(`/follows/${userId}`, token).then(setState).catch(() => setState({ following: false })); }, [userId, token]);
  useEffect(() => { if (open) request('/games', '').then(setGames).catch(() => {}); }, [open]);

  if (!token) return <a className="primary" href="/account">{t('Sign in to follow', 'سجّل دخولك للمتابعة')}</a>;
  if (!state) return null;

  const fail = (e: any) => setError(e.message);
  async function toggleFollow() {
    setError('');
    try {
      await send(`/follows/${userId}`, token, state.following ? 'DELETE' : 'POST');
      onCount?.(state.following ? -1 : 1);
      setState(await request(`/follows/${userId}`, token));
    } catch (e) { fail(e); }
  }
  async function save(patch: Record<string, unknown>) {
    const before = state;
    setState({ ...state, ...patch }); setError('');
    try { await send(`/follows/${userId}`, token, 'PATCH', patch); } catch (e) { setState(before); fail(e); }
  }
  const options: [string, string, string?][] = [
    ['nLive', t('Stream starts', 'بداية البث')],
    ['nCategory', t('Game changes', 'تغيير اللعبة'), t('When the live category changes', 'لما يتغير كاتيجوري البث')],
    ['nShorts', t('New Shorts', 'مقاطع Short الجديدة')],
    ['nTournaments', t('Tournaments', 'البطولات')],
    ['nAnnouncements', t('Announcements', 'الإعلانات')],
    ['nSchedule', t('Scheduled streams', 'مواعيد البث')],
    ['nTitle', t('Title changes', 'تغيير عنوان البث')]
  ];

  return <div className="follow" data-no-translate>
    <button className={state.following ? 'ghost' : 'primary'} onClick={toggleFollow} aria-pressed={state.following}>
      {state.following ? t('Following', 'تتابعه') : t('Follow', 'متابعة')}
    </button>
    {state.following && streamer && <button className="ghost" onClick={() => setOpen(true)}>🔔 {t('Choose notifications', 'اختار الإشعارات')}</button>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {open && <MorphWindow label={t('Choose notifications', 'اختار الإشعارات')} onClose={() => setOpen(false)}>
      <div dir={dir} data-no-translate>
        <div className="form-card">
          <h3>{t('Choose notifications', 'اختار الإشعارات')}</h3>
          {options.map(([k, label, hint]) => <Switch key={k} on={!!state[k]} label={label} hint={hint} onChange={v => save({ [k]: v })} />)}
          {state.nCategory && games.length > 0 && <fieldset className="chips">
            <legend>{t('Only for these games (none selected = all games)', 'بس لهاي الألعاب (إذا ما اخترت إشي = كل الألعاب)')}</legend>
            {games.map(g => {
              const on = state.games?.includes(g.name);
              return <button type="button" key={g.id} aria-pressed={on} className="chip"
                onClick={() => save({ games: on ? state.games.filter((x: string) => x !== g.name) : [...(state.games || []), g.name] })}>{g.name}</button>;
            })}
          </fieldset>}
        </div>
        <PushSetup token={token} />
      </div>
    </MorphWindow>}
  </div>;
}
