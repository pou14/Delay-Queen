import {refreshSuccess,refreshFailure} from './refresh-feedback';
import {airlineSearchText,airlineIdentity} from './airlines';
import React,{Suspense,lazy,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Plane,BarChart3,House,Map as MapIcon,Award,Plus,X,Percent,PlaneTakeoff,PlaneLanding,Clock3,ChartNoAxesCombined,Timer,RotateCcw} from 'lucide-react';
import {Flight,stats,punctuality,withLiveSnapshot,independentFlight,exportableFlights} from './model';
import './style.css';
import {ProviderQuotaBanner,type ProviderWarnings} from './ProviderQuotaBanner';
import {searchProvider} from './provider-routing';
import {AeroDataBoxAttribution,FlightCard} from './FlightCard';
import {FlightTimes,displayTime,operationalStatus,timeDifference} from './FlightTimes';
import {calculateFlightTimes,completionHint,diaryDeparture} from './smart-flight';
import {departureTone} from './punctuality';
import {flightStatus,isPastUnconfirmed,formatMonth,localizeCity as localizeAirportCity,localizeCountry as localizeAirportCountry,localizeServiceMessage,localizeTrackingState,matchesHistoryFilter,shiftMonth,type HistoryFilter} from './localization';
import {Admin} from './Admin';
import {DashboardModules} from './DashboardModules';
import {Rankings} from './Rankings';
import {DataTools} from './DataTools';
import {Friends,ProfileSettings} from './Friends';
import {AchievementsBoard} from './AchievementsBoard';
import {useAchievements} from './useAchievements';
import {calculateAchievementProgress} from './achievement-progress';
import {AccountMenu} from './AccountMenu';
import {FLIGHTS_PER_PAGE,PaginationControls,paginateItems} from './Pagination';
import type {Airports} from './Map';
import {StatisticsDrilldown,type StatisticsDrilldownSelection} from './StatisticsDrilldown';
const OutcomeChart=lazy(()=>import('./OutcomeChart').then(m=>({default:m.OutcomeChart})));
const StatisticsDetails=lazy(()=>import('./StatisticsDetails').then(m=>({default:m.StatisticsDetails})));
const Wrapped=lazy(()=>import('./Wrapped').then(m=>({default:m.Wrapped})));
const TravelMap=lazy(()=>import('./Map').then(m=>({default:m.TravelMap})));
const blank=():Flight=>({id:'',number:'',date:new Date().toLocaleDateString('en-CA'),airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null,notes:''});
class ApiError extends Error { constructor(message:string,readonly raw:string){super(message)} }
async function api(path:string,options:RequestInit={}){const r=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});const d=await r.json();if(!r.ok){const retry=Number(r.headers.get('Retry-After'));throw new ApiError(localizeServiceMessage(d.error||'發生錯誤，請稍後再試。')+(r.status===429&&Number.isFinite(retry)&&retry>0?` 請於 ${Math.ceil(retry)} 秒後再試。`:''),String(d.error||''))}return d}
function Mascot(){return <div className="mascot"><span>蛤？又抵累？！</span><svg viewBox="0 0 200 150" role="img" aria-label="戴皇冠哭哭的包子"><g stroke="#47334f" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M59 120 Q38 105 42 76 Q42 38 73 25 Q95 12 122 24 Q151 36 158 69 Q167 103 144 122 Q103 143 59 120Z" fill="#fff8ec"/><path d="M82 25 96 10 105 23 123 11 130 30" fill="#f7cc60"/><path d="M67 66 Q76 53 86 66 M113 66 Q123 53 133 66" fill="none"/><path d="M72 74 Q71 90 62 101 Q80 108 83 84 M125 74 Q126 90 135 101 Q117 108 115 84" fill="#9bd4f1" stroke="#6ba6d3"/><ellipse cx="65" cy="84" rx="11" ry="5" fill="#f5b5ce" stroke="none"/><ellipse cx="136" cy="84" rx="11" ry="5" fill="#f5b5ce" stroke="none"/><path d="M90 87 Q100 78 110 87 Q107 108 100 109 Q92 107 90 87" fill="#e7a1be"/><path d="M44 94 Q24 74 15 86 Q14 98 44 112 M157 95 Q178 74 186 87 Q187 98 157 112" fill="#fff8ec"/></g></svg></div>}
if('serviceWorker' in navigator)window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(()=>{})});
const tabs=[['Flights',Plane],['Statistics',BarChart3],['Home',House],['Map',MapIcon],['Achievements',Award]] as const;
const pageRoutes:Record<string,string>={Home:'#/home',Flights:'#/flights',Statistics:'#/statistics',Map:'#/map',Achievements:'#/achievements',Profile:'#/profile',Admin:'#/admin'};
function pageFromHash(hash:string){const slug=hash.replace(/^#\/?/,'').toLowerCase();return Object.entries(pageRoutes).find(([,route])=>route.slice(2)===slug)?.[0]??null}
function App(){
 const [privacyReview,setPrivacyReview]=useState(false);
 const [searching,setSearching]=useState(false);const searchLock=useRef(false);
 const privacyFetchVersion=useRef(0);
 const [online,setOnline]=useState(navigator.onLine);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}},[]);
 const [auth,setAuth]=useState<boolean|null>(null),[user,setUser]=useState<{id?:string;name:string;role:string|null}|null>(null),[code,setCode]=useState(''),[error,setError]=useState(''),[flights,setFlights]=useState<Flight[]>([]),[page,setPageState]=useState<string>('Home'),[editing,setEditing]=useState<Flight|null>(null),[manual,setManual]=useState(false),[entryMode,setEntryMode]=useState<'upcoming'|'historical'|'manual'>('upcoming'),[message,setMessage]=useState(''),[filter,setFilter]=useState<HistoryFilter>('All'),[search,setSearch]=useState(''),[historyMode,setHistoryMode]=useState<'month'|'all'>('month'),[historyYear,setHistoryYear]=useState('all'),[sort,setSort]=useState('newest'),[month,setMonth]=useState(new Date().toLocaleDateString('en-CA').slice(0,7)),[airports,setAirports]=useState<Airports>({}),[focus,setFocus]=useState<{code:string}|null>(null),[matches,setMatches]=useState<(Flight & import('./model').FlightSnapshot)[]>([]),[lookupSource,setLookupSource]=useState('mock'),[choice,setChoice]=useState<number|null>(null),[attachId,setAttachId]=useState<string|null>(null),[existingMatch,setExistingMatch]=useState(false),[sample,setSample]=useState<Flight[]|null>(null);
 const [providerWarnings,setProviderWarnings]=useState<ProviderWarnings>({flightaware:0,aerodatabox:0});
 const [warningStatus,setWarningStatus]=useState<'loading'|'ready'|'error'>('loading');
 const warningRequest=useRef(0);
 async function refreshProviderWarnings(){
  const request=++warningRequest.current;
  setWarningStatus('loading');
  try{
   const result=await api('/provider-warnings',{cache:'no-store'});
   if(!result.banners?.flightaware||!result.banners?.aerodatabox)
    throw new Error('Provider status unavailable');
   if(request===warningRequest.current){
    setProviderWarnings(result);
    setWarningStatus('ready');
   }
  }catch{
   if(request===warningRequest.current){
    setProviderWarnings({flightaware:0,aerodatabox:0});
    setWarningStatus('error');
   }
  }
 }
 useEffect(()=>{
  setWarningStatus('loading');
  setProviderWarnings({flightaware:0,aerodatabox:0});
  if(editing&&!manual&&user?.role&&online)
   void refreshProviderWarnings();
  return ()=>{warningRequest.current++};
 },[!!editing,manual,user?.role,user?.id,online]);
 const actualProvider=searchProvider(editing?.date??'');
 const bannerProvider=entryMode==='historical'?'aerodatabox':'flightaware';
 const providerStopped=
  providerWarnings.banners?.[actualProvider]?.stopped===true||
  providerWarnings.banners?.[bannerProvider]?.stopped===true;
 const [checking,setChecking]=useState<string[]>([]);
 const [notice,setNotice]=useState('');
 const checkLock=useRef(new Set<string>());
 const noticeVersion=useRef(0);
 useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(''),4500);return()=>clearTimeout(timer)},[notice]);
 useEffect(()=>setNotice(''),[page]);
 const [pendingModal,setPendingModal]=useState(false);
 const pendingShown=useRef(false);
 const [historyPage,setHistoryPage]=useState(1),[recentPage,setRecentPage]=useState(1);
 const [flightsReady,setFlightsReady]=useState(false),[airportsReady,setAirportsReady]=useState(false);
 const [statisticsDrilldown,setStatisticsDrilldown]=useState<StatisticsDrilldownSelection|null>(null);
 const statisticsReturnScroll=useRef<number|null>(null);
 const pageRef=useRef(page);
 const navigate=(requested:string,restoring=false)=>{const next=requested==='Admin'&&user?.role!=='admin'?'Home':requested,route=pageRoutes[next];if(!route)return;if(next!==pageRef.current){noticeVersion.current++;setNotice('')}pageRef.current=next;if(next!=='Statistics'){setStatisticsDrilldown(null);statisticsReturnScroll.current=null}else if(page===next&&statisticsDrilldown)setStatisticsDrilldown(null);if(window.location.hash!==route){if(restoring)window.history.replaceState(null,'',route);else window.history.pushState(null,'',route)}setPageState(next);if(page===next)window.scrollTo(0,0)};
 const setPage=(requested:string)=>navigate(requested);
 useEffect(()=>{fetch('/airports.json').then(r=>r.json()).then(setAirports).catch(()=>{}).finally(()=>setAirportsReady(true))},[]);
 const refreshVersion=useRef(0);
 const refreshBusy=useRef(false);
 const refresh=async(silent=false,signal?:AbortSignal)=>{
   const version=++refreshVersion.current;
   refreshBusy.current=true;
   try{
     const data=await api('/flights',{signal,cache:'no-store'});
     if(signal?.aborted||version!==refreshVersion.current)return;
     if(!Array.isArray(data))throw new Error('Invalid flight data');
     setFlights(data);
     setFlightsReady(true);
   }catch(e){
     if(!silent&&!signal?.aborted&&version===refreshVersion.current)
       setError((e as Error).message);
   }finally{
     if(version===refreshVersion.current)refreshBusy.current=false;
   }
 };useEffect(()=>{api('/auth/me').then(u=>{setUser(u);setAuth(true);if(u.role)refresh()}).catch(()=>setAuth(false))},[]);useEffect(()=>{let active=true;const version=++privacyFetchVersion.current;if(user?.role)api('/profile').then(p=>{if(active&&version===privacyFetchVersion.current)setPrivacyReview(!!p.requires_confirmation)}).catch(()=>{});else setPrivacyReview(false);return()=>{active=false}},[user?.id,user?.role]);
 useEffect(()=>{
   if(auth!==true||!user?.role||editing)return;
   let controller:AbortController|null=null;

   const sync=async()=>{
     if(document.visibilityState!=='visible'||
        !navigator.onLine||refreshBusy.current||controller)return;
     const request=new AbortController();
     controller=request;
     try{
       await refresh(true,request.signal);
     }finally{
       if(controller===request)controller=null;
     }
   };

   const resume=()=>{
     if(document.visibilityState==='visible')void sync();
     else controller?.abort();
   };

   const timer=window.setInterval(()=>void sync(),60000);
   document.addEventListener('visibilitychange',resume);
   window.addEventListener('online',resume);

   return()=>{
     window.clearInterval(timer);
     controller?.abort();
     document.removeEventListener('visibilitychange',resume);
     window.removeEventListener('online',resume);
   };
 },[auth,user?.id,user?.role,!!editing]);
 useEffect(()=>{const restore=()=>{if(auth===null)return;navigate(pageFromHash(window.location.hash)??'Home',true)};if(auth!==null)restore();window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);return()=>{window.removeEventListener('popstate',restore);window.removeEventListener('hashchange',restore)}},[auth,user?.role]);
 useEffect(()=>{window.scrollTo(0,0)},[page]);
 useLayoutEffect(()=>{if(page!=='Statistics'){statisticsReturnScroll.current=null;return}if(statisticsDrilldown){window.scrollTo(0,0);return}if(statisticsReturnScroll.current!==null){window.scrollTo(0,statisticsReturnScroll.current);statisticsReturnScroll.current=null}},[page,statisticsDrilldown]);
 useEffect(()=>{setHistoryPage(1)},[month,filter,search,sort,historyMode,historyYear]);
 async function redeem(e:React.FormEvent){e.preventDefault();try{await api('/invitations/redeem',{method:'POST',body:JSON.stringify({code})});const u=await api('/auth/me');setUser(u);navigate('Profile');setError('');refresh()}catch(e){setError(localizeServiceMessage((e as Error).message))}}
 async function save(e:React.FormEvent){e.preventDefault();if(!editing)return;try{await api('/flights'+(editing.id?'/'+editing.id:''),{method:editing.id?'PATCH':'POST',body:JSON.stringify(editing)});setEditing(null);setMessage('又多了一筆罪證。航班已儲存。');refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}
 async function check(id:string){if(checkLock.current.has(id))return;const version=++noticeVersion.current;checkLock.current.add(id);setChecking(current=>[...current,id]);setNotice('');try{const r=await api('/flights/'+id+'/refresh',{method:'POST'});const text=refreshSuccess(r,flights.some(f=>f.id===id&&(f.departure_delay!==null||f.arrival_delay!==null)));if(version===noticeVersion.current)setNotice(text);refresh()}catch(e){const raw=e instanceof ApiError?e.raw:(e as Error).message;if(version===noticeVersion.current)setNotice(refreshFailure(raw,(e as Error).message))}finally{checkLock.current.delete(id);setChecking(current=>current.filter(value=>value!==id))}}
 async function remove(id:string){if(!confirm('確定要從航班日記中刪除此筆紀錄嗎？'))return;try{await api('/flights/'+id,{method:'DELETE'});refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}
 const currentFlights=sample??flights;
 const visibleFlights=currentFlights.map(f=>withLiveSnapshot(f,Date.now())),independentFlights=currentFlights.map(independentFlight);
 const achievementDemo=!!sample;
 const achievementUserId=(user?.id||'guest')+(sample?':sample':'');
 const achievementProgress=calculateAchievementProgress(
   visibleFlights.filter(f=>achievementDemo||!f.development_seed),
   {airports}
 );
 const persistentAchievementProgress=calculateAchievementProgress(
   independentFlights.filter(f=>!f.development_seed),
   {airports}
 );
 const achievementState=useAchievements({
   currentProgress:achievementProgress,
   persistentProgress:persistentAchievementProgress,
   userId:achievementUserId,
   demo:achievementDemo,
   enabled:auth===true&&!!user?.id&&!!user?.role&&flightsReady&&airportsReady&&online,
 });
 const pendingFlights=visibleFlights.filter(f=>f.tracking?.state==='needs_confirmation');
 useEffect(()=>{if(flightsReady&&pendingFlights.length&&!pendingShown.current&&user?.role!=='viewer'){pendingShown.current=true;setPendingModal(true)}},[flightsReady,pendingFlights.length,user?.role]);
 async function reviewPending(f:Flight){setPendingModal(false);setEditing(flights.find(saved=>saved.id===f.id)||f);setAttachId(f.id);setManual(false);setEntryMode('upcoming');setMatches([]);setChoice(null);setLookupSource('flightaware');setMessage('正在載入已查詢的航班資料…');try{const r=await api('/flights/'+f.id+'/pending-cache');setMatches(r.matches);setMessage(r.expired?'先前的查詢結果已過期。請按搜尋航班，再選擇正確的航班。':'請選擇正確的航班。')}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}
 const s=stats(visibleFlights);
 const monthFlights=visibleFlights.filter(f=>f.date.slice(0,7)===month);
 const years=[...new Set(visibleFlights.map(f=>f.date.slice(0,4)))].sort((a,b)=>b.localeCompare(a));
 const terms=search.trim().toLocaleLowerCase('zh-TW').split(/\s+/).filter(Boolean);
 const rows=visibleFlights.filter(f=>{if(historyMode==='month'&&f.date.slice(0,7)!==month)return false;if(historyMode==='all'&&historyYear!=='all'&&f.date.slice(0,4)!==historyYear)return false;if(!matchesHistoryFilter(f,filter))return false;const from=airports[f.origin],to=airports[f.destination],haystack=[f.number,f.number.match(/^[A-Z]+/)?.[0],f.airline,airlineSearchText(f.airline,f.date),f.origin,f.destination,from?.name,to?.name,from?.city,to?.city,localizeAirportCity(from?.city),localizeAirportCity(to?.city)].filter(Boolean).join(' ').toLocaleLowerCase('zh-TW');return terms.every(t=>haystack.includes(t))}).sort((a,b)=>sort==='oldest'?a.date.localeCompare(b.date):sort==='delay'?(b.departure_delay??-1)-(a.departure_delay??-1)||b.date.localeCompare(a.date):b.date.localeCompare(a.date));
 useEffect(()=>setHistoryPage(page=>Math.min(page,Math.max(1,Math.ceil(rows.length/FLIGHTS_PER_PAGE)))),[rows.length]);
 useEffect(()=>setRecentPage(page=>Math.min(page,Math.max(1,Math.ceil(visibleFlights.length/FLIGHTS_PER_PAGE)))),[visibleFlights.length]);
 const renderFlight=(f:Flight)=><FlightCard key={f.id} flight={f} airports={airports}><details><summary>航班詳細資訊</summary>{f.completion_estimated&&<p>航班狀態依歷史時間推定。</p>}{f.notes&&<p>私人備註：{f.notes}</p>}{(f.manual_actual_departure||f.manual_actual_arrival)&&<p>自行輸入的實際時間：出發 {displayTime(f.manual_actual_departure)} · 抵達 {displayTime(f.manual_actual_arrival)}</p>}{f.tracking&&<>{f.tracking.source!=='aerodatabox'&&<p>監控狀態：{localizeTrackingState(f.tracking.state)}</p>}<p>最後檢查：{f.tracking.last_checked_at?new Date(f.tracking.last_checked_at).toLocaleString('zh-TW'):'尚未檢查'}</p>{f.tracking.source!=='aerodatabox'&&
       f.tracking.next_check_at!=null&&
       !['landed','cancelled','diverted'].includes(f.operational)&&
       ['active','awaiting','unavailable'].includes(f.tracking.state)&&
       <p>下次自動檢查：{new Date(f.tracking.next_check_at).toLocaleString('zh-TW')}（預定）</p>}
       {f.tracking.snapshot&&<FlightTimes snapshot={f.tracking.snapshot} recordedDepartureDelay={f.departure_delay} recordedArrivalDelay={f.arrival_delay} recordedDepartureSource={f.departure_source} departureCleared={f.field_overrides?.departure_delay?.kind==='cleared'}/>}</>}{(f.provenance==='flightaware'||f.tracking?.source==='flightaware')&&<small>包含 AeroAPI 資料，版權所有 © FlightAware LLC {new Date().getUTCFullYear()}。</small>}</details>{user?.role!=='viewer'&&!sample&&<div className="actions">{f.tracking&&f.tracking.source!=='aerodatabox'&&!['cancelled','diverted'].includes(f.operational)&&!(f.tracking.state==='complete'&&f.departure_delay!==null&&f.arrival_delay!==null)&&<button disabled={checking.includes(f.id)} onClick={()=>check(f.id)}>{checking.includes(f.id)?<><span className="refresh-spinner" aria-hidden="true"/> 更新中…</>:'更新航班狀態'}</button>}{f.tracking?.state==='needs_confirmation'&&<button onClick={()=>{void reviewPending(f)}}>尋找航班</button>}<button onClick={()=>{setEditing(flights.find(saved=>saved.id===f.id)||f);setManual(true);setEntryMode('manual');setMessage('')}}>編輯</button><button onClick={()=>remove(f.id)}>刪除</button></div>}</FlightCard>;
 const history=(items:Flight[],list:'monthly'|'recent'=page==='Home'?'recent':'monthly')=>{
  const allItems=list==='recent'?[...visibleFlights].sort((a,b)=>b.date.localeCompare(a.date)):items;
  const slice=paginateItems(allItems,list==='recent'?recentPage:historyPage);
  return <>{slice.items.length?slice.items.map(renderFlight):<p className="empty">{list==='recent'?'目前沒有航班紀錄。':'這個月份沒有符合條件的航班。'}</p>}<PaginationControls slice={slice} onPageChange={list==='recent'?setRecentPage:setHistoryPage}/></>;
 };
 const openStatisticsDrilldown=(selection:StatisticsDrilldownSelection)=>{statisticsReturnScroll.current=window.scrollY;setStatisticsDrilldown(selection)};
 if(auth===null)return <main><p>正在載入航班日記…</p></main>;
 if(!auth)return <div className="login"><div className="card"><img className="login-logo" src="/branding/logo-detailed.png" alt="抵累Queen 倒楣航空俱樂部"/><div className="kicker">倒楣航空俱樂部</div><h1>抵累Queen</h1><p>專屬於你的航班日記。</p><a className="google-button" href="/api/auth/google">使用 Google 登入</a>{error&&<p role="alert">{error}</p>}</div></div>;
 if(!user?.role)return <div className="login"><div className="card"><img className="login-logo" src="/branding/logo-detailed.png" alt="抵累Queen 倒楣航空俱樂部"/><h1>即將完成加入</h1><p>輸入邀請碼以加入航班日記。</p><form onSubmit={redeem}><label>邀請碼<input value={code} onChange={e=>setCode(e.target.value)} required autoComplete="off"/></label><button className="primary">加入日記</button></form>{error&&<p role="alert">{error}</p>}<button onClick={async()=>{await api('/auth/logout',{method:'POST'});setAuth(false)}}>登出</button></div></div>;

 return <>
  {!online&&<div className="offline-banner" role="status">連網路都要抵累是不是？目前離線，航班狀態可能不是最新資料。<button onClick={()=>location.reload()}>重新連線</button></div>}
  <header className="site-header">
   <div className="header-inner">
    <button type="button" className="brand" aria-label="抵累Queen 首頁" onClick={()=>setPage('Home')}>
     <img src="/branding/logo-mark.png" alt=""/>
     <div><b>抵累Queen</b><small>倒楣航空俱樂部</small></div>
    </button>
    <div className="header-actions">
     {import.meta.env.DEV&&<button className="dev-sample-toggle" onClick={async()=>{if(sample)setSample(null);else setSample((await import('./sampleFlights')).sampleFlights)}}>{sample?'結束示範預覽':'查看示範資料'}</button>}
     <AccountMenu name={user.name} isAdmin={user.role==='admin'} onNavigate={setPage} onLogout={async()=>{await api('/auth/logout',{method:'POST'});setAuth(false)}}/>
    </div>
   </div>
  </header>
  {achievementState.notification}
  <nav aria-label="主要導覽">{tabs.map(([name,Icon])=><button key={name} className={`${page===name?'active ':''}${name==='Home'?'home':''}`} onClick={()=>setPage(name)} aria-current={page===name?'page':undefined}><Icon size={19}/><span>{{Flights:'航班',Statistics:'統計',Home:'首頁',Map:'地圖',Achievements:'成就'}[name]}</span></button>)}</nav>
  <main>
 {privacyReview&&page!=='Profile'&&<div className="privacy-review-notice" role="status"><span>請重新檢視既有分享設定。</span><button onClick={()=>setPage('Profile')}>檢視設定</button></div>}
 {page==='Admin'&&user.role==='admin'&&<Admin airports={airports}/>}{page==='Profile'&&<ProfileSettings onSaved={()=>{privacyFetchVersion.current++;setPrivacyReview(false)}}/>}
 {sample&&<p role="status" className="notice">虛構示範資料預覽 · 無法修改，且不會更動真實紀錄。</p>}
 {page==='Home'&&<>
  <section className="hero"><div><div className="kicker">倒楣航空俱樂部</div><h1>猜猜是誰又抵累？</h1><p>機票是自己買的，人生是航空公司浪費的。</p></div><Mascot/></section>
  {pendingFlights.length>0&&user.role!=='viewer'&&<section className="pending-reminder" role="status"><strong>有 {pendingFlights.length} 班航班等你確認</strong><button onClick={()=>setPendingModal(true)}>確認航班</button></section>}
  <DashboardModules modules={[
   {id:'metrics',title:'航班統計',content:<div className="metrics">{[['✈','已完成',s.done],['☁','延誤',s.delayed],['◷','累積浪費生命',visibleFlights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?s.total:'—'],['✧','準時',s.onTime]].map(([icon,label,n])=><div className="metric card" key={label}><span>{icon}</span><strong>{n}</strong><small>{label}</small></div>)}</div>},
   {id:'recent',title:'最近航班',content:<section className="card"><div className="kicker">飛行紀錄 · 黑歷史</div><h2>最近的航班紀錄</h2>{history(visibleFlights,'recent')}<button onClick={()=>setPage('Flights')}>查看全部航班 →</button></section>},
   {id:'friends',title:'好友排行榜',content:<Friends compact airports={airports} revision={flights}/>},
   {id:'summary',title:'旅程摘要',content:<section className="card"><div className="kicker">我的航班統計</div><h2>看看你到底有多倒楣</h2><div className="summary-grid">{[['☁','被雷機率',s.rate,'%'],['◷','平均浪費生命',s.average,'分鐘'],['⌛','最慘的一次',s.longest,'分鐘'],['✕','白跑一趟',s.cancelled,'班']].map(([icon,label,value,unit])=><div key={label}><span>{icon} {label}</span><strong>{value===null?'—':value} <small>{unit}</small></strong></div>)}</div><p>機票是自己買的，人生是航空公司浪費的。</p><button onClick={()=>setPage('Achievements')}>查看成就 →</button></section>},
  ]}/>
 </>}
 {page==='Flights'&&<><div className="kicker">我的航班日記</div><h1>航班紀錄</h1><p>每段旅程都值得記下來。</p><section className="card"><div className="history-mode" role="group" aria-label="航班紀錄範圍"><button className={historyMode==='month'?'chosen':''} aria-pressed={historyMode==='month'} onClick={()=>setHistoryMode('month')}>每月紀錄</button><button className={historyMode==='all'?'chosen':''} aria-pressed={historyMode==='all'} onClick={()=>setHistoryMode('all')}>全部航班</button></div><p>{historyMode==='month'?'搜尋目前月份':'搜尋所有年份的個人航班'}</p><div className="controls history-search"><input aria-label="搜尋航班" placeholder="搜尋航班、航空公司、城市或機場" value={search} onChange={e=>setSearch(e.target.value)}/>{historyMode==='all'&&<select aria-label="航班年度" value={historyYear} onChange={e=>setHistoryYear(e.target.value)}><option value="all">歷年</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select>}<select aria-label="航班排序" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">日期：由新到舊</option><option value="oldest">日期：由舊到新</option><option value="delay">延誤時間：由長到短</option></select></div>{historyMode==='month'&&<div className="month-nav"><button aria-label="上個月" onClick={()=>setMonth(shiftMonth(month,-1))}>‹</button><h2>{formatMonth(month)}<small> · {monthFlights.length} 班航班</small></h2><button aria-label="下個月" onClick={()=>setMonth(shiftMonth(month,1))}>›</button></div>}<div className="history-filter-area"><div className="chips history-filters">{[['All','全部'],['Delayed','延誤'],['On time','準時'],['Cancelled','取消'],['scheduled','待出發'],['Unknown','待確認']].map(([value,label])=><button className={filter===value?'chosen':''} key={value} onClick={()=>setFilter(value as HistoryFilter)}>{label}</button>)}</div><div className="history-count-row"><p>符合條件：{rows.length} 班航班</p><button className="history-reset" onClick={()=>{setSearch('');setFilter('All');setSort('newest');setHistoryYear('all')}}><RotateCcw size={15} aria-hidden="true"/>清除篩選</button></div></div>{history(rows)}</section>{!sample&&<DataTools canEdit={user.role!=='viewer'} onImported={refresh}/>}</>}
 {page==='Statistics'&&<>
  <div className="kicker">數據不會說謊</div><h1>航班數據分析</h1><p>僅依據你的個人航班資料統計。</p>
  {statisticsDrilldown ? (
   <StatisticsDrilldown selection={statisticsDrilldown} flights={visibleFlights} airports={airports} renderFlight={renderFlight} onBack={()=>setStatisticsDrilldown(null)}/>
  ) : (
   <div className="statistics-layout">
    <div className="statistics-row statistics-row-two">
     <section className="card statistics-module statistics-outcome">
      <h2>航班結果</h2><p title="已完成且出發延誤未滿 15 分鐘的航班比例">人品爆發率：<strong>{s.rate===null?'—':`${Math.round(100*s.onTime/(s.onTime+s.delayed))}%`}</strong></p>
      <Suspense fallback={<p>正在載入圖表…</p>}><OutcomeChart data={[{name:'Delayed',value:s.majorDelayed},{name:'Minor delay',value:s.minorDelayed},{name:'On time',value:s.onTime},{name:'Cancelled',value:s.cancelled},{name:'Unknown',value:s.done-s.delayed-s.onTime}]}/></Suspense>
     </section>
     <section className="card statistics-module statistics-data">
      <h2>航班數據</h2>
      <div className="statistics-number-grid">
       {[
        {label:'被雷機率',description:'已完成且出發資訊完整的航班中，延誤達 15 分鐘的比例',value:s.rate,unit:'%',icon:Percent},
        {label:'累積浪費生命',description:'已完成航班的實際及預估出發延誤總分鐘數',value:visibleFlights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?s.total:null,unit:'分鐘',icon:PlaneTakeoff},
        {label:'累積抵達延誤',value:visibleFlights.some(f=>f.operational==='landed'&&f.arrival_delay!==null)?s.arrival:null,unit:'分鐘',icon:PlaneLanding},
        {label:'平均浪費生命',description:'已完成且出發資訊完整的航班平均出發延誤，包含零分鐘',value:s.average,unit:'分鐘',icon:Clock3},
        {label:'出發延誤中位數',value:s.median,unit:'分鐘',icon:ChartNoAxesCombined},
        {label:'最慘的一次',description:'最長單次出發延誤，可能包含歷史估算',value:s.longest,unit:'分鐘',icon:Timer},
       ].map(({label,description,value,unit,icon:Icon})=><div key={label}><span className="statistics-metric-label" title={description} aria-label={description?`${label}：${description}`:label}><Icon size={16} aria-hidden="true"/>{label}</span><strong>{value===null?'—':value.toLocaleString()}<small>{unit}</small></strong></div>)}
      </div>
      <small>統計包含已完成航班的出發延誤；歷史航班時間可能包含估算值。被雷機率以延誤達 15 分鐘計算。</small>
     </section>
    </div>
    <div className="statistics-row statistics-row-two">
     <Suspense fallback={<p className="statistics-full-width">正在載入統計資料…</p>}>
      <StatisticsDetails part="footprint" flights={visibleFlights} airports={airports} onSelect={openStatisticsDrilldown}/>
     </Suspense>
    </div>
    <div className="statistics-row statistics-row-two">
     <Rankings flights={visibleFlights} airports={airports} onSelect={openStatisticsDrilldown}/>
    </div>
    <Suspense fallback={<p className="statistics-full-width">正在載入統計資料…</p>}>
     <StatisticsDetails part="period" flights={visibleFlights} airports={airports} onSelect={openStatisticsDrilldown}/>
    </Suspense>
    <div className="statistics-full-width statistics-friends"><Friends airports={airports} revision={flights}/></div>
    <Suspense fallback={<p className="statistics-full-width">正在載入年度報告…</p>}>
     <div className="statistics-full-width statistics-wrapped"><Wrapped flights={visibleFlights} exportFlights={exportableFlights(currentFlights)}/></div>
    </Suspense>
   </div>
  )}
 </>}
 {page==='Map'&&<><div className="kicker">到處抵累的證據</div><h1>我的旅行地圖</h1><p>每條航線，都記錄著一段旅程。</p><section className="card"><Suspense fallback={<p>正在載入地圖…</p>}><TravelMap flights={visibleFlights} airports={airports} focus={focus} flightsReady={!!sample||flightsReady} airportsReady={airportsReady}/></Suspense></section><section className="card"><h2>護照印章</h2><div className="stamp-grid">{[...new Set(visibleFlights.filter(f=>f.operational==='landed').flatMap(f=>[f.origin,f.destination]).filter(x=>airports[x]))].map(code=>{const a=airports[code],trips=visibleFlights.filter(f=>f.operational==='landed'&&(f.origin===code||f.destination===code)).sort((x,y)=>x.date.localeCompare(y.date));return <button className="stamp" key={code} onClick={()=>setFocus({code})}><b>{code}</b><span>{localizeAirportCity(a.city)}, {localizeAirportCountry(a.country)}</span><span>{trips.length} 次造訪</span><small>首次 {trips[0]?.date} · 最近 {trips.at(-1)?.date}</small></button>})}</div></section></>}
 {page==='Achievements'&&<><div className="kicker">收藏旅程成就</div><h1>把等待化為成就。</h1><p>每一段等待，都留下了紀錄。</p><AchievementsBoard
      progress={achievementProgress}
      achievementState={achievementState}
      userId={achievementUserId}
      demo={achievementDemo}
    /></>}
 {message&&!editing&&<p role="status" className="notice">{message}</p>}</main>{notice&&<div className="refresh-toast" role="status">{notice}<button aria-label="關閉通知" onClick={()=>{noticeVersion.current++;setNotice('')}}>×</button></div>}{user.role!=='viewer'&&!sample&&!editing&&page!=='Profile'&&page!=='Admin'&&<button className="fab" aria-label="新增航班" onClick={()=>{setEditing(blank());setManual(false);setEntryMode('upcoming');setMessage('');setMatches([]);setChoice(null);setAttachId(null);setExistingMatch(false);setLookupSource('mock')}}><Plus/> <span>新增航班</span></button>}<footer>抵累Queen · 記錄每一段旅程與等待 ✧</footer>
 {pendingModal&&!editing&&<div className="overlay"><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="pending-title"><div className="dialog-head"><h2 id="pending-title">欸！找到你的航班了！</h2><button aria-label="關閉" onClick={()=>setPendingModal(false)}><X/></button></div><p>快來確認一下，才知道這次會不會又抵累。</p><div className="pending-list">{pendingFlights.map(f=><div key={f.id}><span><strong>{f.number}</strong> · {f.date}</span><button onClick={()=>void reviewPending(f)}>確認航班並開始追蹤</button></div>)}</div><button onClick={()=>setPendingModal(false)}>稍後再說</button></div></div>}
 {editing&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setEditing(null)}}>
  <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="form-title">
   <div className="dialog-head"><h2 id="form-title">{editing.id?'編輯航班':'新增航班'}</h2><button onClick={()=>setEditing(null)} aria-label="關閉"><X/></button></div>
   <p>又買機票了？請先輸入航班編號與當地出發日期。</p>
   {(!editing.id||attachId)&&<div className="entry-modes" role="group" aria-label="新增航班方式">
    <button type="button" aria-pressed={entryMode==='upcoming'} className={entryMode==='upcoming'?'chosen':''} onClick={()=>{setEntryMode('upcoming');setManual(false);setMatches([]);setChoice(null);setMessage('')}}>即將出發</button>
    <button type="button" aria-pressed={entryMode==='historical'} className={entryMode==='historical'?'chosen':''} onClick={()=>{setEntryMode('historical');setManual(false);setMatches([]);setChoice(null);setMessage('')}}>歷史航班</button>
    <button type="button" aria-pressed={entryMode==='manual'} className={entryMode==='manual'?'chosen':''} onClick={()=>{setEntryMode('manual');setManual(true);setMatches([]);setChoice(null);setMessage('')}}>手動輸入</button>
   </div>}
    {!manual&&entryMode!=='manual'&&online&&
     <ProviderQuotaBanner
      provider={bannerProvider}
      info={providerWarnings.banners?.[bannerProvider]}
     />
    }
    {!manual&&entryMode!=='manual'&&online&&
     actualProvider!==bannerProvider&&
     providerWarnings.banners?.[actualProvider]?.stopped&&
     <ProviderQuotaBanner
      provider={actualProvider}
      info={providerWarnings.banners?.[actualProvider]}
     />
    }
   <p className="mode-hint">{entryMode==='upcoming'?'FlightAware 即時與近期航班查詢。實際資料來源依日期及伺服器規則決定。':entryMode==='historical'?'近期歷史航班可能由 FlightAware 查詢；較早的航班依涵蓋範圍使用 AeroDataBox。':'手動輸入不會發出航班資料 API 要求。'}</p>
   <form onSubmit={save}>
    <div className="fields">
     <label>航班編號<input required value={editing.number} placeholder="BR52" onChange={e=>{setEditing({...editing,number:e.target.value.toUpperCase()});setExistingMatch(false);setMatches([]);setChoice(null)}}/></label>
     <label>當地出發日期<input required type="date" value={editing.date} onChange={e=>{setEditing({...editing,date:e.target.value});setExistingMatch(false);setMatches([]);setChoice(null)}}/></label>
    </div>
    {!manual&&<div className="actions">
     <button type="button" className="primary" disabled={searching||providerStopped||warningStatus!=='ready'||!providerWarnings.banners||!online} onClick={async()=>{if(searchLock.current||providerStopped||warningStatus!=='ready'||!providerWarnings.banners||!online)return;searchLock.current=true;setSearching(true);try{const r=await api('/flights/search',{method:'POST',body:JSON.stringify({number:editing.number,date:editing.date,flight_id:attachId,search_anyway:existingMatch})});setMessage(r.matches?.length?'':localizeServiceMessage(r.message));setMatches(r.matches);setExistingMatch(!!r.existing);setLookupSource(r.source||'mock');setChoice(null)}catch(e){setMessage(localizeServiceMessage((e as Error).message))}finally{searchLock.current=false;setSearching(false);void refreshProviderWarnings()}}}>{providerStopped?'查詢服務暫停':searching?'搜尋中…':warningStatus==='loading'?'確認查詢狀態中…':warningStatus==='error'||!providerWarnings.banners?'查詢狀態未確認':entryMode==='historical'?'搜尋歷史航班':'搜尋航班'}</button>
     {entryMode==='upcoming'&&!attachId&&<button type="submit" className="secondary-action">先儲存，稍後確認</button>}
    </div>}
    {!manual&&online&&warningStatus==='error'&&<button type="button" onClick={()=>void refreshProviderWarnings()}>重新確認查詢狀態</button>}
    {searching&&<p role="status">正在確認航空公司有沒有騙你⋯</p>}
    {!manual&&matches.map((match,i)=>{const calculated=calculateFlightTimes(match),hint=completionHint(match,match.operational);const tone=(hint||isPastUnconfirmed(match))?'unknown':match.operational==='cancelled'?'cancelled':match.operational==='diverted'?'diverted':match.operational==='landed'?(diaryDeparture(match.departure_delay,match).minutes===null?'landed':departureTone(diaryDeparture(match.departure_delay,match).minutes)):match.operational==='scheduled'&&!isPastUnconfirmed(match)?'upcoming':['departed','in_flight'].includes(match.operational)?'inflight':'unknown';const approximate=match.time_provenance==='approximate_historical';const difference=match.actual_departure?timeDifference(match.scheduled_departure,match.actual_departure):match.estimated_departure?`${approximate?'約':'預估'}${timeDifference(match.scheduled_departure,match.estimated_departure)}`:null;return <div className={`ticket provider-result flight-tone-${tone} ${choice===i?'provider-result-selected':''}`} key={i}><div><div className="kicker">{match.date} · {match.number}</div><p className="result-airline">{airlineIdentity(match.airline,match.date)||'航空公司待確認'}</p><div className="route">{match.origin||'?'} <span aria-hidden="true">✈</span> {match.destination||'?'}</div><p>{localizeAirportCity(airports[match.origin]?.city)||'城市待確認'} → {localizeAirportCity(airports[match.destination]?.city)||'城市待確認'}</p><p>預定出發：{displayTime(match.scheduled_departure,match.origin_timezone,match.departure_movement?.scheduled_local)}<br/>預定抵達：{displayTime(match.scheduled_arrival,match.destination_timezone,match.arrival_movement?.scheduled_local)}</p>{calculated.calculatedArrival&&<p>推算抵達：{displayTime(calculated.calculatedArrival,match.destination_timezone)}</p>}{difference&&<p>{difference}</p>}</div><div className="result-selection"><span className={`badge operational-${hint||isPastUnconfirmed(match)?'unknown':match.operational||'unknown'}`}>{hint??operationalStatus(match.operational,match.actual_arrival,match.date)}</span><button type="button" aria-pressed={choice===i} onClick={()=>{if(lookupSource!=='mock'){setChoice(i)}else{setEditing({...editing,...match});setManual(true);setEntryMode('manual');setMatches([])}}}>{choice===i?'已選取':'選取此航班'}</button></div></div>})}
    {lookupSource==='aerodatabox'&&matches.length>0&&<AeroDataBoxAttribution/>}
    {lookupSource==='flightaware'&&matches.length>0&&<small>包含 AeroAPI 資料，版權所有 © FlightAware LLC {new Date().getUTCFullYear()}。</small>}
    {choice!==null&&lookupSource!=='mock'&&<div className="provider-confirm-actions"><button type="button" className="primary" onClick={async()=>{try{await api('/flights/provider-confirm',{method:'POST',body:JSON.stringify({number:editing.number,date:editing.date,index:choice,flight_id:attachId,source:lookupSource})});setEditing(null);setChoice(null);refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}}>確認並儲存航班</button></div>}
    {manual&&<>
     <div className="fields">
      <label>航空公司<input value={editing.airline} onChange={e=>setEditing({...editing,airline:e.target.value})}/>{editing.airline&&airlineIdentity(editing.airline,editing.date)!==editing.airline.trim()&&<small>顯示為 {airlineIdentity(editing.airline,editing.date)}</small>}</label>
      <datalist id="airport-list">{Object.values(airports).map(a=><option key={a.code} value={a.code}>{a.city} · {a.name}</option>)}</datalist>
      <label>出發機場<input list="airport-list" maxLength={4} value={editing.origin} onChange={e=>setEditing({...editing,origin:e.target.value.toUpperCase()})}/></label>
      <label>抵達機場<input list="airport-list" maxLength={4} value={editing.destination} onChange={e=>setEditing({...editing,destination:e.target.value.toUpperCase()})}/></label>
      <label>航班狀態<select value={editing.operational} onChange={e=>setEditing({...editing,operational:e.target.value})}>{[['unknown','待確認'],['scheduled','待出發'],['departed','已起飛'],['in_flight','飛行中'],['landed','已抵達'],['cancelled','取消'],['diverted','轉降']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>出發延誤（分鐘）<input type="number" min="0" value={editing.departure_delay??''} onChange={e=>setEditing({...editing,departure_delay:e.target.value===''?null:Number(e.target.value)})}/></label>
      <label>抵達延誤（分鐘）<input type="number" min="0" value={editing.arrival_delay??''} onChange={e=>setEditing({...editing,arrival_delay:e.target.value===''?null:Number(e.target.value)})}/></label>
      {editing.id&&<><div className="timestamp-field"><label>自行輸入實際出發時間<input type="text" placeholder="2026-01-01T12:30+08:00" value={editing.manual_actual_departure??''} onChange={e=>setEditing({...editing,manual_actual_departure:e.target.value||null,clear_actual_departure:!e.target.value})}/></label><label className="timestamp-clear"><input type="checkbox" checked={editing.clear_actual_departure??editing.field_overrides?.actual_departure?.kind==='cleared'} disabled={editing.field_overrides?.actual_departure?.kind==='cleared'&&editing.clear_actual_departure!==false} onChange={e=>setEditing({...editing,clear_actual_departure:e.target.checked,...(e.target.checked?{manual_actual_departure:null}:{})})}/> 清除實際出發時間</label></div><div className="timestamp-field"><label>自行輸入實際抵達時間<input type="text" placeholder="2026-01-01T16:30-05:00" value={editing.manual_actual_arrival??''} onChange={e=>setEditing({...editing,manual_actual_arrival:e.target.value||null,clear_actual_arrival:!e.target.value})}/></label><label className="timestamp-clear"><input type="checkbox" checked={editing.clear_actual_arrival??editing.field_overrides?.actual_arrival?.kind==='cleared'} disabled={editing.field_overrides?.actual_arrival?.kind==='cleared'&&editing.clear_actual_arrival!==false} onChange={e=>setEditing({...editing,clear_actual_arrival:e.target.checked,...(e.target.checked?{manual_actual_arrival:null}:{})})}/> 清除實際抵達時間</label></div><small className="wide">請輸入含 UTC 時差的時間，例如 2026-01-01T12:30+08:00。這些時間由你自行提供。</small></>}
      {editing.id&&editing.field_overrides&&Object.keys(editing.field_overrides).length>0&&<div className="wide"><small>手動修正／既有資料。先儲存其他編輯，再恢復使用航班服務資料。</small>{Object.entries(editing.field_overrides).filter(([field])=>['airline','origin','destination','operational','departure_delay','arrival_delay','actual_departure','actual_arrival'].includes(field)).map(([field])=><button key={field} type="button" disabled={(()=>{const saved=flights.find(f=>f.id===editing.id);return !saved||['number','date','airline','origin','destination','operational','departure_delay','arrival_delay','notes','manual_actual_departure','manual_actual_arrival','clear_actual_departure','clear_actual_arrival'].some(k=>saved[k as keyof Flight]!==editing[k as keyof Flight])})()} onClick={async()=>{try{await api('/flights/'+editing.id+'/overrides/'+field+'/reset',{method:'POST'});const all=await api('/flights') as Flight[];setFlights(all);setEditing(all.find(f=>f.id===editing.id)??null);setMessage('已恢復使用航班服務資料。')}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}}>{{airline:'航空公司',origin:'出發機場',destination:'抵達機場',operational:'航班狀態',departure_delay:'出發延誤',arrival_delay:'抵達延誤',actual_departure:'實際出發時間',actual_arrival:'實際抵達時間'}[field]}：恢復使用航班服務資料</button>)}</div>}
      <label className="wide">私人備註<textarea value={editing.notes} onChange={e=>setEditing({...editing,notes:e.target.value})}/></label>
     </div>
     <button className="primary">儲存航班</button>
    </>}
    {message&&<p role="status">{message}</p>}
   </form>
  </div>
 </div>}
 </>;
}

createRoot(document.getElementById('root')!).render(<App/>);
