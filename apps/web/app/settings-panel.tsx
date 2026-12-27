'use client';
import { useState, type FormEvent } from 'react';
import { send, TOKEN_KEY } from './lib/api';
import GoogleButton from './google-button';
import AccountEditor from './account-editor';

export default function SettingsPanel({ user, token, onLinkKick, onChanged, onToken }:
  { user: any; token: string; onLinkKick: () => void; onChanged: () => void; onToken: (t: string) => void }) {
  const [message, setMessage] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  if (!user) return <div className="notice">Sign in to manage your account settings. <a href="/account">Open sign in ↗</a></div>;
  const account = (provider: string) => (user.connectedAccounts || []).find((x: any) => x.provider === provider);
  const google = account('GOOGLE'), kick = account('KICK');

  async function run(path: string, method: string, body: unknown, done: string) {
    setMessage('');
    try {
      const result = await send(path, token, method, body);
      if (result?.accessToken) { localStorage.setItem(TOKEN_KEY, result.accessToken); onToken(result.accessToken); }
      setMessage(done); onChanged();
    } catch (e: any) { setMessage(e.message); }
  }
  const changePassword = (e: FormEvent) => {
    e.preventDefault();
    run('/auth/password/change', 'POST', { currentPassword: current, password: next }, 'Password changed. Other sessions were signed out.');
    setCurrent(''); setNext('');
  };

  return <>
    <div className="panel-title"><div><span className="eyebrow">ACCOUNT & SECURITY</span><h2>Settings</h2><p>Review your NEXORA account and connected sign-in providers.</p></div></div>
    {message && <div className="notice" role="status">{message}</div>}
    <AccountEditor user={user} token={token} onChanged={onChanged} />
    <div className="list-grid">
      <div className="data-card"><small>ACCOUNT</small><h3 data-no-translate>@{user.username}</h3><p data-no-translate>{user.email}</p>
        {user.emailVerifiedAt ? <span className="status">Email verified</span> :
          <button className="ghost full" onClick={() => run('/auth/verify-email/resend', 'POST', {}, 'Verification email sent.')}>Verify my email</button>}
      </div>
      <div className="data-card"><small>GOOGLE</small><h3>{google ? 'Connected' : 'Not connected'}</h3>
        {google ? <button className="ghost full" onClick={() => run('/auth/connections/google', 'DELETE', { password: current }, 'Google account unlinked.')}>Unlink Google</button> :
          <GoogleButton onCredential={credential => run('/auth/google/link', 'POST', { credential }, 'Google account linked.')} />}
      </div>
      <div className="data-card"><small>KICK</small><h3>{kick ? 'Verified and linked' : 'Not connected'}</h3><p data-no-translate>{kick?.displayName}</p>
        {!kick ? <button className="primary full" onClick={onLinkKick}>Connect Kick account</button> : <>
          <button className="ghost full" onClick={() => run('/auth/kick/events/sync', 'POST', {}, 'Kick event subscription checked.')}>Refresh Kick events</button>
          {user.role !== 'CREATOR' && <button className="ghost full" onClick={() => run('/auth/connections/kick', 'DELETE', { password: current }, 'Kick account unlinked.')}>Unlink Kick</button>}
        </>}
      </div>
    </div>
    <form className="form-card" onSubmit={changePassword}><h3>Change password</h3>
      <div className="form-grid">
        <label>Current password<input type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} /></label>
        <label>New password<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={next} onChange={e => setNext(e.target.value)} /></label>
      </div>
      <button className="primary">Change password</button>
    </form>
  </>;
}
