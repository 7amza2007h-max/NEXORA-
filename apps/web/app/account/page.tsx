'use client';
import Script from 'next/script';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const GOOGLE_CLIENT_ID = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '').trim();
export default function AccountPage() {
  const [mode,setMode]=useState<'login'|'register'>('register');
  const [username,setUsername]=useState(''); const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
  const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false);

  async function storeSession(data:any) {
    if (!data?.accessToken) throw new Error('The server did not create a session.');
    window.localStorage.setItem('nexora_access_token',data.accessToken);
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
  async function handleGoogleCredential(response:any) {
    setBusy(true); setMessage('');
    try {
      const r=await fetch(`${API}/auth/google`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential:response.credential})});
      const data=await r.json(); if(!r.ok) throw new Error(data.message||'Google sign-in failed');
      await storeSession(data);
    } catch(e:any) { setMessage(e.message||'Google sign-in failed'); setBusy(false); }
  }
  function initGoogle() {
    const google=(window as any).google;
    const target=document.getElementById('google-signin');
    if (!google?.accounts?.id || !target || !GOOGLE_CLIENT_ID) return;
    target.innerHTML='';
    google.accounts.id.initialize({client_id:GOOGLE_CLIENT_ID,callback:handleGoogleCredential});
    google.accounts.id.renderButton(target,{theme:'filled_black',size:'large',shape:'pill',text:'continue_with',width:320});
  }

  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const fragment=new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const ticket=fragment.get('session_ticket');
    const oauthError=params.get('oauth_error');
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

  return <main className="account-shell">
    {GOOGLE_CLIENT_ID&&<Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onLoad={initGoogle}/>}
    <a className="back" href="/">← Back to NEXORA</a><section className="account-card">
      <div className="brand-mark account-mark">N</div><span className="eyebrow">YOUR GAMING IDENTITY</span>
      <h1>{mode==='register'?'Join NEXORA':'Welcome back'}</h1><p>Create one account for your gaming universe.</p>
      <div className="switch"><button type="button" className={mode==='register'?'selected':''} onClick={()=>setMode('register')}>Create account</button><button type="button" className={mode==='login'?'selected':''} onClick={()=>setMode('login')}>Log in</button></div>
      <div style={{display:'grid',gap:12,marginBottom:18}}>
        <div id="google-signin" style={{display:'flex',justifyContent:'center',minHeight:42}}/>
        {!GOOGLE_CLIENT_ID&&<small className="account-note">Google sign-in will appear after NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured.</small>}
        <button type="button" className="ghost" disabled={busy} onClick={()=>{window.location.href=`${API}/auth/kick/login`;}}>Continue with Kick</button>
      </div>
      <div className="muted" style={{textAlign:'center',fontSize:11,margin:'8px 0'}}>or use email</div>
      <form onSubmit={submit}>
        {mode==='register'&&<label>Username<input required minLength={3} maxLength={24} value={username} onChange={e=>setUsername(e.target.value)} placeholder="Your gamer tag"/></label>}
        <label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>
        <label>Password<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>
        <button className="primary account-submit" disabled={busy}>{busy?'Please wait…':mode==='register'?'Create my account':'Log in'}</button>
      </form>
      {message&&<div className="account-message">{message}</div>}
      <small className="account-note">For Streamer applications, linking a verified Kick account is mandatory.</small>
    </section>
  </main>;
}
