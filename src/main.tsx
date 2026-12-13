import React,{Suspense,lazy,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Plane,BarChart3,House,Map as MapIcon,Award,Plus,X,Percent,PlaneTakeoff,PlaneLanding,Clock3,ChartNoAxesCombined,Timer} from 'lucide-react';
import {Flight,stats,achievements,punctuality} from './model';
import './style.css';
import {AeroDataBoxAttribution,FlightCard} from './FlightCard';
import {FlightTimes,formatFlightTime,operationalStatus} from './FlightTimes';
import {filterFlightsForMonth,flightStatus,formatMonth,localizeCity as localizeAirportCity,localizeCountry as localizeAirportCountry,localizeServiceMessage,localizeTrackingState,matchesHistoryFilter,shiftMonth,type HistoryFilter} from './localization';
import {Admin} from './Admin';
import {DashboardModules} from './DashboardModules';
import {Rankings} from './Rankings';
import {DataTools} from './DataTools';
import {Friends,ProfileSettings} from './Friends';
import {AchievementsBoard} from './AchievementsBoard';
import {AccountMenu} from './AccountMenu';
import {FLIGHTS_PER_PAGE,PaginationControls,paginateItems} from './Pagination';
import type {Airports} from './Map';
import {StatisticsDrilldown,type StatisticsDrilldownSelection} from './StatisticsDrilldown';
const OutcomeChart=lazy(()=>import('./OutcomeChart').then(m=>({default:m.OutcomeChart})));
const StatisticsDetails=lazy(()=>import('./StatisticsDetails').then(m=>({default:m.StatisticsDetails})));
const Wrapped=lazy(()=>import('./Wrapped').then(m=>({default:m.Wrapped})));
const TravelMap=lazy(()=>import('./Map').then(m=>({default:m.TravelMap})));
const blank=():Flight=>({id:'',number:'',date:new Date().toLocaleDateString('en-CA'),airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null,notes:''});
async function api(path:string,options:RequestInit={}){const r=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});const d=await r.json();if(!r.ok)throw Error(localizeServiceMessage(d.error||'發生錯誤，請稍後再試。'));return d}
function Mascot(){return <div className="mascot"><span>蛤？又延誤？！</span><svg viewBox="0 0 200 150" role="img" aria-label="戴皇冠哭哭的包子"><g stroke="#47334f" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M59 120 Q38 105 42 76 Q42 38 73 25 Q95 12 122 24 Q151 36 158 69 Q167 103 144 122 Q103 143 59 120Z" fill="#fff8ec"/><path d="M82 25 96 10 105 23 123 11 130 30" fill="#f7cc60"/><path d="M67 66 Q76 53 86 66 M113 66 Q123 53 133 66" fill="none"/><path d="M72 74 Q71 90 62 101 Q80 108 83 84 M125 74 Q126 90 135 101 Q117 108 115 84" fill="#9bd4f1" stroke="#6ba6d3"/><ellipse cx="65" cy="84" rx="11" ry="5" fill="#f5b5ce" stroke="none"/><ellipse cx="136" cy="84" rx="11" ry="5" fill="#f5b5ce" stroke="none"/><path d="M90 87 Q100 78 110 87 Q107 108 100 109 Q92 107 90 87" fill="#e7a1be"/><path d="M44 94 Q24 74 15 86 Q14 98 44 112 M157 95 Q178 74 186 87 Q187 98 157 112" fill="#fff8ec"/></g></svg></div>}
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
 const [auth,setAuth]=useState<boolean|null>(null),[user,setUser]=useState<{id?:string;name:string;role:string|null}|null>(null),[code,setCode]=useState(''),[error,setError]=useState(''),[flights,setFlights]=useState<Flight[]>([]),[page,setPageState]=useState<string>('Home'),[editing,setEditing]=useState<Flight|null>(null),[manual,setManual]=useState(false),[entryMode,setEntryMode]=useState<'upcoming'|'historical'|'manual'>('upcoming'),[message,setMessage]=useState(''),[filter,setFilter]=useState<HistoryFilter>('All'),[search,setSearch]=useState(''),[sort,setSort]=useState('newest'),[month,setMonth]=useState(new Date().toLocaleDateString('en-CA').slice(0,7)),[airports,setAirports]=useState<Airports>({}),[focus,setFocus]=useState<{code:string}|null>(null),[matches,setMatches]=useState<(Flight & import('./model').FlightSnapshot)[]>([]),[lookupSource,setLookupSource]=useState('mock'),[choice,setChoice]=useState<number|null>(null),[attachId,setAttachId]=useState<string|null>(null),[existingMatch,setExistingMatch]=useState(false),[sample,setSample]=useState<Flight[]|null>(null);
 const [providerWarnings,setProviderWarnings]=useState<{flightaware:number;aerodatabox:number}>({flightaware:0,aerodatabox:0});
 useEffect(()=>{if(editing&&!manual&&user?.role)api('/provider-warnings').then(setProviderWarnings).catch(()=>setProviderWarnings({flightaware:0,aerodatabox:0}))},[!!editing,manual,user?.role]);
 const lookupAge=editing?(Date.now()-Date.parse(editing.date+'T12:00:00Z'))/86400000:NaN;
 const providerWarning=lookupAge>8&&lookupAge<=365?providerWarnings.aerodatabox:providerWarnings.flightaware;
 const [historyPage,setHistoryPage]=useState(1),[recentPage,setRecentPage]=useState(1);
 const [flightsReady,setFlightsReady]=useState(false),[airportsReady,setAirportsReady]=useState(false);
 const [statisticsDrilldown,setStatisticsDrilldown]=useState<StatisticsDrilldownSelection|null>(null);
 const statisticsReturnScroll=useRef<number|null>(null);
 const navigate=(requested:string,restoring=false)=>{const next=requested==='Admin'&&user?.role!=='admin'?'Home':requested,route=pageRoutes[next];if(!route)return;if(next!=='Statistics'){setStatisticsDrilldown(null);statisticsReturnScroll.current=null}else if(page===next&&statisticsDrilldown)setStatisticsDrilldown(null);if(window.location.hash!==route){if(restoring)window.history.replaceState(null,'',route);else window.history.pushState(null,'',route)}setPageState(next);if(page===next)window.scrollTo(0,0)};
 const setPage=(requested:string)=>navigate(requested);
 useEffect(()=>{fetch('/airports.json').then(r=>r.json()).then(setAirports).catch(()=>{}).finally(()=>setAirportsReady(true))},[]);
 const refresh=()=>api('/flights').then(data=>{setFlights(data);setFlightsReady(true)}).catch(e=>setError(e.message));useEffect(()=>{api('/auth/me').then(u=>{setUser(u);setAuth(true);if(u.role)refresh()}).catch(()=>setAuth(false))},[]);useEffect(()=>{let active=true;const version=++privacyFetchVersion.current;if(user?.role)api('/profile').then(p=>{if(active&&version===privacyFetchVersion.current)setPrivacyReview(!!p.requires_confirmation)}).catch(()=>{});else setPrivacyReview(false);return()=>{active=false}},[user?.id,user?.role]);
 useEffect(()=>{const restore=()=>{if(auth===null)return;navigate(pageFromHash(window.location.hash)??'Home',true)};if(auth!==null)restore();window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);return()=>{window.removeEventListener('popstate',restore);window.removeEventListener('hashchange',restore)}},[auth,user?.role]);
 useEffect(()=>{window.scrollTo(0,0)},[page]);
 useLayoutEffect(()=>{if(page!=='Statistics'){statisticsReturnScroll.current=null;return}if(statisticsDrilldown){window.scrollTo(0,0);return}if(statisticsReturnScroll.current!==null){window.scrollTo(0,statisticsReturnScroll.current);statisticsReturnScroll.current=null}},[page,statisticsDrilldown]);
 useEffect(()=>{setHistoryPage(1)},[month,filter,search,sort]);
 async function redeem(e:React.FormEvent){e.preventDefault();try{await api('/invitations/redeem',{method:'POST',body:JSON.stringify({code})});const u=await api('/auth/me');setUser(u);navigate('Profile');setError('');refresh()}catch(e){setError(localizeServiceMessage((e as Error).message))}}
 async function save(e:React.FormEvent){e.preventDefault();if(!editing)return;try{await api('/flights'+(editing.id?'/'+editing.id:''),{method:editing.id?'PATCH':'POST',body:JSON.stringify(editing)});setEditing(null);setMessage('又多了一筆罪證。航班已儲存。');refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}
 async function check(id:string){try{const r=await api('/flights/'+id+'/refresh',{method:'POST'});setMessage(localizeServiceMessage(r.message));refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}
 async function remove(id:string){if(!confirm('確定要從航班日記中刪除此筆紀錄嗎？'))return;try{await api('/flights/'+id,{method:'DELETE'});refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}
 const currentFlights=sample??flights;
 const visibleFlights=currentFlights.map(f=>{const p=f.tracking?.snapshot;return p?{...f,airline:p.airline,origin:p.origin,destination:p.destination,operational:p.operational,departure_delay:p.departure_delay,arrival_delay:p.arrival_delay}:f});
 const s=stats(visibleFlights),awards=achievements(visibleFlights,airports);
 const monthFlights=visibleFlights.filter(f=>f.date.slice(0,7)===month);
 const rows=filterFlightsForMonth(visibleFlights,month,filter,search,f=>[airports[f.origin]?.city||'',airports[f.destination]?.city||'']).sort((a,b)=>sort==='oldest'?a.date.localeCompare(b.date):sort==='delay'?(b.departure_delay??-1)-(a.departure_delay??-1):b.date.localeCompare(a.date));
 useEffect(()=>setHistoryPage(page=>Math.min(page,Math.max(1,Math.ceil(rows.length/FLIGHTS_PER_PAGE)))),[rows.length]);
 useEffect(()=>setRecentPage(page=>Math.min(page,Math.max(1,Math.ceil(visibleFlights.length/FLIGHTS_PER_PAGE)))),[visibleFlights.length]);
 const renderFlight=(f:Flight)=><FlightCard key={f.id} flight={f} airports={airports}><details><summary>航班詳細資訊</summary>{f.notes&&<p>私人備註：{f.notes}</p>}{f.tracking&&<>{f.tracking.source!=='aerodatabox'&&<p>監控狀態：{localizeTrackingState(f.tracking.state)}</p>}<p>最後檢查：{f.tracking.last_checked_at?new Date(f.tracking.last_checked_at).toLocaleString('zh-TW'):'尚未檢查'}</p>{f.tracking.snapshot&&<FlightTimes snapshot={f.tracking.snapshot}/>}{f.tracking.source==='aerodatabox'&&<p>此航班資料暫存六天{f.tracking.expires_at?`，到期時間：${new Date(f.tracking.expires_at).toLocaleString('zh-TW')}`:''}。</p>}</>}{(f.provenance==='flightaware'||f.tracking?.source==='flightaware')&&<small>包含 AeroAPI 資料，版權所有 © FlightAware LLC {new Date().getUTCFullYear()}。</small>}</details>{user?.role!=='viewer'&&!sample&&<div className="actions">{f.tracking&&f.tracking.source!=='aerodatabox'&&<button onClick={()=>check(f.id)}>更新航班狀態</button>}{f.tracking?.state==='needs_confirmation'&&<button onClick={()=>{setEditing(flights.find(saved=>saved.id===f.id)||f);setAttachId(f.id);setManual(false);setEntryMode('upcoming');setMatches([]);setChoice(null);setMessage('請搜尋並選取正確航班。')}}>尋找航班</button>}<button onClick={()=>{setEditing(flights.find(saved=>saved.id===f.id)||f);setManual(true);setEntryMode('manual');setMessage('')}}>編輯</button><button onClick={()=>remove(f.id)}>刪除</button></div>}</FlightCard>;
 const history=(items:Flight[],list:'monthly'|'recent'=page==='Home'?'recent':'monthly')=>{
  const allItems=list==='recent'?[...visibleFlights].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)):items;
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
  <nav aria-label="主要導覽">{tabs.map(([name,Icon])=><button key={name} className={`${page===name?'active ':''}${name==='Home'?'home':''}`} onClick={()=>setPage(name)} aria-current={page===name?'page':undefined}><Icon size={19}/><span>{{Flights:'航班',Statistics:'統計',Home:'首頁',Map:'地圖',Achievements:'成就'}[name]}</span></button>)}</nav>
  <main>
 {privacyReview&&page!=='Profile'&&<div className="privacy-review-notice" role="status"><span>請重新檢視既有分享設定。</span><button onClick={()=>setPage('Profile')}>檢視設定</button></div>}
 {page==='Admin'&&user.role==='admin'&&<Admin/>}{page==='Profile'&&<ProfileSettings onSaved={()=>{privacyFetchVersion.current++;setPrivacyReview(false)}}/>}
 {sample&&<p role="status" className="notice">虛構示範資料預覽 · 無法修改，且不會更動真實紀錄。</p>}
 {page==='Home'&&<>
  <section className="hero"><div><div className="kicker">倒楣航空俱樂部</div><h1>猜猜又是誰抵累？</h1><p>機票是自己買的，人生是航空公司浪費的。</p></div><Mascot/></section>
  <DashboardModules modules={[
   {id:'metrics',title:'航班統計',content:<div className="metrics">{[['✈','已完成',s.done],['☁','延誤',s.delayed],['◷','浪費生命（已確認出發延誤分鐘）',visibleFlights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?s.total:'—'],['✧','準時',s.onTime]].map(([icon,label,n])=><div className="metric card" key={label}><span>{icon}</span><strong>{n}</strong><small>{label}</small></div>)}</div>},
   {id:'recent',title:'最近航班',content:<section className="card"><div className="kicker">飛行紀錄 · 黑歷史</div><h2>最近的航班紀錄</h2>{history(visibleFlights,'recent')}<button onClick={()=>setPage('Flights')}>查看全部航班 →</button></section>},
   {id:'friends',title:'好友排行榜',content:<Friends compact airports={airports}/>},
   {id:'summary',title:'旅程摘要',content:<section className="card"><div className="kicker">我的航班統計</div><h2>你的航班日記</h2><p>被雷機率（已完成且出發資訊完整） <b>{s.rate===null?'—':s.rate+'%'}</b></p><p>每次平均浪費生命（出發延誤） <b>{s.average===null?'—':s.average+' 分鐘'}</b></p><p>人生最漫長的一次等待（出發延誤） <b>{s.longest===null?'—':s.longest+' 分鐘'}</b></p><p>取消航班 <b>{s.cancelled}</b></p><button onClick={()=>setPage('Achievements')}>查看成就 →</button></section>},
  ]}/>
 </>}
 {page==='Flights'&&<><div className="kicker">我的航班日記</div><h1>航班紀錄</h1><p>每段旅程都值得記下來。</p><section className="card"><div className="controls history-search"><input aria-label="搜尋航班" placeholder="搜尋航班編號、航空公司或機場…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="航班排序" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">日期：由新到舊</option><option value="oldest">日期：由舊到新</option><option value="delay">延誤時間：由長到短</option></select></div><div className="month-nav"><button aria-label="上個月" onClick={()=>setMonth(shiftMonth(month,-1))}>‹</button><h2>{formatMonth(month)}<small> · {monthFlights.length} 班航班</small></h2><button aria-label="下個月" onClick={()=>setMonth(shiftMonth(month,1))}>›</button></div><div className="chips history-filters">{[['All','全部'],['Delayed','延誤'],['On time','準時'],['Cancelled','取消'],['scheduled','待出發'],['Unknown','待確認']].map(([value,label])=><button className={filter===value?'chosen':''} key={value} onClick={()=>setFilter(value as HistoryFilter)}>{label}</button>)}</div>{history(rows)}</section>{!sample&&<DataTools canEdit={user.role!=='viewer'} onImported={refresh}/>}</>}
 {page==='Statistics'&&<>
  <div className="kicker">數據不會說謊</div><h1>航班數據分析</h1><p>僅依據你的個人航班資料統計。</p>
  {statisticsDrilldown ? (
   <StatisticsDrilldown selection={statisticsDrilldown} flights={visibleFlights} airports={airports} renderFlight={renderFlight} onBack={()=>setStatisticsDrilldown(null)}/>
  ) : (
   <div className="statistics-layout">
    <div className="statistics-row statistics-row-two">
     <section className="card statistics-module statistics-outcome">
      <h2>航班結果</h2>
      <Suspense fallback={<p>正在載入圖表…</p>}><OutcomeChart data={[{name:'Delayed',value:s.delayed},{name:'On time',value:s.onTime},{name:'Cancelled',value:s.cancelled},{name:'Unknown',value:s.done-s.delayed-s.onTime}]}/></Suspense>
     </section>
     <section className="card statistics-module statistics-data">
      <h2>航班數據</h2>
      <div className="statistics-number-grid">
       {[
        {label:'被雷機率',description:'已完成且出發資訊完整的航班中，延誤至少 15 分鐘的比例',value:s.rate,unit:'%',icon:Percent},
        {label:'累積浪費生命',description:'已確認出發延誤的總分鐘數',value:visibleFlights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?s.total:null,unit:'分鐘',icon:PlaneTakeoff},
        {label:'累積抵達延誤',value:visibleFlights.some(f=>f.operational==='landed'&&f.arrival_delay!==null)?s.arrival:null,unit:'分鐘',icon:PlaneLanding},
        {label:'每次平均浪費生命',description:'已完成且出發資訊完整的航班平均出發延誤，包含零分鐘',value:s.average,unit:'分鐘',icon:Clock3},
        {label:'出發延誤中位數',value:s.median,unit:'分鐘',icon:ChartNoAxesCombined},
        {label:'人生最漫長的一次等待',description:'最長單次已確認出發延誤',value:s.longest,unit:'分鐘',icon:Timer},
       ].map(({label,description,value,unit,icon:Icon})=><div key={label}><span className="statistics-metric-label" title={description} aria-label={description?`${label}：${description}`:label}><Icon size={16} aria-hidden="true"/>{label}</span><strong>{value===null?'—':value.toLocaleString()}<small>{unit}</small></strong></div>)}
      </div>
      <small>浪費生命為已確認的出發延誤；被雷機率僅以已完成且出發資訊完整的航班計算（延誤至少 15 分鐘）。</small>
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
    <div className="statistics-full-width statistics-friends"><Friends airports={airports}/></div>
    <Suspense fallback={<p className="statistics-full-width">正在載入年度報告…</p>}>
     <div className="statistics-full-width statistics-wrapped"><Wrapped flights={currentFlights}/></div>
    </Suspense>
   </div>
  )}
 </>}
 {page==='Map'&&<><div className="kicker">到處抵累的證據</div><h1>我的旅行地圖</h1><p>每條航線，都記錄著一段旅程。</p><section className="card"><Suspense fallback={<p>正在載入地圖…</p>}><TravelMap flights={visibleFlights} airports={airports} focus={focus} flightsReady={!!sample||flightsReady} airportsReady={airportsReady}/></Suspense></section><section className="card"><h2>護照印章</h2><div className="stamp-grid">{[...new Set(visibleFlights.filter(f=>f.operational==='landed').flatMap(f=>[f.origin,f.destination]).filter(x=>airports[x]))].map(code=>{const a=airports[code],trips=visibleFlights.filter(f=>f.operational==='landed'&&(f.origin===code||f.destination===code)).sort((x,y)=>x.date.localeCompare(y.date));return <button className="stamp" key={code} onClick={()=>setFocus({code})}><b>{code}</b><span>{localizeAirportCity(a.city)}, {localizeAirportCountry(a.country)}</span><span>{trips.length} 次造訪</span><small>首次 {trips[0]?.date} · 最近 {trips.at(-1)?.date}</small></button>})}</div></section></>}
 {page==='Achievements'&&<><div className="kicker">收藏旅程成就</div><h1>把等待化為成就。</h1><p>每一段等待，都留下了紀錄。</p><AchievementsBoard awards={awards} userId={(user.id||'guest')+(sample?':sample':'')}/></>}
 {message&&!editing&&<p role="status" className="notice">{message}</p>}</main>{user.role!=='viewer'&&!sample&&!editing&&<button className="fab" aria-label="新增航班" onClick={()=>{setEditing(blank());setManual(false);setEntryMode('upcoming');setMessage('');setMatches([]);setChoice(null);setAttachId(null);setExistingMatch(false);setLookupSource('mock')}}><Plus/> <span>新增航班</span></button>}<footer>抵累Queen · 記錄每一段旅程與等待 ✧</footer>
 {editing&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setEditing(null)}}>
  <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="form-title">
   <div className="dialog-head"><h2 id="form-title">{editing.id?'編輯航班':'新增航班'}</h2><button onClick={()=>setEditing(null)} aria-label="關閉"><X/></button></div>
   <p>又買機票了？請先輸入航班編號與當地出發日期。</p>
   {(!editing.id||attachId)&&<div className="entry-modes" role="group" aria-label="新增航班方式">
    <button type="button" aria-pressed={entryMode==='upcoming'} className={entryMode==='upcoming'?'chosen':''} onClick={()=>{setEntryMode('upcoming');setManual(false);setMatches([]);setChoice(null);setMessage('')}}>即將出發</button>
    <button type="button" aria-pressed={entryMode==='historical'} className={entryMode==='historical'?'chosen':''} onClick={()=>{setEntryMode('historical');setManual(false);setMatches([]);setChoice(null);setMessage('')}}>歷史航班</button>
    <button type="button" aria-pressed={entryMode==='manual'} className={entryMode==='manual'?'chosen':''} onClick={()=>{setEntryMode('manual');setManual(true);setMatches([]);setChoice(null);setMessage('')}}>手動輸入</button>
   </div>}
   {!manual&&(providerWarning>=80)&&<p role="status" className={providerWarning>=90?'notice quota-warning-high':'notice'}>{providerWarning>=90?'航班查詢額度已使用達九成，可能即將無法查詢；您仍可手動輸入。':'航班查詢額度已使用達八成；您仍可手動輸入。'}</p>}
   <p className="mode-hint">{entryMode==='upcoming'?'FlightAware 即時與近期航班查詢。實際資料來源依日期及伺服器規則決定。':entryMode==='historical'?'AeroDataBox 歷史航班查詢。可查日期依服務涵蓋範圍與額度而定；系統會保留伺服器端的來源與使用限制。':'手動輸入不會發出航班資料 API 要求。'}</p>
   <form onSubmit={save}>
    <div className="fields">
     <label>航班編號<input required value={editing.number} placeholder="BR52" onChange={e=>{setEditing({...editing,number:e.target.value.toUpperCase()});setExistingMatch(false);setMatches([]);setChoice(null)}}/></label>
     <label>當地出發日期<input required type="date" value={editing.date} onChange={e=>{setEditing({...editing,date:e.target.value});setExistingMatch(false);setMatches([]);setChoice(null)}}/></label>
    </div>
    {!manual&&<div className="actions">
     <button type="button" className="primary" disabled={searching} onClick={async()=>{if(searchLock.current)return;searchLock.current=true;setSearching(true);try{const r=await api('/flights/search',{method:'POST',body:JSON.stringify({number:editing.number,date:editing.date,flight_id:attachId,search_anyway:existingMatch})});setMessage(localizeServiceMessage(r.message));setMatches(r.matches);setExistingMatch(!!r.existing);setLookupSource(r.source||'mock');setChoice(null)}catch(e){setMessage(localizeServiceMessage((e as Error).message))}finally{searchLock.current=false;setSearching(false);api('/provider-warnings').then(setProviderWarnings).catch(()=>{})}}}>{searching?'搜尋中…':entryMode==='historical'?'搜尋歷史航班':'搜尋航班'}</button>
     {entryMode==='upcoming'&&!attachId&&<button type="submit" className="secondary-action">先儲存，稍後確認</button>}
    </div>}
    {searching&&<p role="status">正在確認航空公司有沒有騙你⋯</p>}
    {!manual&&matches.map((match,i)=><div className="ticket provider-result" key={i}><div><strong>{match.number} · {match.date}</strong><p>{match.airline||'航空公司待確認'} · {operationalStatus(match.operational,match.actual_arrival)}</p><p>{match.origin||'?'}（{localizeAirportCity(airports[match.origin]?.city)||'城市待確認'}） → {match.destination||'?'}（{localizeAirportCity(airports[match.destination]?.city)||'城市待確認'}）</p><p>預定出發：{formatFlightTime(match.scheduled_departure,match.origin_timezone)}<br/>預定抵達：{formatFlightTime(match.scheduled_arrival,match.destination_timezone)}</p></div><button type="button" onClick={()=>{if(lookupSource!=='mock'){setChoice(i)}else{setEditing({...editing,...match});setManual(true);setEntryMode('manual');setMatches([])}}}>{choice===i?'已選取':'選取此航班'}</button></div>)}
    {lookupSource==='aerodatabox'&&matches.length>0&&<AeroDataBoxAttribution/>}
    {lookupSource==='flightaware'&&matches.length>0&&<small>包含 AeroAPI 資料，版權所有 © FlightAware LLC {new Date().getUTCFullYear()}。</small>}
    {choice!==null&&lookupSource!=='mock'&&<button type="button" className="primary" onClick={async()=>{try{await api('/flights/provider-confirm',{method:'POST',body:JSON.stringify({number:editing.number,date:editing.date,index:choice,flight_id:attachId,source:lookupSource})});setEditing(null);setChoice(null);refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}}>確認並儲存航班</button>}
    {manual&&<>
     <div className="fields">
      <label>航空公司<input value={editing.airline} onChange={e=>setEditing({...editing,airline:e.target.value})}/></label>
      <datalist id="airport-list">{Object.values(airports).map(a=><option key={a.code} value={a.code}>{a.city} · {a.name}</option>)}</datalist>
      <label>出發機場<input list="airport-list" maxLength={4} value={editing.origin} onChange={e=>setEditing({...editing,origin:e.target.value.toUpperCase()})}/></label>
      <label>抵達機場<input list="airport-list" maxLength={4} value={editing.destination} onChange={e=>setEditing({...editing,destination:e.target.value.toUpperCase()})}/></label>
      <label>航班狀態<select value={editing.operational} onChange={e=>setEditing({...editing,operational:e.target.value})}>{[['unknown','待確認'],['scheduled','待出發'],['departed','已起飛'],['in_flight','飛行中'],['landed','已抵達'],['cancelled','取消'],['diverted','轉降']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label>出發延誤（分鐘）<input type="number" min="0" value={editing.departure_delay??''} onChange={e=>setEditing({...editing,departure_delay:e.target.value===''?null:Number(e.target.value)})}/></label>
      <label>抵達延誤（分鐘）<input type="number" min="0" value={editing.arrival_delay??''} onChange={e=>setEditing({...editing,arrival_delay:e.target.value===''?null:Number(e.target.value)})}/></label>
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
