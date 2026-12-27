'use client';
import Effects from '../effects';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';

import { API, TOKEN_KEY, send } from '../lib/api';
import GoogleButton from '../google-button';
export default function AccountPage() {
  const router = useRouter();
  const [mode,setMode]=useState<'login'|'register'>('register');
  const [username,setUsername]=useState(''); const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
  const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false);
  const [resetToken,setResetToken]=useState('');

  function storeSession(data:any) {
    if (!data?.accessToken) throw new Error('The server did not create a session.');
    window.localStorage.setItem(TOKEN_KEY,data.accessToken);
    // Client-side navigation avoids a full document reload after successful sign-in.
    router.replace('/');
  }
  async function submit(e:FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const payload:any={email,password}; if(mode==='register') payload.username=username;
      const data = await send(`/auth/${mode}`, '', 'POST', payload);
      storeSession(data);
    } catch(err:any) { setMessage(err.message||'Something went wrong'); }
    finally { setBusy(false); }
  }
  async function handleGoogleCredential(credential:string) {
    setBusy(true); setMessage('');
    try { await storeSession(await send('/auth/google','','POST',{credential})); }
    catch(e:any) { setMessage(e.message||'Google sign-in failed'); setBusy(false); }
  }
  async function forgot() {
    if (!email) { setMessage('Enter your email first, then choose "Forgot password".'); return; }
    setBusy(true); setMessage('');
    try { await send('/auth/password/forgot','','POST',{email}); setMessage('If an account exists for this email, a reset link has been sent.'); }
    catch(e:any) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  async function reset(e:FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('');
    try { await storeSession(await send('/auth/password/reset','','POST',{token:resetToken,password})); }
    catch(err:any) { setMessage(err.message); setBusy(false); }
  }

  useEffect(()=>{
    // Warm the API while the user is reading the form. Nest initializes Prisma during
    // cold start, so this moves most of that wait before the user presses Sign in.
    const warmController = new AbortController();
    const warmTimer = window.setTimeout(() => warmController.abort(), 7_000);
    fetch(`${API}/health`, { method: 'GET', cache: 'no-store', signal: warmController.signal })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(warmTimer));

    const params=new URLSearchParams(window.location.search);
    const fragment=new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const ticket=fragment.get('session_ticket');
    const oauthError=params.get('oauth_error');
    const verify=fragment.get('verify_token'), recovery=fragment.get('reset_token');
    if (verify || recovery) history.replaceState({},'',location.pathname); // keep one-time tokens out of history
    if (recovery) setResetToken(recovery);
    if (verify) send('/auth/verify-email','','POST',{token:verify}).then(()=>setMessage('Email verified.')).catch((e:any)=>setMessage(e.message));
    if(ticket) {
      setBusy(true);
      send('/auth/session/exchange','','POST',{ticket})
        .then(storeSession).catch((e:any)=>{setMessage(e.message);setBusy(false);})
        .finally(()=>{fragment.delete('session_ticket');fragment.delete('provider');history.replaceState({},'',`${location.pathname}${params.toString()?`?${params}`:''}`);});
    } else if(oauthError) {
      setMessage(params.get('reason')||'External sign-in was not completed.');
      params.delete('oauth_error');params.delete('reason');
      history.replaceState({},'',`${location.pathname}${params.toString()?`?${params}`:''}`);
    }
    if(params.get('kick')==='linked') setMessage('Kick account linked successfully. You can now submit your Streamer application.');
    return () => { window.clearTimeout(warmTimer); warmController.abort(); };
  },[]);

  return <><Effects/><main className="account-shell">
    <a className="back" href="/">← Back to NEXORA</a><section className="account-card">
      <div className="brand-mark account-mark">N</div><span className="eyebrow">YOUR GAMING IDENTITY</span>
      <h1>{mode==='register'?'Join NEXORA':'Welcome back'}</h1><p>Create one account for your gaming universe.</p>
      {resetToken ? <form onSubmit={reset}>
        <label>New password<input required minLength={8} maxLength={72} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <button className="primary account-submit" disabled={busy}>Set new password</button>
      </form> : <>
      <div className="switch"><button type="button" className={mode==='register'?'selected':''} onClick={()=>setMode('register')}>Create account</button><button type="button" className={mode==='login'?'selected':''} onClick={()=>setMode('login')}>Log in</button></div>
      <div style={{display:'grid',gap:12,marginBottom:18}}>
        <GoogleButton onCredential={handleGoogleCredential}/>
        <button type="button" className="ghost" disabled={busy} onClick={()=>{window.location.href=`${API}/auth/kick/login`;}}>Continue with Kick</button>
      </div>
      <div className="muted" style={{textAlign:'center',fontSize:11,margin:'8px 0'}}>or use email</div>
      <form onSubmit={submit}>
        {mode==='register'&&<label>Username (English letters, numbers or _ only)<input required minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" title="English letters, numbers or _ only" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Your gamer tag"/></label>}
        <label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>
        <label>Password<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>
        {mode==='login'&&<button type="button" className="link-button" disabled={busy} onClick={forgot}>Forgot password?</button>}
        <button className="primary account-submit" disabled={busy}>{busy?'Please wait…':mode==='register'?'Create my account':'Log in'}</button>
      </form>
      </>}
      {message&&<div className="account-message">{message}</div>}
      <small className="account-note">For Streamer applications, linking a verified Kick account is mandatory.</small>
    </section>
  </main></>;
}
