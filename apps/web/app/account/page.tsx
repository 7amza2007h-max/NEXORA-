'use client';
import { useState } from 'react';
import type { FormEvent } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
export default function AccountPage() {
  const [mode,setMode]=useState<'login'|'register'>('register');
  const [username,setUsername]=useState(''); const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
  const [message,setMessage]=useState(''); const [busy,setBusy]=useState(false);
  async function submit(e:FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const payload:any={email,password}; if(mode==='register') payload.username=username;
      const res=await fetch(`${API}/auth/${mode}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await res.json(); if(!res.ok) throw new Error(Array.isArray(data.message)?data.message.join(', '):(data.message||'Request failed'));
      window.localStorage.setItem('nexora_access_token',data.accessToken);
      setMessage(`Welcome, ${data.user.username}! Opening NEXORA…`);
      window.location.href='/';
    } catch(err:any) { setMessage(err.message||'Something went wrong'); }
    finally { setBusy(false); }
  }
  return <main className="account-shell"><a className="back" href="/">← Back to NEXORA</a><section className="account-card">
    <div className="brand-mark account-mark">N</div><span className="eyebrow">YOUR GAMING IDENTITY</span>
    <h1>{mode==='register'?'Join NEXORA':'Welcome back'}</h1><p>Create one account for your gaming universe.</p>
    <div className="switch"><button type="button" className={mode==='register'?'selected':''} onClick={()=>setMode('register')}>Create account</button><button type="button" className={mode==='login'?'selected':''} onClick={()=>setMode('login')}>Log in</button></div>
    <form onSubmit={submit}>
      {mode==='register'&&<label>Username<input required minLength={3} maxLength={24} value={username} onChange={e=>setUsername(e.target.value)} placeholder="Your gamer tag"/></label>}
      <label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>
      <label>Password<input required minLength={8} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>
      <button className="primary account-submit" disabled={busy}>{busy?'Please wait…':mode==='register'?'Create my account':'Log in'}</button>
    </form>
    {message&&<div className="account-message">{message}</div>}
    <small className="account-note">Demo logins are documented in the project README. Never use these credentials on a public server.</small>
  </section></main>;
}
