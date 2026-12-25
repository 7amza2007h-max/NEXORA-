'use client';

import type { FormEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API, TOKEN_KEY, peek, request } from './lib/api';
import Effects from './effects';
import SettingsPanel from './settings-panel';
import TournamentBracket from './tournament-bracket';

// Sections whose data is a single GET: these can be painted from cache while they refresh.
const sectionPaths:Record<string,string> = {
  'My Profile':'/me','Streamers':'/streamers','Live Now':'/live-now','Find Squad':'/squad-posts',
  'Zom Short':'/zom-shorts','Tournaments':'/tournaments','Communities':'/communities','Messages':'/messages',
  'Notifications':'/notifications','Game Radar':'/game-radar','Creator Dashboard':'/creator/overview'
};
const publicSections = ['Home','Games Library','Streamers','Live Now','Tournaments'];

type User = { id:string; username:string; email:string; role:string; profile?:any; creatorProfile?:any; levels?:any; permissions?:any[]; adminPermissions?:any[]; connectedAccounts?:any[] };
type Row = Record<string, any>;
const baseSections = [
  ['Home','⌂'],['My Profile','◉'],['Streamers','◎'],['Live Now','●'],['Zom Short','▣'],
  ['Games Library','▦'],['Find Squad','♟'],['Messages','✉'],['Tournaments','♜'],
  ['Challenges','◇'],['Communities','◈'],['Watch Party','▷'],['Talent Arena','✦'],
  ['Gaming Market','▤'],['Game Radar','⌖'],['Voice Rooms','♫'],['Gamer Match','⚡'],
  ['Clip Battle','⚔'],['Stream Schedule','▣'],['Notifications','♧'],['Settings','⚙']
];
const sectionModuleKeys:Record<string,string> = {
  'Home':'home','My Profile':'my-profile','Streamers':'streamers','Live Now':'live-now',
  'Zom Short':'zom-short','Games Library':'games-library','Find Squad':'find-squad',
  'Messages':'messages','Tournaments':'tournaments','Challenges':'challenges',
  'Communities':'communities','Watch Party':'watch-party','Talent Arena':'talent-arena',
  'Gaming Market':'gaming-market','Game Radar':'game-radar','Voice Rooms':'voice-rooms',
  'Gamer Match':'gamer-match','Clip Battle':'clip-battle','Stream Schedule':'stream-schedule',
  'Notifications':'notifications','Settings':'settings','Creator Dashboard':'creator-studio',
  'Admin Dashboard':'admin-dashboard'
};
const featureKinds:Record<string,string> = {
  'Challenges':'CHALLENGE','Watch Party':'WATCH_PARTY','Voice Rooms':'VOICE_ROOM',
  'Talent Arena':'TALENT_APPLICATION','Gaming Market':'MARKET_LISTING',
  'Clip Battle':'CLIP_BATTLE','Stream Schedule':'STREAM_SCHEDULE'
};

export default function Home() {
  const [active,setActiveState] = useState('Home');
  const [ready,setReady] = useState(false);
  const [loading,setLoading] = useState(false);
  const latest = useRef(0);
  // The section lives in the URL, so refresh, the back button and shared links work.
  const setActive = useCallback((name:string) => {
    if (decodeURIComponent(window.location.hash.slice(1)) !== name) window.history.pushState(null,'',`#${encodeURIComponent(name)}`);
    setData(null); setForm({}); setNotice(''); setActiveState(name);
    window.scrollTo(0,0);
  },[]);
  useEffect(() => {
    const read = () => { setData(null); setForm({}); setNotice(''); setActiveState(decodeURIComponent(window.location.hash.slice(1)) || 'Home'); };
    read();
    window.addEventListener('popstate',read);
    return () => window.removeEventListener('popstate',read);
  },[]);
  const [token,setToken] = useState('');
  const [user,setUser] = useState<User|null>(null);
  const [data,setData] = useState<any>(null);
  const [games,setGames] = useState<Row[]>([]);
  const [modules,setModules] = useState<Row[]>([]);
  const [notice,setNotice] = useState('');
  const [form,setForm] = useState<any>({});
  const [uploadFile,setUploadFile] = useState<File|null>(null);
  const [searchResults,setSearchResults] = useState<Row[]>([]);
  const [gameForm,setGameForm] = useState<any>({});

  useEffect(() => {
    const t = window.localStorage.getItem(TOKEN_KEY) || '';
    setToken(t); setReady(true);
    if (t) request('/me',t).then(setUser).catch((e:any) => {
      // Only a rejected session signs the user out; a network failure keeps it.
      if (e.status === 401) { window.localStorage.removeItem(TOKEN_KEY); setToken(''); }
    });
    request('/games','').then(setGames).catch(() => {});
    request('/modules',t).then(setModules).catch(() => {});
  }, []);

  const call = useCallback(async (path:string, method='GET', body?:any) => {
    return request(path, token, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  },[token]);

  const load = useCallback(async () => {
    if (!ready) return;
    const turn = ++latest.current; // ignore responses for a section the user already left
    if (!token && !publicSections.includes(active)) { setData(null); setLoading(false); return; }
    const cached = sectionPaths[active] ? peek(sectionPaths[active],token) : undefined;
    if (cached !== undefined) setData(cached);
    setLoading(cached === undefined);
    try {
      let result:any = null;
      switch(active) {
        case 'Home': result = await request('/health', token); break;
        case 'My Profile': result = await call('/me'); break;
        case 'Games Library': result = await request('/games',''); break;
        case 'Streamers': result = await call('/streamers'); break;
        case 'Live Now': result = await call('/live-now'); break;
        case 'Find Squad': result = await call('/squad-posts'); break;
        case 'Zom Short': result = await call('/zom-shorts'); break;
        case 'Tournaments': result = await call('/tournaments'); break;
        case 'Communities': result = await call('/communities'); break;
        case 'Messages': result = await call('/messages'); break;
        case 'Notifications': result = await call('/notifications'); break;
        case 'Game Radar': result = await call('/game-radar'); break;
        case 'Gamer Match': result = []; break;
        case 'Admin Dashboard': {
          const settled = await Promise.allSettled([
            call('/admin/overview'),call('/admin/users'),call('/admin/tournaments/pending'),
            call('/admin/zom-shorts/pending'),call('/admin/audit-logs'),call('/admin/modules'),call('/admin/staff'),call('/creator-applications'),call('/admin/communities/recent')
          ]);
          result = settled.map(x => x.status === 'fulfilled' ? x.value : []);
          if (Array.isArray(result[5]) && result[5].length) setModules(result[5]);
          break;
        }
        case 'Creator Dashboard': result = await call('/creator/overview'); break;
        default:
          if (active.startsWith('custom:')) result = null;
          else if (featureKinds[active]) result = await call(`/feature-items/${featureKinds[active]}`);
          else result = { message:'This workspace is ready for the next feature module.' };
          break;
      }
      if (turn === latest.current) setData(result);
    } catch(e:any) { if (turn === latest.current) { setData(null); setNotice(e.message || 'Could not load this section'); } }
    finally { if (turn === latest.current) setLoading(false); }
  },[active,token,call,ready]);

  useEffect(() => { load(); },[load]);

  const sections = useMemo(() => {
    const role = user?.role || 'GUEST';
    const filtered = baseSections.filter(([name]) => {
      const key = sectionModuleKeys[name];
      const config = modules.find((m:any) => m.key === key);
      if (role === 'OWNER' || !config) return true;
      return config.enabled && config.visible && String(config.allowedRoles || 'GUEST,USER,CREATOR,ADMIN,OWNER').split(',').includes(role);
    }).map(([name,icon], index) => {
      const config = modules.find((m:any) => m.key === sectionModuleKeys[name]);
      const configuredOrder = config?.sortOrder;
      return {
        name,
        icon,
        label: config?.name || name,
        order: typeof configuredOrder === 'number' && Number.isFinite(configuredOrder) ? configuredOrder : index
      };
    }).sort((a,b)=>a.order-b.order);
    const extra:any[] = [];
    if (user && ['OWNER','ADMIN'].includes(user.role)) {
      const config = modules.find((m:any) => m.key === 'admin-dashboard');
      if (role === 'OWNER' || !config || (config.enabled && config.visible && String(config.allowedRoles).split(',').includes(role)))
        extra.push({name:'Admin Dashboard',icon:'▣',label:config?.name||'Admin Dashboard',order:1000});
    }
    if (user && user.role === 'CREATOR' && user.creatorProfile?.status === 'ACTIVE') {
      const config = modules.find((m:any) => m.key === 'creator-studio');
      if (!config || (config.enabled && config.visible && String(config.allowedRoles).split(',').includes(role)))
        extra.push({name:'Creator Dashboard',icon:'◫',label:config?.name||'Creator Dashboard',order:1001});
    }
    const custom = modules.filter((m:any)=>m.isCustom &&
      (role === 'OWNER' || (m.enabled && m.visible && String(m.allowedRoles||'').split(',').includes(role))))
      .map((m:any)=>({name:`custom:${m.key}`,icon:m.icon||'✧',label:m.name,order:m.sortOrder}));
    return [...filtered,...extra,...custom].sort((a,b)=>a.order-b.order);
  },[user,modules]);

  function update(key:string,value:any) { setForm((old:any)=>({...old,[key]:value})); }
  async function searchUsers(q:string) {
    try { setSearchResults(await call(`/users/search?q=${encodeURIComponent(q)}`)); }
    catch(e:any) { setNotice(e.message || 'Search failed'); setSearchResults([]); }
  }
  async function searchMatches(gameId:string, region:string) {
    try { setData(await call(`/gamer-match?gameId=${encodeURIComponent(gameId)}&region=${encodeURIComponent(region)}`)); }
    catch(e:any) { setNotice(e.message || 'Match search failed'); setData([]); }
  }
  async function startKickLink() {
    setNotice('');
    try {
      const result = await call('/auth/kick/link/start','POST',{});
      if (!result?.url) throw new Error('Kick authorization URL was not returned');
      window.location.href = result.url;
    } catch(e:any) { setNotice(e.message || 'Could not start Kick linking'); }
  }
  async function action(path:string, method='POST', body?:any, success='Saved successfully') {
    setNotice('');
    try { await call(path,method,body); await load(); setNotice(success); }
    catch(e:any) { setNotice(e.message || 'Action failed'); }
  }
  async function uploadAndCreateShort(e:FormEvent) {
    e.preventDefault();
    if (!uploadFile) { setNotice('Choose a video file first'); return; }
    setNotice('');
    try {
      const fd = new FormData(); fd.append('file',uploadFile);
      const uploaded = await request('/uploads',token,{method:'POST',body:fd});
      await call('/zom-shorts','POST',{
        title:form.title || uploadFile.name,
        mediaUrl:uploaded.mediaUrl,
        sourcePlatform:'NEXORA Upload',
        gameId:form.gameId || undefined
      });
      setUploadFile(null); setForm({}); await load();
      setNotice('Clip uploaded and submitted for moderation.');
    } catch(e:any) { setNotice(e.message || 'Upload failed'); }
  }
  function logout() {
    window.localStorage.removeItem(TOKEN_KEY); setToken(''); setUser(null); setActive('Home');
  }

  const customModule = active.startsWith('custom:') ? modules.find((m:any)=>m.key===active.slice(7)) : null;
  const heading = active === 'Home' ? 'Welcome to NEXORA' : active === 'Admin Dashboard' && user?.role === 'OWNER' ? 'Owner Control Center' : (customModule?.name || active);
  const isAdmin = !!user && ['OWNER','ADMIN'].includes(user.role);
  const isCreator = !!user && user.role === 'CREATOR' && user.creatorProfile?.status === 'ACTIVE';
  const canUploadShort = !!user && (['ADMIN','OWNER'].includes(user.role) || (user.role === 'CREATOR' && user.creatorProfile?.status === 'ACTIVE'));

  return <><Effects/><main className="shell">
    <aside className="sidebar">
      <a href="/" className="brand"><div className="brand-mark"><img src="/nexora-emblem.png" alt="NEXORA emblem"/></div><div><b>NEXORA</b><small>GAMING HUB</small></div></a>
      <div className="nav-label">PLATFORM</div>
      <nav>{sections.map(({name,icon,label}:any)=><button key={name} onClick={()=>setActive(name)} aria-current={active===name?'page':undefined} className={active===name?'nav active':'nav'}><span>{icon}</span>{label}</button>)}</nav>
      <div className="side-foot"><span className="pulse"/> {user ? `${user.username} · ${user.role}` : 'Guest mode'} </div>
    </aside>
    <section className="content">
      <header>
        <div><span className="eyebrow">YOUR GAMING UNIVERSE</span><h1>{heading}</h1><p>One Account. Every Game. One Community.</p></div>
        <div className="header-actions">
          {user ? <><span className="user-pill">{user.username} <small>{user.role}</small></span><button className="ghost" onClick={logout}>Log out</button></> :
          <><a className="ghost" href="/account">Log in</a><a className="primary" href="/account">Create account</a></>}
        </div>
      </header>

      {notice && <div className="notice" role="status">{notice}</div>}
      {loading && <div className="loading-bar" role="progressbar" aria-label="Loading"/>}
      <div className="page" key={active}>

      {active==='Home' && <HomePanel user={user} apiState={data?.status || 'Checking'} onOpen={setActive}/>}
       {active==='My Profile' && <ProfilePanel user={user} data={data} games={games} gameForm={gameForm} setGameForm={setGameForm} form={form} update={update} onSave={()=>action('/me/profile','PATCH',form,'Profile updated')} onAddGame={()=>action('/me/games','POST',gameForm,'Game profile saved')} onApplyCreator={()=>{window.location.href='/creator'}}/>}
      {active==='Games Library' && <GamesPanel games={games}/>}
      {(active==='Streamers'||active==='Live Now') && <StreamersPanel rows={Array.isArray(data)?data:[]} liveOnly={active==='Live Now'} canFollow={!!user} onFollow={(id:string)=>action(`/follows/${id}`,'POST',undefined,'Streamer followed')}/>}
      {active==='Find Squad' && <SquadPanel rows={Array.isArray(data)?data:[]} games={games} form={form} update={update} onCreate={()=>action('/squad-posts','POST',form,'Squad post created')}/>}
      {active==='Zom Short' && <ShortsPanel rows={Array.isArray(data)?data:[]} canUpload={canUploadShort} games={games} form={form} update={update} file={uploadFile} setFile={setUploadFile} onSubmit={uploadAndCreateShort} onLike={(id:string)=>action(`/zom-shorts/${id}/like`,'POST',undefined,'Like updated')}/>}
      {active==='Tournaments' && <TournamentsPanel token={token} userId={user?.id} isAdmin={isAdmin} onChanged={load} rows={Array.isArray(data)?data:[]} games={games} form={form} update={update} canCreate={isAdmin || (!!user && user.role==='CREATOR' && !!user.permissions?.some((p:any)=>p.permission==='create_tournament'))} canJoin={!!user} onCreate={()=>action('/tournaments','POST',form,'Tournament submitted')} onJoin={(id:string)=>action(`/tournaments/${id}/teams`,'POST',{name:form.teamName || `${user?.username || 'My'} Team`},'Team registered')}/>}
       {active==='Communities' && <CommunitiesPanel rows={Array.isArray(data)?data:[]} token={token} form={form} update={update} onCreate={()=>action('/communities','POST',form,'Community created')} onJoin={(id:string)=>action(`/communities/${id}/join`,'POST',{},'Joined community')}/>}
      {active==='Messages' && <MessagesPanel rows={Array.isArray(data)?data:[]} form={form} update={update} searchResults={searchResults} onSearch={searchUsers} onSend={()=>action('/messages','POST',form,'Message sent')}/>}
      {active==='Notifications' && <NotificationsPanel rows={Array.isArray(data)?data:[]} onRead={(id:string)=>action(`/notifications/${id}/read`,'PATCH',{},'Notification marked read')}/>}
       {active==='Creator Dashboard' && isCreator && <CreatorPanel data={data} form={form} update={update} onGo={setActive} onSaveStream={()=>action('/creator/streams','POST',form,'Stream link saved')} onToggleLive={(id:string,isLive:boolean)=>action(`/creator/streams/${id}`,'PATCH',{isLive},'Stream status updated')}/>}
      {active==='Admin Dashboard' && isAdmin && <AdminPanel data={data} token={token} ownerMode={user?.role==='OWNER'} adminPermissions={user?.adminPermissions||[]} onReload={load} onNotice={setNotice}/>}
      {featureKinds[active] && <FeaturePanel name={active} kind={featureKinds[active]} rows={Array.isArray(data)?data:[]} games={games} form={form} update={update} loggedIn={!!user} canCreate={!!user && (
        ['Watch Party','Voice Rooms','Talent Arena','Gaming Market'].includes(active) ||
        (active==='Challenges' && (isAdmin || (user.role==='CREATOR' && !!user.permissions?.some((p:any)=>p.permission==='create_challenges')))) ||
        (['Clip Battle','Stream Schedule'].includes(active) && (isAdmin || isCreator))
      )} onCreate={()=>action(`/feature-items/${featureKinds[active]}`,'POST',form,`${active} item created`)} onJoin={(id:string)=>action(`/feature-items/${id}/join`,'POST',{},'Joined successfully')}/>}
      {active==='Game Radar' && <GameRadarPanel rows={Array.isArray(data)?data:[]}/>}
      {active==='Gamer Match' && <GamerMatchPanel rows={Array.isArray(data)?data:[]} games={games} onSearch={searchMatches}/>}
      {active==='Settings' && <SettingsPanel user={user} token={token} onLinkKick={startKickLink} onToken={setToken} onChanged={()=>request('/me',window.localStorage.getItem(TOKEN_KEY)||'').then(setUser).catch(()=>{})}/>}
      {customModule && <CustomModulePanel module={customModule}/>}
      </div>
      <footer><span>© 2026 NEXORA Gaming Hub</span><span>NEXORA GAMING NETWORK · v0.8.0</span></footer>
    </section>
  </main></>;
}

function CustomModulePanel({module}:any) {
  return <><PanelTitle eyebrow="NEXORA CUSTOM SECTION" title={module.name} desc={module.description||'A custom section configured by the platform Owner.'}/>
    <div className="form-card"><div className="card-icon">{module.icon||'✧'}</div>
      <h3>{module.name}</h3>
      <p>{module.description||'This section has been added by the platform Owner.'}</p>
      {module.externalUrl&&<a className="primary" href={module.externalUrl} target="_blank" rel="noopener noreferrer">Open related page ↗</a>}
    </div>
  </>;
}
function PanelTitle({eyebrow,title,desc}:{eyebrow:string,title:string,desc?:string}) {
  return <div className="panel-title"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2>{desc&&<p>{desc}</p>}</div></div>;
}
function HomePanel({user,apiState,onOpen}:{user:User|null,apiState:string,onOpen:(s:string)=>void}) {
  return <>
    <div className="hero">
      <div className="hero-copy"><span className="tag">THE NEXT LEVEL STARTS HERE</span><h2>Play together.<br/><em>Rise together.</em></h2>
        <p>Your gaming identity, streaming community, squads and tournaments — connected in one place.</p>
        <div className="hero-actions"><button className="primary" onClick={()=>onOpen('Streamers')}>Explore streamers</button><button className="ghost" onClick={()=>onOpen('Find Squad')}>Find your squad</button></div>
      </div><div className="orb"><div className="orb-n">N</div><div className="orb-ring"/></div>
    </div>
    <div className="section-head"><div><span className="eyebrow">DISCOVER</span><h2>Explore the platform</h2></div><span className="muted">{apiState==='ok'?'API connected':'Local platform preview'}</span></div>
    <div className="cards">
      {[
        ['Live Now','WATCH LIVE','Find creators and discover live streams.','Streamers','●'],
        ['Zom Short','QUICK HIGHLIGHTS','Short-form moments with creator attribution.','Zom Short','▣'],
        ['Find Squad','PLAY AS ONE','Meet teammates who match your playstyle.','Find Squad','♟'],
        ['Tournaments','COMPETE','Join competitions and climb the ranks.','Tournaments','♜']
      ].map(([title,kicker,desc,go,icon])=><article className="feature" key={title} onClick={()=>onOpen(go)}><span className="card-icon">{icon}</span><small>{kicker}</small><h3>{title}</h3><p>{desc}</p><b>Explore ↗</b></article>)}
    </div>
    <div className="welcome-strip"><b>{user ? `Welcome back, ${user.username}.` : 'Your gaming universe starts here.'}</b><span>{user ? 'Your account is connected to the local API.' : 'Create an account to join squads, communities and tournaments.'}</span>{!user&&<a className="primary" href="/account">Join NEXORA</a>}</div>
  </>;
}
function ProfilePanel({user,data,games,gameForm,setGameForm,form,update,onSave,onAddGame,onApplyCreator}:any) {
  return <><PanelTitle eyebrow="GAMER IDENTITY" title="My Profile" desc="Your public identity across the NEXORA community."/>
    <div className="profile-card"><div className="avatar">{user?.username?.slice(0,1)?.toUpperCase()||'G'}</div><div><h3>{user?.username||'Guest'}</h3><p>{user?.email} · {user?.role}</p><small>Joined {data?.createdAt ? new Date(data.createdAt).toLocaleDateString() : 'NEXORA'}</small></div></div>
    <div className="form-card"><h3>Edit profile</h3><label>Bio<textarea value={form.bio ?? data?.profile?.bio ?? ''} onChange={e=>update('bio',e.target.value)} maxLength={500} placeholder="Tell the community about your playstyle"/></label>
    <div className="form-grid"><label>Country<input value={form.country ?? data?.profile?.country ?? ''} onChange={e=>update('country',e.target.value)} placeholder="Country"/></label><label>Language<input value={form.language ?? data?.profile?.language ?? 'en'} onChange={e=>update('language',e.target.value)} placeholder="en"/></label></div>
    <button className="primary" onClick={onSave}>Save profile</button></div>
    <div className="form-card"><h3>My games</h3><div className="form-grid"><label>Game<select value={gameForm.gameId||''} onChange={e=>setGameForm((v:any)=>({...v,gameId:e.target.value}))}><option value="">Choose game</option>{games.map((g:any)=><option value={g.id} key={g.id}>{g.name}</option>)}</select></label><label>Player ID<input value={gameForm.playerId||''} onChange={e=>setGameForm((v:any)=>({...v,playerId:e.target.value}))} placeholder="Optional in-game ID"/></label><label>Platform<input value={gameForm.platform||''} onChange={e=>setGameForm((v:any)=>({...v,platform:e.target.value}))} placeholder="PC / PS5 / Mobile"/></label><label>Rank<input value={gameForm.rank||''} onChange={e=>setGameForm((v:any)=>({...v,rank:e.target.value}))} placeholder="Your rank"/></label><label>Region<input value={gameForm.region||''} onChange={e=>setGameForm((v:any)=>({...v,region:e.target.value}))} placeholder="MENA / EU / NA"/></label><label>Role<input value={gameForm.role||''} onChange={e=>setGameForm((v:any)=>({...v,role:e.target.value}))} placeholder="Support / Duelist..."/></label></div><button className="primary" onClick={onAddGame}>Save game profile</button>
      <div className="permission-tags">{(data?.userGames||[]).map((g:any)=><span className="status" key={g.id}>{g.game?.name} · {g.rank||'Unranked'}</span>)}</div>
    </div>
    {user?.role==='USER'&&<div className="form-card"><h3>Become a streamer</h3><p className="muted">Submit an application. Your account will only become a creator after Owner approval.</p><label>Creator display name<input value={form.displayName||''} onChange={e=>update('displayName',e.target.value)} placeholder={user.username}/></label><button className="primary" onClick={onApplyCreator}>{data?.creatorProfile?.status==='PENDING'?'Resubmit creator application':'Apply to become a creator'}</button>{data?.creatorProfile?.status&&<span className="status">APPLICATION · {data.creatorProfile.status}</span>}</div>}
    {data?.levels&&<div className="stats-grid"><Stat label="Gaming XP" value={data.levels.gamingXp}/><Stat label="Watching XP" value={data.levels.watchingXp}/><Stat label="Community XP" value={data.levels.communityXp}/></div>}
  </>;
}
function GamesPanel({games}:any) {
  return <><PanelTitle eyebrow="GAME LIBRARY" title="Games Library" desc="The launch catalog for your gaming identity and squad matching."/><div className="list-grid">{games.map((g:any)=><div className="data-card" key={g.id}><div className="card-icon">🎮</div><h3>{g.name}</h3><small>{g.slug}</small></div>)}</div></>;
}
function StreamersPanel({rows,onFollow,canFollow,liveOnly}:any) {
  return <><PanelTitle eyebrow={liveOnly?'LIVE CREATOR CHANNELS':'CREATOR DISCOVERY'} title={liveOnly?'Live Now':'Streamers'} desc={liveOnly?'Creators who currently marked one of their connected channel links as live.':'Follow approved creators and open their streaming destinations.'}/>
    {!rows.length&&<Empty>{liveOnly?'No approved creators have marked a stream live right now.':'No active creator profiles yet.'}</Empty>}
    <div className="list-grid">{rows.map((r:any)=><div className="data-card" key={r.id}><div className="avatar small-avatar">{r.username.slice(0,1).toUpperCase()}</div><h3>{r.creatorProfile?.displayName||r.username}</h3><p>@{r.username}</p><small>{r._count?.followers||0} followers</small>{canFollow?<button className="ghost full" onClick={()=>onFollow(r.id)}>Follow</button>:<a className="live-link" href="/account">Log in to follow</a>}{r.streams?.filter((s:any)=>!liveOnly||s.isLive).map((s:any)=><a className="live-link" href={s.streamUrl} target="_blank" rel="noreferrer" key={s.id}>● LIVE · {s.title}</a>)}</div>)}</div>
  </>;
}
function SquadPanel({rows,games,form,update,onCreate}:any) {
  return <><PanelTitle eyebrow="TEAM FINDER" title="Find Squad" desc="Create an LFG post and find players by game, region and rank."/>
    <div className="form-card"><h3>Create squad post</h3><div className="form-grid"><label>Game<select value={form.gameId||''} onChange={e=>update('gameId',e.target.value)}><option value="">Choose game</option>{games.map((g:any)=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label>Title<input value={form.title||''} onChange={e=>update('title',e.target.value)} placeholder="Need 2 players for ranked"/></label><label>Region<input value={form.region||''} onChange={e=>update('region',e.target.value)} placeholder="EU / MENA / NA"/></label><label>Rank<input value={form.rank||''} onChange={e=>update('rank',e.target.value)} placeholder="Your rank"/></label></div><label>Description<input value={form.description||''} onChange={e=>update('description',e.target.value)} placeholder="Role, playstyle and schedule"/></label><label className="check-line"><input type="checkbox" checked={!!form.micRequired} onChange={e=>update('micRequired',e.target.checked)}/> Microphone required</label><button className="primary" onClick={onCreate}>Publish squad post</button></div>
    <div className="section-head"><h2>Open squad posts</h2><span className="muted">{rows.length} posts</span></div><div className="list-grid">{rows.map((r:any)=><div className="data-card" key={r.id}><span className="status">OPEN</span><h3>{r.title}</h3><p>{r.game?.name} · {r.region||'Any region'} · {r.rank||'Any rank'}</p><small>Posted by @{r.user?.username} {r.micRequired?'· Mic required':''}</small></div>)}</div>
  </>;
}
function ShortsPanel({rows,canUpload,games,form,update,file,setFile,onSubmit,onLike}:any) {
  return <><PanelTitle eyebrow="VERTICAL CLIP FEED" title="Zom Short" desc="Short gaming moments with the streamer name visible on every clip."/>
    {canUpload&&<form className="form-card" onSubmit={onSubmit}><h3>Submit a Zom Short</h3><label>Clip title<input required value={form.title||''} onChange={e=>update('title',e.target.value)} placeholder="Clutch of the day"/></label><label>Game<select value={form.gameId||''} onChange={e=>update('gameId',e.target.value)}><option value="">Choose game (optional)</option>{games.map((g:any)=><option value={g.id} key={g.id}>{g.name}</option>)}</select></label><label>Video file<input type="file" accept="video/mp4,video/webm" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><small className="muted">Local upload limit: 150 MB. New clips enter moderation before publishing.</small><button className="primary">Upload for review</button></form>}
    {!rows.length&&<Empty>No published clips yet. Upload a clip as a creator or approve one from the Admin Dashboard.</Empty>}
    <div className="short-grid">{rows.map((r:any)=><article className="short-card" key={r.id}><div className="short-media">{r.mediaUrl?.match(/\.(mp4|webm)(\?|$)/i)?<video src={r.mediaUrl} controls playsInline/>:<a href={r.mediaUrl} target="_blank">Open clip ↗</a>}</div><div className="short-meta"><b>@{r.creator?.username||'Creator'}</b><span>{r.game?.name||'Gaming'} · {r.sourcePlatform||'Source not specified'}</span><h3>{r.title}</h3>{r.sourceUrl&&<a href={r.sourceUrl} target="_blank">Original clip ↗</a>}<button className="ghost full" onClick={()=>onLike(r.id)}>♡ Like · {r._count?.likes||0}</button></div></article>)}</div>
  </>;
}
function TournamentsPanel({rows,games,form,update,onCreate,onJoin,canCreate,canJoin,token,userId,isAdmin,onChanged}:any) {
  const [open,setOpen]=useState('');
  return <><PanelTitle eyebrow="COMPETITIVE PLAY" title="Tournaments" desc="Browse approved events. Creator-organized events remain pending until reviewed."/>
    {canCreate ? <div className="form-card"><h3>Submit a tournament</h3><div className="form-grid"><label>Title<input value={form.title||''} onChange={e=>update('title',e.target.value)} placeholder="NEXORA weekly cup"/></label><label>Game<select value={form.gameId||''} onChange={e=>update('gameId',e.target.value)}><option value="">Choose game</option>{games.map((g:any)=><option value={g.id} key={g.id}>{g.name}</option>)}</select></label><label>Maximum teams<input type="number" min="2" max="256" value={form.maxTeams||16} onChange={e=>update('maxTeams',Number(e.target.value))}/></label><label>Start date<input type="datetime-local" value={form.startsAt||''} onChange={e=>update('startsAt',e.target.value)}/></label></div><label>Description<textarea value={form.description||''} onChange={e=>update('description',e.target.value)} placeholder="Rules, format and requirements"/></label><button className="primary" onClick={onCreate}>Submit tournament</button><small className="muted">Creator submissions are sent for admin review before publication.</small></div> : <div className="notice">Tournament creation is restricted. A platform Owner can grant a creator the create_tournament permission.</div>}
    <div className="list-grid">{rows.map((r:any)=><div className="data-card" key={r.id}><span className="status">{r.status}</span><h3>{r.title}</h3><p>{r.game?.name} · {r._count?.teams||0}/{r.maxTeams} teams</p><small>Organizer: @{r.organizer?.username||'NEXORA'}</small>{canJoin&&r.status==='APPROVED'&&<><input className="team-name" aria-label="Team name" placeholder="Team name" value={form.teamName||''} onChange={e=>update('teamName',e.target.value)}/><button className="ghost full" onClick={()=>onJoin(r.id)}>Register a team</button></>}<button className="ghost full" onClick={()=>setOpen(r.id)}>Teams and bracket</button></div>)}</div>
    {!rows.length&&<Empty>No approved tournaments are available right now.</Empty>}
    {open&&<TournamentBracket id={open} token={token} canManage={(t:any)=>isAdmin||t.organizerId===userId} onClose={()=>setOpen('')} onChanged={onChanged}/>}
  </>;
}
function CommunitiesPanel({rows,token,form,update,onCreate,onJoin}:any) {
  const [selected,setSelected]=useState('');
  const [posts,setPosts]=useState<any[]>([]);
  const [body,setBody]=useState('');
  const [message,setMessage]=useState('');
  useEffect(()=>{if(selected) request(`/communities/${selected}/posts`,token).then(setPosts).catch(e=>setMessage(e.message));},[selected,token]);
  async function publish(){
    try {
      await request(`/communities/${selected}/posts`,token,{method:'POST',body:JSON.stringify({body})});
      setBody(''); setMessage('Post published.'); setPosts(await request(`/communities/${selected}/posts`,token));
    } catch(e:any){setMessage(e.message||'Could not post');}
  }
  return <><PanelTitle eyebrow="COMMUNITY SPACES" title="Communities" desc="Create a home for your game, squad or creator community."/>
    <div className="form-card"><h3>Create community</h3><div className="form-grid"><label>Name<input value={form.name||''} onChange={e=>update('name',e.target.value)} placeholder="MENA Gamers"/></label><label>Description<input value={form.description||''} onChange={e=>update('description',e.target.value)} placeholder="What is this community about?"/></label></div><button className="primary" onClick={onCreate}>Create community</button></div>
    <div className="list-grid">{rows.map((r:any)=><div className="data-card" key={r.id}><span className="card-icon">◈</span><h3>{r.name}</h3><p>{r.description}</p><small>{r._count?.members||0} members · {r._count?.posts||0} posts</small><div className="inline-actions"><button className="ghost" onClick={()=>onJoin(r.id)}>Join</button><button className="primary compact" onClick={()=>setSelected(r.id)}>Open</button></div></div>)}</div>
    {selected&&<div className="form-card"><h3>Community feed</h3><textarea value={body} onChange={e=>setBody(e.target.value)} placeholder="Share an update with members"/><button className="primary" onClick={publish}>Publish post</button>{message&&<small className="muted">{message}</small>}{posts.map((p:any)=><div className="message-row" key={p.id}><b>@{p.author?.username}</b><p>{p.body}</p><small>{new Date(p.createdAt).toLocaleString()}</small></div>)}</div>}
  </>;
}
function MessagesPanel({rows,form,update,onSend,searchResults,onSearch}:any) {
  const [query,setQuery]=useState('');
  return <><PanelTitle eyebrow="DIRECT MESSAGES" title="Messages" desc="Find a NEXORA username, choose the recipient, then send a direct message."/>
    <div className="form-card"><h3>New message</h3><div className="form-grid"><label>Find user<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Type at least 2 characters"/></label><div className="search-action"><button className="ghost" onClick={()=>onSearch(query)}>Search users</button></div></div>
      <div className="search-results">{searchResults.map((u:any)=><button className="search-user" key={u.id} onClick={()=>update('targetUserId',u.id)}>@{u.username} · {u.role} <small>{form.targetUserId===u.id?'Selected':'Choose'}</small></button>)}</div>
      <label>Selected recipient ID<input value={form.targetUserId||''} onChange={e=>update('targetUserId',e.target.value)} placeholder="Select a user above"/></label><label>Message<textarea value={form.body||''} onChange={e=>update('body',e.target.value)} placeholder="Write a message"/></label><button className="primary" onClick={onSend}>Send message</button></div>
    <div className="message-list">{rows.map((r:any)=><div className="message-row" key={r.id}><b>@{r.sender?.username}</b><p>{r.body}</p><small>{new Date(r.createdAt).toLocaleString()}</small></div>)}</div>
  </>;
}
function NotificationsPanel({rows,onRead}:any) {
  return <><PanelTitle eyebrow="YOUR UPDATES" title="Notifications" desc="Account, community and platform updates."/>
    {rows.map((r:any)=><div className="message-row" key={r.id}><b>{r.title}</b><p>{r.body}</p><small>{new Date(r.createdAt).toLocaleString()}</small>{!r.readAt&&<button className="ghost" onClick={()=>onRead(r.id)}>Mark as read</button>}</div>)}
    {!rows.length&&<Empty>You are all caught up. New notifications will appear here.</Empty>}
  </>;
}
function CreatorPanel({data,form,update,onGo,onSaveStream,onToggleLive}:any) {
  const perms = (data?.permissions||[]).filter((p:any)=>!p.revokedAt).map((p:any)=>p.permission);
  return <><PanelTitle eyebrow="CREATOR WORKSPACE" title="Creator Dashboard" desc="Manage creator presence, streaming links, clips and delegated abilities."/>
    <div className="stats-grid"><Stat label="Followers" value={data?.followerCount??0}/><Stat label="My clips" value={data?.shortCount??0}/><Stat label="My tournaments" value={data?.tournamentCount??0}/></div>
    <div className="form-card"><h3>My stream link</h3><p className="muted">Add a public HTTPS link to your Twitch, Kick or YouTube channel. Kick channels update their live status automatically after you link Kick; other platforms are switched manually.</p><div className="form-grid"><label>Platform<select value={form.platform||'Twitch'} onChange={e=>update('platform',e.target.value)}><option>Twitch</option><option>Kick</option><option>YouTube</option></select></label><label>Stream title<input value={form.title||''} onChange={e=>update('title',e.target.value)} placeholder="Playing ranked tonight"/></label><label>Game<input value={form.gameName||''} onChange={e=>update('gameName',e.target.value)} placeholder="Valorant"/></label><label>Channel URL<input value={form.streamUrl||''} onChange={e=>update('streamUrl',e.target.value)} placeholder="https://..."/></label></div><button className="primary" onClick={onSaveStream}>Save stream link</button>
      {(data?.streams||[]).map((st:any)=><div className="review-row" key={st.id}><div><b>{st.platform} · {st.title}</b><small>{st.gameName||'Gaming'} · {st.isLive?'Marked live':'Offline'}</small><a href={st.streamUrl} target="_blank">Open channel ↗</a></div>{st.source==='KICK'?<span className="status">Automatic from Kick</span>:<button className="ghost compact" onClick={()=>onToggleLive(st.id,!st.isLive)}>{st.isLive?'Set offline':'Mark live'}</button>}</div>)}
    </div>
    <div className="form-card"><h3>Creator permissions</h3><div className="permission-tags">{perms.length?perms.map((p:string)=><span className="status" key={p}>{p}</span>):<small className="muted">No additional permissions have been granted yet.</small>}</div><p className="muted">Tournament creation appears here only when the Owner grants create_tournament.</p><button className="primary" onClick={()=>onGo('Zom Short')}>Manage Zom Short</button>{perms.includes('create_tournament')&&<button className="ghost" onClick={()=>onGo('Tournaments')}>Create tournament</button>}<button className="ghost" onClick={()=>onGo('Tournaments')}>Open tournaments</button></div>
    <div className="admin-section"><h3>My recent clips</h3>{(data?.ownShorts||[]).map((x:any)=><div className="review-row" key={x.id}><b>{x.title}</b><span className="status">{x.status}</span></div>)}{!data?.ownShorts?.length&&<Empty>No clips submitted yet.</Empty>}</div>
    <div className="admin-section"><h3>My tournaments</h3>{(data?.ownTournaments||[]).map((x:any)=><div className="review-row" key={x.id}><b>{x.title}</b><span>{x.game?.name}</span><span className="status">{x.status}</span></div>)}{!data?.ownTournaments?.length&&<Empty>No tournaments created yet.</Empty>}</div>
  </>;
}
function AdminPanel({data,token,ownerMode,adminPermissions,onReload,onNotice}:any) {
  const [role,setRole]=useState('USER');
  const [permission,setPermission]=useState('create_tournament');
  const [staffPermission,setStaffPermission]=useState('users.view');
  const [users,setUsers]=useState<any[]>([]);
  const [shorts,setShorts]=useState<any[]>([]);
  const [tournaments,setTournaments]=useState<any[]>([]);
  const [logs,setLogs]=useState<any[]>([]);
  const [modules,setModules]=useState<any[]>([]);
  const [staff,setStaff]=useState<any[]>([]);
  const [applications,setApplications]=useState<any[]>([]);
  const [communityPosts,setCommunityPosts]=useState<any[]>([]);
  const [broadcastTitle,setBroadcastTitle]=useState('');
  const [broadcastBody,setBroadcastBody]=useState('');
  const [broadcastTarget,setBroadcastTarget]=useState('ALL');
  const [newSectionName,setNewSectionName]=useState('');
  const [newSectionKey,setNewSectionKey]=useState('');
  const [newSectionDescription,setNewSectionDescription]=useState('');
  const [newSectionUrl,setNewSectionUrl]=useState('');
  const perms = ['users.view','users.suspend','creator_applications.review','tournaments.review','clips.review','communities.moderate','audit.view','notifications.send'];
  const can=(p:string)=>ownerMode || adminPermissions.includes(p);

  useEffect(()=>{
    if(!Array.isArray(data)) return;
    setUsers(data[1]||[]); setTournaments(data[2]||[]); setShorts(data[3]||[]); setLogs(data[4]||[]);
    setModules(data[5]||[]); setStaff(data[6]||[]); setApplications(data[7]||[]); setCommunityPosts(data[8]||[]);
  },[data]);

  async function run(path:string,method='POST',body?:any) {
    try {
      const headers:any={Authorization:`Bearer ${token}`};
      if(body!==undefined) headers['Content-Type']='application/json';
      const r=await fetch(`${API}${path}`,{method,headers,body:body!==undefined?JSON.stringify(body):undefined});
      const d=await r.json().catch(()=>({}));
      if(!r.ok) throw new Error(Array.isArray(d.message)?d.message.join(', '):(d.message||'Action failed'));
      onNotice('Admin action completed.'); await onReload();
    } catch(e:any){onNotice(e.message||'Admin action failed');}
  }
  function modulePatch(m:any, field:string, value:any) {
    return run(`/admin/modules/${m.key}`,'PATCH',{[field]:value});
  }
  function toggleModuleRole(m:any, roleName:string) {
    const current=String(m.allowedRoles||'GUEST,USER,CREATOR,ADMIN,OWNER').split(',').filter(Boolean);
    const next=current.includes(roleName)?current.filter((x:string)=>x!==roleName):[...current,roleName];
    return modulePatch(m,'allowedRoles',next);
  }

  return <>
    <PanelTitle eyebrow="OWNER & ADMIN CONTROL" title={ownerMode?'Owner Control Center':'Admin Dashboard'} desc="Control the platform, creators, sections, permissions and moderation. Server-side authorization is enforced for sensitive actions."/>
    <div className="stats-grid">{Object.entries(data?.[0]||{}).map(([k,v])=><Stat label={k.replace(/[A-Z]/g,' $&')} value={v as any} key={k}/>)}</div>

    {ownerMode&&<div className="admin-section">
      <h3>Section Manager · إدارة أقسام المنصة</h3>
      <p className="muted">تحكم بتشغيل الأقسام وظهورها والأدوار المسموح لها. إيقاف القسم لا يحذف بياناته.</p>
      <div className="form-card">
        <h3>Add a custom section</h3>
        <div className="form-grid">
          <label>Section name<input value={newSectionName} onChange={e=>setNewSectionName(e.target.value)} maxLength={60} placeholder="Gaming News"/></label>
          <label>Section key<input value={newSectionKey} onChange={e=>setNewSectionKey(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,''))} maxLength={48} placeholder="gaming-news"/></label>
          <label>External HTTPS URL (optional)<input value={newSectionUrl} onChange={e=>setNewSectionUrl(e.target.value)} placeholder="https://example.com"/></label>
          <label>Description<textarea value={newSectionDescription} onChange={e=>setNewSectionDescription(e.target.value)} maxLength={1200} placeholder="Describe what this section is for"/></label>
        </div>
        <button className="primary" disabled={!newSectionName.trim()} onClick={()=>run('/admin/modules','POST',{
          name:newSectionName.trim(),key:newSectionKey.trim()||undefined,
          description:newSectionDescription,externalUrl:newSectionUrl.trim()||undefined
        })}>Add section</button>
      </div>
      {modules.map(m=><div className="review-row" key={m.key} style={{alignItems:'flex-start'}}>
        <div style={{minWidth:170}}><input aria-label="Section display name" style={{width:150}} defaultValue={m.name} onBlur={e=>{const value=e.currentTarget.value.trim();if(value&&value!==m.name)modulePatch(m,'name',value)}}/><small>{m.key}</small></div>
        <div style={{display:'flex',flexWrap:'wrap',gap:9,alignItems:'center'}}>
          <label className="check-line"><input type="checkbox" checked={!!m.enabled} onChange={e=>modulePatch(m,'enabled',e.target.checked)}/> Enabled</label>
          <label className="check-line"><input type="checkbox" checked={!!m.visible} onChange={e=>modulePatch(m,'visible',e.target.checked)}/> Visible</label>
          <label className="muted">Order <input style={{width:64}} type="number" min="0" max="500" defaultValue={m.sortOrder} onBlur={e=>{const n=Number(e.currentTarget.value);if(n!==m.sortOrder)modulePatch(m,'sortOrder',n)}}/></label>
          {m.isCustom&&<button className="ghost compact" onClick={()=>run(`/admin/modules/${m.key}`,'DELETE')}>Delete custom section</button>}
        </div>
        <div style={{display:'flex',gap:7,flexWrap:'wrap',maxWidth:460}}>
          {['GUEST','USER','CREATOR','ADMIN','OWNER'].map(r=><label className="check-line" key={r}><input type="checkbox" checked={String(m.allowedRoles||'').split(',').includes(r)} onChange={()=>toggleModuleRole(m,r)}/>{r}</label>)}
        </div>
      </div>)}
      {!modules.length&&<Empty>Module settings will appear after the API database has been updated.</Empty>}
    </div>}

    {ownerMode&&<div className="admin-section">
      <h3>Owner · Admin permission control</h3>
      <p className="muted">امنح كل مدير الصلاحيات اللازمة فقط. سحب الصلاحية يوقف الوصول من الخادم مباشرة.</p>
      {staff.map(a=><div className="review-row" key={a.id} style={{alignItems:'flex-start'}}>
        <div style={{minWidth:150}}><b>@{a.username}</b><small>{a.email}</small>
          <div className="permission-tags">{(a.adminPermissions||[]).map((x:any)=><span className="status" key={x.id||x.permission}>{x.permission}</span>)}</div>
        </div>
        <div className="inline-actions">
          <select value={staffPermission} onChange={e=>setStaffPermission(e.target.value)}>{perms.map(p=><option key={p}>{p}</option>)}</select>
          <button className="primary compact" onClick={()=>run(`/admin/staff/${a.id}/permissions`,'POST',{permission:staffPermission})}>Grant</button>
          {(a.adminPermissions||[]).map((x:any)=><button className="ghost compact" key={x.id||x.permission} onClick={()=>run(`/admin/staff/${a.id}/permissions/${x.permission}/revoke`,'POST')}>Revoke {x.permission}</button>)}
        </div>
      </div>)}
      {!staff.length&&<Empty>لا يوجد Admins حالياً. أنشئ مديراً من قسم المستخدمين أولاً.</Empty>}
    </div>}

    <div className="admin-section"><h3>Users and roles</h3>
      {can('users.view')?<div className="table-wrap"><table><thead><tr><th>User</th><th>Email</th><th>Role</th><th>Creator actions</th></tr></thead><tbody>{users.map(u=><tr key={u.id}>
        <td>@{u.username}</td><td>{u.email}</td><td><span className="status">{u.role}</span><small className="muted">{u.isActive?'Active':'Suspended'}</small>{u.creatorProfile?.status==='PENDING'&&<small className="muted">Creator application pending</small>}</td>
        <td>{ownerMode ? <div className="inline-actions">{u.role!=='OWNER'&&<><select value={role} onChange={e=>setRole(e.target.value)}><option>USER</option><option>ADMIN</option><option>CREATOR</option></select><button className="ghost" onClick={()=>run(`/admin/users/${u.id}/role`,'PATCH',{role})}>Set role</button></>}{can('users.suspend')&&u.role!=='OWNER'&&<button className="ghost compact" onClick={()=>run(`/admin/users/${u.id}/status`,'PATCH',{isActive:!u.isActive})}>{u.isActive?'Suspend':'Reactivate'}</button>}{u.role==='CREATOR'&&<><button className="ghost compact" onClick={()=>run(`/admin/creators/${u.id}/status`,'PATCH',{status:u.creatorProfile?.status==='ACTIVE'?'SUSPENDED':'ACTIVE'})}>{u.creatorProfile?.status==='ACTIVE'?'Suspend Creator':'Reactivate Creator'}</button><button className="ghost compact" onClick={()=>run(`/admin/creators/${u.id}/status`,'PATCH',{status:'REVOKED'})}>Revoke approval</button><select value={permission} onChange={e=>setPermission(e.target.value)}><option value="create_tournament">create_tournament</option><option value="manage_clips">manage_clips</option><option value="manage_community">manage_community</option><option value="create_challenges">create_challenges</option><option value="feature_clips">feature_clips</option><option value="creator_dashboard">creator_dashboard</option></select><button className="primary compact" onClick={()=>run(`/admin/creators/${u.id}/permissions`,'POST',{permission})}>Grant</button>{(u.permissions||[]).map((p:any)=><button className="ghost compact" key={p.id} onClick={()=>run(`/admin/creators/${u.id}/permissions/${p.permission}`,'DELETE')}>Revoke {p.permission}</button>)}</>}</div> : <small className="muted">Read-only. Owner manages roles and Creator permissions.</small>}</td>
      </tr>)}</tbody></table></div>:<div className="notice">Your Admin account needs the users.view permission to view user management.</div>}
    </div>

    <div className="admin-section"><h3>Streamer applications</h3>
      {can('creator_applications.review')?applications.map(a=><div className="review-row" key={a.id}><div><b>{a.channelName} · @{a.user?.username}</b><small>{a.platform} · <a href={a.channelUrl} target="_blank" rel="noreferrer">Open channel ↗</a></small><p>{a.description}</p><input id={`creator-reason-${a.id}`} placeholder="Rejection reason (required for reject)"/></div><button className="primary compact" onClick={()=>run(`/creator-applications/${a.id}`,'PATCH',{status:'APPROVED'})}>Approve</button><button className="ghost compact" onClick={()=>run(`/creator-applications/${a.id}`,'PATCH',{status:'REJECTED',reason:(document.getElementById(`creator-reason-${a.id}`) as HTMLInputElement)?.value||''})}>Reject</button></div>):<div className="notice">Creator application review permission is required.</div>}
      {can('creator_applications.review')&&!applications.length&&<Empty>No pending streamer applications.</Empty>}
    </div>

    <div className="admin-section"><h3>Pending tournament review</h3>
      {can('tournaments.review')?tournaments.map(t=><div className="review-row" key={t.id}><div><b>{t.title}</b><small>{t.game?.name} · @{t.organizer?.username}</small></div><button className="primary compact" onClick={()=>run(`/tournaments/${t.id}/review`,'PATCH',{decision:'APPROVE'})}>Approve</button><button className="ghost compact" onClick={()=>run(`/tournaments/${t.id}/review`,'PATCH',{decision:'REJECT'})}>Reject</button></div>):<div className="notice">Tournament review permission is required.</div>}
      {can('tournaments.review')&&!tournaments.length&&<Empty>No tournaments awaiting review.</Empty>}
    </div>

    <div className="admin-section"><h3>Pending Zom Short moderation</h3>
      {can('clips.review')?shorts.map(s=><div className="review-row" key={s.id}><div><b>{s.title}</b><small>@{s.creator?.username}</small></div><button className="primary compact" onClick={()=>run(`/zom-shorts/${s.id}/review`,'PATCH',{decision:'APPROVE'})}>Approve</button><button className="ghost compact" onClick={()=>run(`/zom-shorts/${s.id}/review`,'PATCH',{decision:'REJECT'})}>Reject</button></div>):<div className="notice">Clip moderation permission is required.</div>}
      {can('clips.review')&&!shorts.length&&<Empty>No clips awaiting review.</Empty>}
    </div>

    <div className="admin-section"><h3>Community moderation</h3>
      {can('communities.moderate')?communityPosts.map(post=><div className="review-row" key={post.id}><div><b>{post.community?.name} · @{post.author?.username}</b><small>{post.body}</small></div><button className="ghost compact" onClick={()=>run(`/admin/communities/posts/${post.id}`,'DELETE')}>Remove post</button></div>):<div className="notice">Community moderation permission is required.</div>}
      {can('communities.moderate')&&!communityPosts.length&&<Empty>No recent community posts.</Empty>}
    </div>

    <div className="admin-section"><h3>Platform notification broadcast</h3>
      {can('notifications.send')?<div className="form-grid">
        <label>Target<select value={broadcastTarget} onChange={e=>setBroadcastTarget(e.target.value)}><option value="ALL">All active users</option><option value="CREATORS">Creators only</option><option value="USERS">Gamers only</option></select></label>
        <label>Title<input value={broadcastTitle} onChange={e=>setBroadcastTitle(e.target.value)} maxLength={120} placeholder="Notification title"/></label>
        <label style={{gridColumn:'1 / -1'}}>Message<textarea value={broadcastBody} onChange={e=>setBroadcastBody(e.target.value)} maxLength={1000} placeholder="Write your announcement"/></label>
        <button className="primary" onClick={()=>run('/admin/notifications/broadcast','POST',{title:broadcastTitle,body:broadcastBody,target:broadcastTarget})}>Send notification</button>
      </div>:<div className="notice">Notification broadcast permission is required.</div>}
    </div>

    <div className="admin-section"><h3>Recent audit log</h3>
      {can('audit.view')?logs.slice(0,12).map(l=><div className="log-row" key={l.id}><b>{l.action}</b><span>{l.targetType} · {l.targetId}</span><small>@{l.actor?.username} · {new Date(l.createdAt).toLocaleString()}</small></div>):<div className="notice">Audit log permission is required.</div>}
    </div>
  </>;
}
function FeaturePanel({name,kind,rows,games,form,update,canCreate,loggedIn,onCreate,onJoin}:any) {
  const descriptions:any={
    'Challenges':'Create community challenges, invite players and track participation.',
    'Watch Party':'Create a shared watch room around a public stream link. Synchronized playback needs a future provider integration.',
    'Voice Rooms':'Create a room and let members join. Live audio needs a WebRTC voice service and is not active in this local MVP.',
    'Talent Arena':'Submit a creator or player talent application for platform review.',
    'Gaming Market':'Post a community listing. Payments and escrow are not enabled in this local build.',
    'Clip Battle':'Create a clip battle event and let community members join.',
    'Stream Schedule':'Publish a creator stream schedule with a date and channel link.'
  };
  return <><PanelTitle eyebrow="COMMUNITY MODULE" title={name} desc={descriptions[name]}/>
    {canCreate&&<div className="form-card"><h3>{name==='Talent Arena'?'Submit application':`Create ${name.toLowerCase()}`}</h3>
      <div className="form-grid"><label>Title<input value={form.title||''} onChange={e=>update('title',e.target.value)} placeholder={name==='Talent Arena'?'Your creator / player application':'Give it a title'}/></label>
      {['Challenges','Clip Battle'].includes(name)&&<label>Game<select value={form.gameId||''} onChange={e=>update('gameId',e.target.value)}><option value="">Choose game (optional)</option>{games.map((g:any)=><option value={g.id} key={g.id}>{g.name}</option>)}</select></label>}
      {['Watch Party','Gaming Market','Stream Schedule'].includes(name)&&<label>{name==='Watch Party'?'Stream URL':'External URL'}<input value={form.url||''} onChange={e=>update('url',e.target.value)} placeholder="https://..."/></label>}
      {['Stream Schedule','Challenges','Watch Party'].includes(name)&&<label>Date and time<input type="datetime-local" value={form.startsAt||''} onChange={e=>update('startsAt',e.target.value)}/></label>}</div>
      <label>Description<textarea value={form.description||''} onChange={e=>update('description',e.target.value)} placeholder="Add details, rules or requirements"/></label>
      <button className="primary" onClick={onCreate}>Publish</button>
    </div>}
    {!canCreate&&<div className="notice">Creating this type of item is restricted by account role or Owner-granted permission.</div>}
    {name==='Voice Rooms'&&<div className="notice">Rooms and membership are available locally; actual voice calls are not connected yet.</div>}
    {name==='Watch Party'&&<div className="notice">This creates a shared room and link; synchronized playback is not implemented yet.</div>}
    {name==='Gaming Market'&&<div className="notice">Listings are informational only. No checkout, payments or seller verification are active.</div>}
    <div className="list-grid">{rows.map((r:any)=><div className="data-card" key={r.id}><span className="status">{r.status}</span><h3>{r.title}</h3><p>{r.description}</p><small>By @{r.creator?.username} · {r.game?.name||name} · {r._count?.members||0} participants</small>{r.url&&<a className="live-link" href={r.url} target="_blank">Open link ↗</a>}{loggedIn&&<button className="ghost full" onClick={()=>onJoin(r.id)}>Join / Participate</button>}</div>)}</div>
    {!rows.length&&<Empty>No {name.toLowerCase()} items yet. Create the first one.</Empty>}
  </>;
}
function GameRadarPanel({rows}:any) {
  return <><PanelTitle eyebrow="DISCOVERY SIGNALS" title="Game Radar" desc="See which games have player profiles and community activity in this local database."/><div className="list-grid">{rows.map((g:any)=><div className="data-card" key={g.id}><div className="card-icon">◉</div><h3>{g.name}</h3><p>{g._count?.players||0} player profiles</p><small>{g._count?.featureItems||0} related activities</small></div>)}</div></>;
}
function GamerMatchPanel({rows,games,onSearch}:any) {
  const [gameId,setGameId]=useState(''); const [region,setRegion]=useState('');
  return <><PanelTitle eyebrow="PLAYER COMPATIBILITY" title="Gamer Match" desc="Find players with the same game profile and optionally filter by region."/>
    <div className="form-card"><div className="form-grid"><label>Game<select value={gameId} onChange={e=>setGameId(e.target.value)}><option value="">Choose game</option>{games.map((g:any)=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><label>Region<input value={region} onChange={e=>setRegion(e.target.value)} placeholder="Optional region filter"/></label></div><button className="primary" onClick={()=>onSearch(gameId,region)} disabled={!gameId}>Find players</button></div>
    <div className="list-grid">{rows.map((r:any)=><div className="data-card" key={r.id}><h3>@{r.user?.username}</h3><p>{r.game?.name} · {r.rank||'Rank not set'}</p><small>{r.platform||'Platform not set'} · {r.region||'Region not set'} · {r.role||'Role not set'}</small></div>)}</div>
    {!rows.length&&<Empty>Choose a game and search to find compatible players.</Empty>}
  </>;
}

function FuturePanel({name}:any) {
  const descriptions:any={
    Challenges:'Challenge definitions and participation workflows are prepared for a later module.',
    'Watch Party':'Synchronized group playback requires a media provider and real-time session service.',
    'Talent Arena':'Creator discovery and talent applications are planned for the competition expansion.',
    'Gaming Market':'Marketplace listing and payment integration are intentionally disabled until trust and payment controls are ready.',
    'Game Radar':'Game discovery and activity signals will be connected to provider APIs in a later module.',
    'Voice Rooms':'Live voice needs a dedicated WebRTC/SFU service; this local build does not simulate real audio.',
    'Gamer Match':'Player compatibility matching will build on game profiles and squad preferences.',
    'Clip Battle':'Creator clip battles need voting, anti-abuse rules and moderation.',
    'Stream Schedule':'Stream calendar and reminders will be connected to authorized platform data.',
    Settings:'Account settings and connected-account management are being expanded.'
  };
  return <><PanelTitle eyebrow="NEXORA MODULE" title={name} desc={descriptions[name]||'This module is part of the NEXORA roadmap.'}/><div className="form-card"><h3>{name}</h3><p className="muted">{descriptions[name]}</p><span className="status">FOUNDATION MODULE · IN PROGRESS</span></div></>;
}
function Stat({label,value}:any){return <div className="stat-card"><small>{label}</small><b>{value??0}</b></div>}
function Empty({children}:any){return <div className="empty-state">{children}</div>}
