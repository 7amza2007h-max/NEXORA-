'use client';
import Effects from '../effects';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { API, TOKEN_KEY, send } from '../lib/api';
import GoogleButton from '../google-button';
export default function AccountPage() {
  const [mode,setMode]=useState<'login'|'register'>('register');
  const [username,setUsername]=useState(''); const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
  const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false);
  const [resetToken,setResetToken]=useState('');

  async function storeSession(data:any) {
    if (!data?.accessToken) throw new Error('The server did not create a session.');
    window.localStorage.setItem(TOKEN_KEY,data.accessToken);
    window.location.href='/';
  }
  async function submit(e:FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const payload:any={email,password}; if(mode==='register') payload.username=username;
      const res=await fetch(`${API}/auth/${mode}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await res.json(); if(!res.ok) throw new Error(Array.isArray(data.message)?data.message.join(', '):(data.message||'Request failed'));
      await storeSession(data);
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
      fetch(`${API}/auth/session/exchange`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket})})
        .then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message||'Login could not be completed');return d;})
        .then(storeSession).catch((e:any)=>{setMessage(e.message);setBusy(false);})
        .finally(()=>{fragment.delete('session_ticket');fragment.delete('provider');history.replaceState({},'',`${location.pathname}${params.toString()?`?${params}`:''}`);});
    } else if(oauthError) {
      setMessage(params.get('reason')||'External sign-in was not completed.');
      params.delete('oauth_error');params.delete('reason');
      history.replaceState({},'',`${location.pathname}${params.toString()?`?${params}`:''}`);
    }
    if(params.get('kick')==='linked') setMessage('Kick account linked successfully. You can now submit your Streamer application.');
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
        {mode==='register'&&<label>Username<input required minLength={3} maxLength={24} value={username} onChange={e=>setUsername(e.target.value)} placeholder="Your gamer tag"/></label>}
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
