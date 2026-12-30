import {auditText,displayCity,displayCountry,uiLocale,countLabel} from './ui-text';
import {displayAirlineIdentity as airlineIdentity} from './ui-text';
import {displayServiceMessage as localizeServiceMessage} from './ui-text';
import {uiText} from './ui-text';
import {useTranslation} from 'react-i18next';
import {refreshSuccess,refreshFailure} from './refresh-feedback';
import {airlineSearchText} from './airlines';
import React,{Suspense,lazy,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Plane,BarChart3,House,Map as MapIcon,Award,Plus,X,Percent,PlaneTakeoff,PlaneLanding,Clock3,ChartNoAxesCombined,Timer,RotateCcw} from 'lucide-react';
import {Flight,punctuality,withLiveSnapshot,independentFlight,exportableFlights} from './model';
import {approvedAnalyticsFlights,privateAnalytics,reusableExportAnalytics,validAnalytics,type AnalyticsSnapshot} from './flightAnalytics';
import './style.css';
import {latestAvailableRecapYear} from './recap/recapSeason';
import {AviationLoading} from './AviationLoading';
import i18n from './i18n';
import {ProviderQuotaBanner,type ProviderWarnings} from './ProviderQuotaBanner';
import {searchProvider} from './provider-routing';
import {AeroDataBoxAttribution,FlightCard} from './FlightCard';
import {FlightTimes,displayTime,operationalStatus,timeDifference} from './FlightTimes';
import {calculateFlightTimes,completionHint,diaryDeparture} from './smart-flight';
import {departureTone} from './punctuality';
import {flightStatus,isPastUnconfirmed,formatMonth,localizeCity as localizeAirportCity,localizeCountry as localizeAirportCountry,localizeTrackingState,matchesHistoryFilter,shiftMonth,type HistoryFilter} from './localization';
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
class ApiError extends Error { constructor(message:string,readonly raw:string,readonly status:number){super(message)} }
async function api(path:string,options:RequestInit={}){const r=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});const d=await r.json().catch(()=>null);if(!r.ok){const retry=Number(r.headers.get('Retry-After'));throw new ApiError(localizeServiceMessage(d?.error||auditText("發生錯誤，請稍後再試。","Something went wrong. Try again later."))+(r.status===429&&Number.isFinite(retry)&&retry>0?auditText(` 請於 ${Math.ceil(retry)} 秒後再試。`,` Retry in ${Math.ceil(retry)} seconds.`):''),String(d?.error||''),r.status)}return d}
function Mascot(){return <div className="mascot"><span>{i18n.t("shell.s28")}</span><svg viewBox="0 0 200 150" role="img" aria-label={i18n.t("shell.s29")}><g stroke="#47334f" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M59 120 Q38 105 42 76 Q42 38 73 25 Q95 12 122 24 Q151 36 158 69 Q167 103 144 122 Q103 143 59 120Z" fill="#fff8ec"/><path d="M82 25 96 10 105 23 123 11 130 30" fill="#f7cc60"/><path d="M67 66 Q76 53 86 66 M113 66 Q123 53 133 66" fill="none"/><path d="M72 74 Q71 90 62 101 Q80 108 83 84 M125 74 Q126 90 135 101 Q117 108 115 84" fill="#9bd4f1" stroke="#6ba6d3"/><ellipse cx="65" cy="84" rx="11" ry="5" fill="#f5b5ce" stroke="none"/><ellipse cx="136" cy="84" rx="11" ry="5" fill="#f5b5ce" stroke="none"/><path d="M90 87 Q100 78 110 87 Q107 108 100 109 Q92 107 90 87" fill="#e7a1be"/><path d="M44 94 Q24 74 15 86 Q14 98 44 112 M157 95 Q178 74 186 87 Q187 98 157 112" fill="#fff8ec"/></g></svg></div>}
if('serviceWorker' in navigator)window.addEventListener('load',()=>{navigator.serviceWorker.register('/sw.js').catch(()=>{})});
const tabs=[['Flights',Plane],['Statistics',BarChart3],['Home',House],['Map',MapIcon],['Achievements',Award]] as const;
const pageRoutes:Record<string,string>={Home:'#/home',Flights:'#/flights',Statistics:'#/statistics',Map:'#/map',Achievements:'#/achievements',Profile:'#/profile',Admin:'#/admin'};
function pageFromHash(hash:string){const slug=hash.replace(/^#\/?/,'').toLowerCase();return Object.entries(pageRoutes).find(([,route])=>route.slice(2)===slug)?.[0]??null}
function App(){
 useTranslation();
 const [privacyReview,setPrivacyReview]=useState(false);
 const [searching,setSearching]=useState(false);const searchLock=useRef(false);
 const privacyFetchVersion=useRef(0);
 const [saving,setSaving]=useState(false),saveLock=useRef(false),searchVersion=useRef(0);
 const invalidateSearch=()=>{searchVersion.current++};
 const [authError,setAuthError]=useState(false),[authAttempt,setAuthAttempt]=useState(0);
 const [airportError,setAirportError]=useState(false),[airportAttempt,setAirportAttempt]=useState(0);
 const [achievementRevision,setAchievementRevision]=useState(0);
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
 const [savedAnalytics,setSavedAnalytics]=useState<AnalyticsSnapshot|null>(null);
 const [flightsReady,setFlightsReady]=useState(false),[airportsReady,setAirportsReady]=useState(false);
 const [statisticsDrilldown,setStatisticsDrilldown]=useState<StatisticsDrilldownSelection|null>(null);
 const statisticsReturnScroll=useRef<number|null>(null);
 const pageRef=useRef(page);
 const navigate=(requested:string,restoring=false)=>{const next=requested==='Admin'&&user?.role!=='admin'?'Home':requested,route=pageRoutes[next];if(!route)return;if(next!==pageRef.current){noticeVersion.current++;setNotice('')}pageRef.current=next;if(next!=='Statistics'){setStatisticsDrilldown(null);statisticsReturnScroll.current=null}else if(page===next&&statisticsDrilldown)setStatisticsDrilldown(null);if(window.location.hash!==route){if(restoring)window.history.replaceState(null,'',route);else window.history.pushState(null,'',route)}setPageState(next);if(page===next)window.scrollTo(0,0)};
 const setPage=(requested:string)=>navigate(requested);
 useEffect(()=>{const controller=new AbortController();setAirportError(false);setAirportsReady(false);fetch('/airports.json',{signal:controller.signal}).then(async r=>{if(!r.ok)throw Error('Airport dataset unavailable');const data=await r.json();if(!data||typeof data!=='object'||Array.isArray(data)||!Object.keys(data).length||!Object.values(data).every(a=>a&&typeof a==='object'&&'lat' in a&&'lon' in a&&Number.isFinite(a.lat)&&Number.isFinite(a.lon)))throw Error('Invalid airport dataset');if(!controller.signal.aborted){setAirports(data);setAirportsReady(true)}}).catch(()=>{if(!controller.signal.aborted)setAirportError(true)});return()=>controller.abort()},[airportAttempt]);
 const [initialFlightError,setInitialFlightError]=useState(false);
 const [introPhase,setIntroPhase]=useState<'loading'|'leaving'|'done'>('loading');
 const introStarted=useRef(performance.now());

 useEffect(()=>{
   if(auth!==true||!user?.role||
      !flightsReady||!airportsReady||
      introPhase!=='loading')return;

   const reduced=window.matchMedia(
     '(prefers-reduced-motion: reduce)'
   ).matches;

   if(reduced){
     setIntroPhase('done');
     return;
   }

   const elapsed=performance.now()-introStarted.current;
   const wait=Math.max(0,1650-elapsed);

   const timer=window.setTimeout(()=>{
     setIntroPhase('leaving');
   },wait);

   return ()=>window.clearTimeout(timer);
 },[auth,user?.role,flightsReady,airportsReady,introPhase]);

 useEffect(()=>{
   if(introPhase!=='leaving')return;
   const timer=window.setTimeout(()=>{
     setIntroPhase('done');
   },350);
   return ()=>window.clearTimeout(timer);
 },[introPhase]);
 const refreshVersion=useRef(0);
 const refreshBusy=useRef(false);
 const refresh=async(silent=false,signal?:AbortSignal)=>{
   const version=++refreshVersion.current;
   refreshBusy.current=true;
   try{
     const response=await api('/flights?analytics=1',{signal,cache:'no-store'});
     const data=Array.isArray(response)?response:response?.flights;
     if(signal?.aborted||version!==refreshVersion.current)return;
     if(!Array.isArray(data))throw new Error('Invalid flight data');
     setFlights(data);
     setSavedAnalytics(!Array.isArray(response)&&validAnalytics(response?.analytics,'export')?response.analytics:null);
     setInitialFlightError(false);
     setFlightsReady(true);
   }catch(e){
     if(!signal?.aborted&&version===refreshVersion.current){
       setInitialFlightError(true);
       if(!silent)setError((e as Error).message);
     }
   }finally{
     if(version===refreshVersion.current)refreshBusy.current=false;
   }
 };useEffect(()=>{const controller=new AbortController();setAuthError(false);setAuth(null);api('/auth/me',{signal:controller.signal,cache:'no-store'}).then(u=>{if(controller.signal.aborted)return;if(!u||typeof u.id!=='string')throw Error('Invalid session response');setUser(u);setAuth(true);if(u.role)void refresh()}).catch(e=>{if(controller.signal.aborted)return;if(e instanceof ApiError&&e.status===401){setUser(null);setAuth(false)}else setAuthError(true)});return()=>controller.abort()},[authAttempt]);useEffect(()=>{let active=true;const version=++privacyFetchVersion.current;if(user?.role)api('/profile').then(p=>{if(active&&version===privacyFetchVersion.current)setPrivacyReview(!!p.requires_confirmation)}).catch(()=>{});else setPrivacyReview(false);return()=>{active=false}},[user?.id,user?.role]);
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
 async function save(e:React.FormEvent){e.preventDefault();if(!editing||saveLock.current||searchLock.current)return;saveLock.current=true;setSaving(true);try{await api('/flights'+(editing.id?'/'+editing.id:''),{method:editing.id?'PATCH':'POST',body:JSON.stringify(editing)});invalidateSearch();setEditing(null);setMessage(auditText("又多了一筆罪證。航班已儲存。","Flight saved successfully."));setAchievementRevision(n=>n+1);void refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}finally{saveLock.current=false;setSaving(false)}}
 async function check(id:string){if(checkLock.current.has(id))return;const version=++noticeVersion.current;checkLock.current.add(id);setChecking(current=>[...current,id]);setNotice('');try{const r=await api('/flights/'+id+'/refresh',{method:'POST'});const text=refreshSuccess(r,flights.some(f=>f.id===id&&(f.departure_delay!==null||f.arrival_delay!==null)));if(version===noticeVersion.current)setNotice(text);refresh()}catch(e){const raw=e instanceof ApiError?e.raw:(e as Error).message;if(version===noticeVersion.current)setNotice(refreshFailure(raw,(e as Error).message))}finally{checkLock.current.delete(id);setChecking(current=>current.filter(value=>value!==id))}}
 async function remove(id:string){if(!confirm(auditText("確定要從航班日記中刪除此筆紀錄嗎？","Delete this flight from your diary?")))return;try{await api('/flights/'+id,{method:'DELETE'});setAchievementRevision(n=>n+1);refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}
 const [recapBannerNow,setRecapBannerNow]=useState(()=>Date.now());
 const [recapTarget,setRecapTarget]=useState<{year:string}|null>(null);
 useEffect(()=>{const update=()=>setRecapBannerNow(Date.now());const timer=window.setInterval(update,60000);window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update)}},[]);
 const currentFlights=sample??flights;
 const visibleFlights=useMemo(()=>{const now=Date.now();return currentFlights.map(f=>withLiveSnapshot(f,now))},[currentFlights,recapBannerNow]),independentFlights=useMemo(()=>currentFlights.map(independentFlight),[currentFlights]);
 const exportAnalytics=useMemo(()=>sample?null:reusableExportAnalytics(savedAnalytics,currentFlights,airports),[sample,savedAnalytics,currentFlights,airports]);
 const analytics=useMemo(()=>privateAnalytics(visibleFlights,approvedAnalyticsFlights(currentFlights),airports,exportAnalytics),[visibleFlights,currentFlights,airports,exportAnalytics]);
 const recapBannerYear=latestAvailableRecapYear(visibleFlights,recapBannerNow);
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
   revision:achievementRevision,
   userId:achievementUserId,
   demo:achievementDemo,
   enabled:auth===true&&!!user?.id&&!!user?.role&&flightsReady&&airportsReady&&online,
 });
 const pendingFlights=visibleFlights.filter(f=>f.tracking?.state==='needs_confirmation');
 useEffect(()=>{if(flightsReady&&pendingFlights.length&&!pendingShown.current&&user?.role!=='viewer'){pendingShown.current=true;setPendingModal(true)}},[flightsReady,pendingFlights.length,user?.role]);
 async function reviewPending(f:Flight){if(searchLock.current||saveLock.current)return;searchLock.current=true;setSearching(true);setPendingModal(false);invalidateSearch();setEditing(flights.find(saved=>saved.id===f.id)||f);setAttachId(f.id);setManual(false);setEntryMode('upcoming');setMatches([]);setChoice(null);setLookupSource('flightaware');setMessage(auditText("正在載入已查詢的航班資料…","Loading previously retrieved flight data…"));const version=searchVersion.current;try{const r=await api('/flights/'+f.id+'/pending-cache');if(version!==searchVersion.current)return;setMatches(r.matches);setMessage(r.expired?auditText("先前的查詢結果已過期。請按搜尋航班，再選擇正確的航班。","Previous results expired. Search again and select the correct flight."):auditText("請選擇正確的航班。","Select the correct flight."))}catch(e){if(version===searchVersion.current)setMessage(localizeServiceMessage((e as Error).message))}finally{searchLock.current=false;setSearching(false)}}
 const s=analytics.all.stats;
 const monthFlights=visibleFlights.filter(f=>f.date.slice(0,7)===month);
 const years=[...new Set(visibleFlights.map(f=>f.date.slice(0,4)))].sort((a,b)=>b.localeCompare(a));
 const terms=search.trim().toLocaleLowerCase('zh-TW').split(/\s+/).filter(Boolean);
 const rows=visibleFlights.filter(f=>{if(historyMode==='month'&&f.date.slice(0,7)!==month)return false;if(historyMode==='all'&&historyYear!=='all'&&f.date.slice(0,4)!==historyYear)return false;if(!matchesHistoryFilter(f,filter))return false;const from=airports[f.origin],to=airports[f.destination],haystack=[f.number,f.number.match(/^[A-Z]+/)?.[0],f.airline,airlineSearchText(f.airline,f.date),f.origin,f.destination,from?.name,to?.name,from?.city,to?.city,localizeAirportCity(from?.city),localizeAirportCity(to?.city)].filter(Boolean).join(' ').toLocaleLowerCase('zh-TW');return terms.every(t=>haystack.includes(t))}).sort((a,b)=>sort==='oldest'?a.date.localeCompare(b.date):sort==='delay'?(b.departure_delay??-1)-(a.departure_delay??-1)||b.date.localeCompare(a.date):b.date.localeCompare(a.date));
 useEffect(()=>setHistoryPage(page=>Math.min(page,Math.max(1,Math.ceil(rows.length/FLIGHTS_PER_PAGE)))),[rows.length]);
 useEffect(()=>setRecentPage(page=>Math.min(page,Math.max(1,Math.ceil(visibleFlights.length/FLIGHTS_PER_PAGE)))),[visibleFlights.length]);
 const renderFlight=(f:Flight)=><FlightCard key={f.id} flight={f} airports={airports}><details><summary>{uiText("航班詳細資訊")}</summary>{f.completion_estimated&&<p>{uiText("航班狀態依歷史時間推定。")}</p>}{f.notes&&<p>{auditText("私人備註：","Private note: ")}{f.notes}</p>}{(f.manual_actual_departure||f.manual_actual_arrival)&&<p>{auditText("自行輸入的實際時間：出發 ","Manually entered actual times: Departure ")}{displayTime(f.manual_actual_departure)} {auditText("· 抵達 "," · Arrival ")}{displayTime(f.manual_actual_arrival)}</p>}{f.tracking&&<>{f.tracking.source!=='aerodatabox'&&<p>{auditText("監控狀態：","Monitoring status: ")}{localizeTrackingState(f.tracking.state)}</p>}<p>{auditText("最後檢查：","Last check: ")}{f.tracking.last_checked_at?new Date(f.tracking.last_checked_at).toLocaleString(uiLocale()):auditText("尚未檢查","Not checked yet")}</p>{f.tracking.source!=='aerodatabox'&&
       f.tracking.next_check_at!=null&&
       !['landed','cancelled','diverted'].includes(f.operational)&&
       ['active','awaiting','unavailable'].includes(f.tracking.state)&&
       <p>{auditText("下次自動檢查：","Next automatic check: ")}{new Date(f.tracking.next_check_at).toLocaleString(uiLocale())}{auditText("（預定）"," (scheduled)")}</p>}
       {f.tracking.snapshot&&<FlightTimes snapshot={f.tracking.snapshot} recordedDepartureDelay={f.departure_delay} recordedArrivalDelay={f.arrival_delay} recordedDepartureSource={f.departure_source} departureCleared={f.field_overrides?.departure_delay?.kind==='cleared'}/>}</>}{(f.provenance==='flightaware'||f.tracking?.source==='flightaware')&&<small>{auditText("包含 AeroAPI 資料，版權所有 © FlightAware LLC ","Contains AeroAPI data, copyright © FlightAware LLC ")}{new Date().getUTCFullYear()}。</small>}</details>{user?.role!=='viewer'&&!sample&&<div className="actions">{f.tracking&&f.tracking.source!=='aerodatabox'&&!['cancelled','diverted'].includes(f.operational)&&!(f.tracking.state==='complete'&&f.departure_delay!==null&&f.arrival_delay!==null)&&<button disabled={checking.includes(f.id)} onClick={()=>check(f.id)}>{checking.includes(f.id)?<><span className="refresh-spinner" aria-hidden="true"/> {uiText("更新中…")}</>:auditText("更新航班狀態","Refresh flight status")}</button>}{f.tracking?.state==='needs_confirmation'&&<button onClick={()=>{void reviewPending(f)}}>{uiText("尋找航班")}</button>}<button onClick={()=>{invalidateSearch();setEditing(flights.find(saved=>saved.id===f.id)||f);setManual(true);setEntryMode('manual');setMessage('')}}>{uiText("編輯")}</button><button onClick={()=>remove(f.id)}>{uiText("刪除")}</button></div>}</FlightCard>;
 const history=(items:Flight[],list:'monthly'|'recent'=page==='Home'?'recent':'monthly')=>{
  const allItems=list==='recent'?[...visibleFlights].sort((a,b)=>b.date.localeCompare(a.date)):items;
  const slice=paginateItems(allItems,list==='recent'?recentPage:historyPage);
  return <>{slice.items.length?slice.items.map(renderFlight):<p className="empty">{list==='recent'?i18n.t("shell.s40"):i18n.t("shell.s41")}</p>}<PaginationControls slice={slice} onPageChange={list==='recent'?setRecentPage:setHistoryPage}/></>;
 };
 const openStatisticsDrilldown=(selection:StatisticsDrilldownSelection)=>{statisticsReturnScroll.current=window.scrollY;setStatisticsDrilldown(selection)};
 if(authError)return <main><p role="alert">{auditText("暫時無法確認登入狀態，請重試。","Unable to verify your session. Please retry.")}</p><button onClick={()=>setAuthAttempt(n=>n+1)}>{auditText("重試","Retry")}</button></main>;
 if(auth===null)return <AviationLoading ready={false}/>;
 if(!auth)return <div className="login"><div className="card"><img className="login-logo" src="/branding/logo-detailed.png" alt={i18n.t("shell.s3")}/><div className="kicker">{i18n.t("shell.s1")}</div><h1>{i18n.t("shell.s0")}</h1><p>{i18n.t("shell.s17")}</p><a className="google-button" href="/api/auth/google">{i18n.t("shell.s18")}</a>{error&&<p role="alert">{error}</p>}</div></div>;
 if(user?.role&&introPhase==='loading')
   return <AviationLoading ready={false}
     failed={(!flightsReady&&initialFlightError)||(!airportsReady&&airportError)}
     onRetry={()=>{
       setInitialFlightError(false);
       if(!flightsReady)void refresh();
       if(airportError)setAirportAttempt(n=>n+1);
     }}/>;
 if(!user?.role)return <div className="login"><div className="card"><img className="login-logo" src="/branding/logo-detailed.png" alt={i18n.t("shell.s3")}/><h1>{i18n.t("shell.s19")}</h1><p>{i18n.t("shell.s20")}</p><form onSubmit={redeem}><label>{i18n.t("shell.s21")}<input value={code} onChange={e=>setCode(e.target.value)} required autoComplete="off"/></label><button className="primary">{i18n.t("shell.s22")}</button></form>{error&&<p role="alert">{error}</p>}<button onClick={async()=>{await api('/auth/logout',{method:'POST'});setAuth(false)}}>{i18n.t("shell.s14")}</button></div></div>;

 return <>
  {introPhase==='leaving'&&<AviationLoading ready={true}/>}
  {!online&&<div className="offline-banner" role="status">{i18n.t("shell.s46")}<button onClick={()=>location.reload()}>{i18n.t("shell.s23")}</button></div>}
  <header className="site-header">
   <div className="header-inner">
    <button type="button" className="brand" aria-label={i18n.t("shell.s2")} onClick={()=>setPage('Home')}>
     <img src="/branding/logo-mark.png" alt=""/>
     <div><b>{i18n.t("shell.s0")}</b><small>{i18n.t("shell.s1")}</small></div>
    </button>
    <div className="header-actions">
     {import.meta.env.DEV&&<button className="dev-sample-toggle" onClick={async()=>{if(sample)setSample(null);else setSample((await import('./sampleFlights')).sampleFlights)}}>{sample?i18n.t("shell.s43"):i18n.t("shell.s44")}</button>}
     <AccountMenu name={user.name} isAdmin={user.role==='admin'} onNavigate={setPage} onLogout={async()=>{await api('/auth/logout',{method:'POST'});setAuth(false)}}/>
    </div>
   </div>
  </header>
  {achievementState.notification}
  {airportError&&<div className="offline-banner" role="alert">{auditText("機場資料載入失敗，地圖及部分成就暫時無法使用。","Airport data unavailable. Maps and some achievements may be incomplete.")}<button onClick={()=>setAirportAttempt(n=>n+1)}>{auditText("重試","Retry")}</button></div>}
  <nav aria-label={i18n.t("shell.s4")}>{tabs.map(([name,Icon])=><button key={name} className={`${page===name?'active ':''}${name==='Home'?'home':''}`} onClick={()=>setPage(name)} aria-current={page===name?'page':undefined}><Icon size={19}/><span>{{Flights:i18n.t("shell.s5"),Statistics:i18n.t("shell.s6"),Home:i18n.t("shell.s7"),Map:i18n.t("shell.s8"),Achievements:i18n.t("shell.s9")}[name]}</span></button>)}</nav>
  <main>
 {privacyReview&&page!=='Profile'&&<div className="privacy-review-notice" role="status"><span>{i18n.t("shell.s24")}</span><button onClick={()=>setPage('Profile')}>{i18n.t("shell.s25")}</button></div>}
 {page==='Admin'&&user.role==='admin'&&<Admin airports={airports}/>}{page==='Profile'&&<ProfileSettings onSaved={()=>{privacyFetchVersion.current++;setPrivacyReview(false)}}/>}
 {sample&&<p role="status" className="notice">{i18n.t("shell.s45")}</p>}
 {page==='Home'&&<>
  <section className="hero"><div><div className="kicker">{i18n.t("shell.s1")}</div><h1>{i18n.t("shell.s26")}</h1><p>{i18n.t("shell.s27")}</p></div><Mascot/></section>
  {recapBannerYear&&<button type="button" className="home-recap-banner" onClick={()=>{setRecapTarget({year:recapBannerYear});setPage('Statistics')}}><span className="home-recap-mark" aria-hidden="true">✦</span><span className="home-recap-copy"><small>DELAY WRAPPED · {recapBannerYear}</small><strong>{auditText(`${recapBannerYear} 年度飛行回顧已解鎖！`,`${recapBannerYear} recap is ready!`)}</strong><span>{auditText('查看你的年度飛行故事','Explore your year in flight')}</span></span><span className="home-recap-arrow" aria-hidden="true">→</span></button>}
  {pendingFlights.length>0&&user.role!=='viewer'&&<section className="pending-reminder" role="status"><strong>{auditText("有 ","You have ")}{pendingFlights.length} {auditText("班航班等你確認"," flights to confirm")}</strong><button onClick={()=>setPendingModal(true)}>{i18n.t("shell.s42")}</button></section>}
  <DashboardModules modules={[
   {id:'metrics',title:'航班統計',content:<div className="metrics">{[['✈','已完成',s.done],['☁','延誤',s.delayed],['◷','累積浪費生命',visibleFlights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?s.total:'—'],['✧','準時',s.onTime]].map(([icon,label,n])=><div className="metric card" key={uiText(label)}><span>{icon}</span><strong>{typeof n==='number'?n.toLocaleString():n}</strong><small>{uiText(label)}</small></div>)}</div>},
   {id:'recent',title:'最近航班',content:<section className="card"><div className="kicker">{uiText("飛行紀錄 · 黑歷史")}</div><h2>{uiText("最近的航班紀錄")}</h2>{history(visibleFlights,'recent')}<button onClick={()=>setPage('Flights')}>{uiText("查看全部航班 →")}</button></section>},
   {id:'friends',title:'好友排行榜',content:<Friends airports={airports} revision={flights}/>},
   {id:'summary',title:'旅程摘要',content:<section className="card"><div className="kicker">{uiText("我的航班統計")}</div><h2>{uiText("看看你到底有多倒楣")}</h2><div className="summary-grid">{[['☁','被雷機率',s.rate,'%'],['◷','平均浪費生命',s.average,'分鐘'],['⌛','最慘的一次',s.longest,'分鐘'],['✕','白跑一趟',s.cancelled,'班']].map(([icon,label,value,unit])=><div key={uiText(label)}><span>{icon} {uiText(label)}</span><strong>{value===null?'—':value} <small>{unit==='分鐘'?auditText("分鐘","min"):unit==='班'?auditText("班","flights"):unit}</small></strong></div>)}</div><p>{i18n.t("shell.s27")}</p><button onClick={()=>setPage('Achievements')}>{uiText("查看成就 →")}</button></section>},
  ]}/>
 </>}
 {page==='Flights'&&<><div className="kicker">{i18n.t("shell.s32")}</div><h1>{i18n.t("shell.s33")}</h1><p>{i18n.t("shell.s34")}</p><section className="card"><div className="history-mode" role="group" aria-label={i18n.t("shell.s35")}><button className={historyMode==='month'?'chosen':''} aria-pressed={historyMode==='month'} onClick={()=>setHistoryMode('month')}>{i18n.t("shell.s36")}</button><button className={historyMode==='all'?'chosen':''} aria-pressed={historyMode==='all'} onClick={()=>setHistoryMode('all')}>{i18n.t("shell.s37")}</button></div><p>{historyMode==='month'?i18n.t("shell.s38"):auditText("搜尋所有年份的個人航班","Search personal flights across all years")}</p><div className="controls history-search"><input aria-label={auditText("搜尋航班","Search flights")} placeholder={auditText("搜尋航班、航空公司、城市或機場","Search flight, airline, city or airport")} value={search} onChange={e=>setSearch(e.target.value)}/>{historyMode==='all'&&<select aria-label={auditText("航班年度","Flight year")} value={historyYear} onChange={e=>setHistoryYear(e.target.value)}><option value="all">{uiText("歷年")}</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select>}<select aria-label={auditText("航班排序","Flight sort")} value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">{uiText("日期：由新到舊")}</option><option value="oldest">{uiText("日期：由舊到新")}</option><option value="delay">{uiText("延誤時間：由長到短")}</option></select></div>{historyMode==='month'&&<div className="month-nav"><button aria-label={auditText("上個月","Previous month")} onClick={()=>setMonth(shiftMonth(month,-1))}>‹</button><h2>{formatMonth(month,uiLocale())}<small> · {monthFlights.length} {auditText("班航班"," flights")}</small></h2><button aria-label={auditText("下個月","Next month")} onClick={()=>setMonth(shiftMonth(month,1))}>›</button></div>}<div className="history-filter-area"><div className="chips history-filters">{[['All','全部'],['Delayed','延誤'],['On time','準時'],['Cancelled','取消'],['scheduled','待出發'],['Unknown','待確認']].map(([value,label])=><button className={filter===value?'chosen':''} key={value} onClick={()=>setFilter(value as HistoryFilter)}>{uiText(label)}</button>)}</div><div className="history-count-row"><p>{auditText("符合條件：","Matches: ")}{rows.length} {auditText("班航班"," flights")}</p><button className="history-reset" onClick={()=>{setSearch('');setFilter('All');setSort('newest');setHistoryYear('all')}}><RotateCcw size={15} aria-hidden="true"/>{uiText("清除篩選")}</button></div></div>{history(rows)}</section>{!sample&&<DataTools canEdit={user.role!=='viewer'} onImported={()=>{setAchievementRevision(n=>n+1);return refresh()}}/>}</>}
 {page==='Statistics'&&<>
  <div className="kicker">{uiText("數據不會說謊")}</div><h1>{uiText("航班數據分析")}</h1><p>{uiText("僅依據你的個人航班資料統計。")}</p>
  {statisticsDrilldown ? (
   <StatisticsDrilldown selection={statisticsDrilldown} flights={visibleFlights} airports={airports} renderFlight={renderFlight} onBack={()=>setStatisticsDrilldown(null)}/>
  ) : (
   <div className="statistics-layout">
    <div className="statistics-row statistics-row-two">
     <section className="card statistics-module statistics-outcome">
      <h2>{uiText("航班結果")}</h2><p title={auditText("已完成且出發延誤未滿 15 分鐘的航班比例","Share of completed flights with departure delay under 15 minutes")}>{uiText("人品爆發率：")}{" "}<strong>{s.rate===null?'—':`${Math.round(100*s.onTime/(s.onTime+s.delayed))}%`}</strong></p>
      <Suspense fallback={<p>{uiText("正在載入圖表…")}</p>}><OutcomeChart data={[{name:'Delayed',value:s.majorDelayed},{name:'Minor delay',value:s.minorDelayed},{name:'On time',value:s.onTime},{name:'Cancelled',value:s.cancelled},{name:'Unknown',value:s.done-s.delayed-s.onTime}]}/></Suspense>
     </section>
     <section className="card statistics-module statistics-data">
      <h2>{uiText("航班數據")}</h2>
      <div className="statistics-number-grid">
       {[
        {label:'被雷機率',description:auditText("已完成且出發資訊完整的航班中，延誤達 15 分鐘的比例","Share of completed flights with known departure data delayed at least 15 minutes"),value:s.rate,unit:'%',icon:Percent},
        {label:'累積浪費生命',description:auditText("已完成航班的實際及預估出發延誤總分鐘數","Total actual and estimated departure delay minutes for completed flights"),value:visibleFlights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?s.total:null,unit:'分鐘',icon:PlaneTakeoff},
        {label:'累積抵達延誤',value:visibleFlights.some(f=>f.operational==='landed'&&f.arrival_delay!==null)?s.arrival:null,unit:'分鐘',icon:PlaneLanding},
        {label:'平均浪費生命',description:auditText("已完成且出發資訊完整的航班平均出發延誤，包含零分鐘","Average departure delay for completed flights with known departure data, including zero minutes"),value:s.average,unit:'分鐘',icon:Clock3},
        {label:'出發延誤中位數',value:s.median,unit:'分鐘',icon:ChartNoAxesCombined},
        {label:'最慘的一次',description:auditText("最長單次出發延誤，可能包含歷史估算","Longest single departure delay, which may include historical estimates"),value:s.longest,unit:'分鐘',icon:Timer},
       ].map(({label,description,value,unit,icon:Icon})=><div key={uiText(label)}><span className="statistics-metric-label" title={description} aria-label={description?`${uiText(label)}：${description}`:label}><Icon size={16} aria-hidden="true"/>{uiText(label)}</span><strong>{value===null?'—':value.toLocaleString()}<small>{unit==='分鐘'?auditText("分鐘","min"):unit==='班'?auditText("班","flights"):unit}</small></strong></div>)}
      </div>
      <small>{auditText("統計包含已完成航班的出發延誤；歷史航班時間可能包含估算值。被雷機率以延誤達 15 分鐘計算。","Statistics include departure delays for completed flights. Historical times may include estimates. Delay rate counts delays of at least 15 minutes.")}</small>
     </section>
    </div>
    <div className="statistics-row statistics-row-two">
     <Suspense fallback={<p className="statistics-full-width">{uiText("正在載入統計資料…")}</p>}>
      <StatisticsDetails analytics={analytics.all} part="footprint" flights={visibleFlights} airports={airports} onSelect={openStatisticsDrilldown}/>
     </Suspense>
    </div>
    <div className="statistics-row statistics-row-two">
     <Rankings analytics={analytics.all} flights={visibleFlights} airports={airports} onSelect={openStatisticsDrilldown}/>
    </div>
    <Suspense fallback={<p className="statistics-full-width">{uiText("正在載入統計資料…")}</p>}>
     <StatisticsDetails analytics={analytics.all} part="period" flights={visibleFlights} airports={airports} onSelect={openStatisticsDrilldown}/>
    </Suspense>
    <div className="statistics-full-width statistics-friends"><Friends airports={airports} revision={flights}/></div>
    <Suspense fallback={<p className="statistics-full-width">{uiText("正在載入年度報告…")}</p>}>
     <div className="statistics-full-width statistics-wrapped"><Wrapped analytics={analytics} exportAnalytics={exportAnalytics} recapTarget={recapTarget} onRecapTargetHandled={()=>setRecapTarget(null)} flights={visibleFlights} recapFlights={currentFlights} airports={airports} unlocks={!achievementDemo&&achievementState.stored.userId===achievementUserId?(achievementState.stored.unlocks??null):null}/></div>
    </Suspense>
   </div>
  )}
 </>}
 {page==='Map'&&<><div className="kicker">{uiText("到處抵累的證據")}</div><h1>{uiText("我的旅行地圖")}</h1><p>{uiText("每條航線，都記錄著一段旅程。")}</p><section className="card"><Suspense fallback={<p>{uiText("正在載入地圖…")}</p>}><TravelMap flights={visibleFlights} airports={airports} focus={focus} flightsReady={!!sample||flightsReady} airportsReady={airportsReady}/></Suspense></section><section className="card"><h2>{uiText("護照印章")}</h2><div className="stamp-grid">{analytics.all.visits.map(visit=>{const code=visit.code,a=airports[code];return <button className="stamp" key={code} onClick={()=>setFocus({code})}><b>{code}</b><span>{displayCity(a.city,localizeAirportCity)}, {displayCountry(a.country,localizeAirportCountry)}</span><span>{countLabel(visit.count,"次造訪","visit")}</span><small>{auditText("首次 ","First: ")}{visit.first} {auditText("· 最近 "," · Latest: ")}{visit.last}</small></button>})}</div></section></>}
 {page==='Achievements'&&<><div className="kicker">{uiText("收藏旅程成就")}</div><h1>{uiText("把等待化為成就。")}</h1><p>{uiText("每一段等待，都留下了紀錄。")}</p><AchievementsBoard
      progress={achievementProgress}
      achievementState={achievementState}
      userId={achievementUserId}
      demo={achievementDemo}
    /></>}
 {message&&!editing&&<p role="status" className="notice">{message}</p>}</main>{notice&&<div className="refresh-toast" role="status">{notice}<button aria-label={i18n.t("shell.s31")} onClick={()=>{noticeVersion.current++;setNotice('')}}>×</button></div>}{user.role!=='viewer'&&!sample&&!editing&&page!=='Profile'&&page!=='Admin'&&<button className="fab" aria-label={i18n.t("shell.s30")} onClick={()=>{invalidateSearch();setEditing(blank());setManual(false);setEntryMode('upcoming');setMessage('');setMatches([]);setChoice(null);setAttachId(null);setExistingMatch(false);setLookupSource('mock')}}><Plus/> <span>{i18n.t("shell.s30")}</span></button>}<footer>{uiText("抵累Queen · 記錄每一段旅程與等待 ✧")}</footer>
 {pendingModal&&!editing&&<div className="overlay"><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="pending-title"><div className="dialog-head"><h2 id="pending-title">{uiText("欸！找到你的航班了！")}</h2><button aria-label={auditText("關閉","Close")} onClick={()=>setPendingModal(false)}><X/></button></div><p>{uiText("快來確認一下，才知道這次會不會又抵累。")}</p><div className="pending-list">{pendingFlights.map(f=><div key={f.id}><span><strong>{f.number}</strong> · {f.date}</span><button onClick={()=>void reviewPending(f)}>{uiText("確認航班並開始追蹤")}</button></div>)}</div><button onClick={()=>setPendingModal(false)}>{uiText("稍後再說")}</button></div></div>}
 {editing&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!saveLock.current){invalidateSearch();setEditing(null)}}}>
  <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="form-title">
   <div className="dialog-head"><h2 id="form-title">{editing.id?auditText("編輯航班","Edit flight"):auditText("新增航班","Add flight")}</h2><button onClick={()=>{if(!saveLock.current){invalidateSearch();setEditing(null)}}} aria-label={auditText("關閉","Close")}><X/></button></div>
   <p>{uiText("又買機票了？請先輸入航班編號與當地出發日期。")}</p>
   {(!editing.id||attachId)&&<div className="entry-modes" role="group" aria-label={auditText("新增航班方式","Add flight method")}>
    <button type="button" disabled={saving} aria-pressed={entryMode==='upcoming'} className={entryMode==='upcoming'?'chosen':''} onClick={()=>{invalidateSearch();setExistingMatch(false);setEntryMode('upcoming');setManual(false);setMatches([]);setChoice(null);setMessage('')}}>{uiText("即將出發")}</button>
    <button type="button" disabled={saving} aria-pressed={entryMode==='historical'} className={entryMode==='historical'?'chosen':''} onClick={()=>{invalidateSearch();setExistingMatch(false);setEntryMode('historical');setManual(false);setMatches([]);setChoice(null);setMessage('')}}>{uiText("歷史航班")}</button>
    <button type="button" disabled={saving} aria-pressed={entryMode==='manual'} className={entryMode==='manual'?'chosen':''} onClick={()=>{invalidateSearch();setExistingMatch(false);setEntryMode('manual');setManual(true);setMatches([]);setChoice(null);setMessage('')}}>{uiText("手動輸入")}</button>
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
   <p className="mode-hint">{entryMode==='upcoming'?auditText("FlightAware 即時與近期航班查詢。實際資料來源依日期及伺服器規則決定。","FlightAware live and recent flight lookup. Provider depends on date and server rules."):entryMode==='historical'?auditText("近期歷史航班可能由 FlightAware 查詢；較早的航班依涵蓋範圍使用 AeroDataBox。","Recent historical flights may use FlightAware; older flights use AeroDataBox where covered."):auditText("手動輸入不會發出航班資料 API 要求。","Manual entry does not make flight data API requests.")}</p>
   <form onSubmit={save}><fieldset disabled={saving} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <div className="fields">
     <label>{uiText("航班編號")}<input required value={editing.number} placeholder="BR52" onChange={e=>{invalidateSearch();setEditing({...editing,number:e.target.value.toUpperCase()});setExistingMatch(false);setMatches([]);setChoice(null)}}/></label>
     <label>{uiText("當地出發日期")}<input required type="date" value={editing.date} onChange={e=>{invalidateSearch();setEditing({...editing,date:e.target.value});setExistingMatch(false);setMatches([]);setChoice(null)}}/></label>
    </div>
    {!manual&&<div className="actions">
     <button type="button" className="primary" disabled={saving||searching||providerStopped||warningStatus!=='ready'||!providerWarnings.banners||!online} onClick={async()=>{if(saveLock.current||searchLock.current||providerStopped||warningStatus!=='ready'||!providerWarnings.banners||!online)return;searchLock.current=true;const version=++searchVersion.current;setSearching(true);try{const r=await api('/flights/search',{method:'POST',body:JSON.stringify({number:editing.number,date:editing.date,flight_id:attachId,search_anyway:existingMatch})});if(version!==searchVersion.current)return;setMessage(r.matches?.length?'':localizeServiceMessage(r.message));setMatches(r.matches);setExistingMatch(!!r.existing);setLookupSource(r.source||'mock');setChoice(null)}catch(e){if(version===searchVersion.current)setMessage(localizeServiceMessage((e as Error).message))}finally{searchLock.current=false;setSearching(false);void refreshProviderWarnings()}}}>{providerStopped?auditText("查詢服務暫停","Lookup service paused"):searching?auditText("搜尋中…","Searching…"):warningStatus==='loading'?auditText("確認查詢狀態中…","Checking lookup availability…"):warningStatus==='error'||!providerWarnings.banners?auditText("查詢狀態未確認","Lookup availability unverified"):entryMode==='historical'?auditText("搜尋歷史航班","Search historical flights"):auditText("搜尋航班","Search flights")}</button>
     {entryMode==='upcoming'&&!attachId&&<button type="submit" disabled={saving||searching} className="secondary-action">{saving?auditText("儲存中…","Saving…"):uiText("先儲存，稍後確認")}</button>}
    </div>}
    {!manual&&online&&warningStatus==='error'&&<button type="button" onClick={()=>void refreshProviderWarnings()}>{uiText("重新確認查詢狀態")}</button>}
    {searching&&<p role="status">{uiText("正在確認航空公司有沒有騙你⋯")}</p>}
    {!manual&&matches.map((match,i)=>{const calculated=calculateFlightTimes(match),hint=completionHint(match,match.operational);const tone=(hint||isPastUnconfirmed(match))?'unknown':match.operational==='cancelled'?'cancelled':match.operational==='diverted'?'diverted':match.operational==='landed'?(diaryDeparture(match.departure_delay,match).minutes===null?'landed':departureTone(diaryDeparture(match.departure_delay,match).minutes)):match.operational==='scheduled'&&!isPastUnconfirmed(match)?'upcoming':['departed','in_flight'].includes(match.operational)?'inflight':'unknown';const approximate=match.time_provenance==='approximate_historical';const difference=match.actual_departure?timeDifference(match.scheduled_departure,match.actual_departure):match.estimated_departure?`${approximate?auditText("約","About"):auditText("預估","Estimated")}${timeDifference(match.scheduled_departure,match.estimated_departure)}`:null;return <div className={`ticket provider-result flight-tone-${tone} ${choice===i?'provider-result-selected':''}`} key={i}><div><div className="kicker">{match.date} · {match.number}</div><p className="result-airline">{airlineIdentity(match.airline,match.date)||auditText("航空公司待確認","Airline unconfirmed")}</p><div className="route">{match.origin||'?'} <span aria-hidden="true">✈</span> {match.destination||'?'}</div><p>{localizeAirportCity(airports[match.origin]?.city)||auditText("城市待確認","City unconfirmed")} → {localizeAirportCity(airports[match.destination]?.city)||auditText("城市待確認","City unconfirmed")}</p><p>{auditText("預定出發：","Scheduled departure: ")}{displayTime(match.scheduled_departure,match.origin_timezone,match.departure_movement?.scheduled_local)}<br/>{auditText("預定抵達：","Scheduled arrival: ")}{displayTime(match.scheduled_arrival,match.destination_timezone,match.arrival_movement?.scheduled_local)}</p>{calculated.calculatedArrival&&<p>{auditText("推算抵達：","Calculated arrival: ")}{displayTime(calculated.calculatedArrival,match.destination_timezone)}</p>}{difference&&<p>{difference}</p>}</div><div className="result-selection"><span className={`badge operational-${hint||isPastUnconfirmed(match)?'unknown':match.operational||'unknown'}`}>{hint??operationalStatus(match.operational,match.actual_arrival,match.date)}</span><button type="button" aria-pressed={choice===i} onClick={()=>{if(lookupSource!=='mock'){setChoice(i)}else{setEditing({...editing,...match});setManual(true);setEntryMode('manual');setMatches([])}}}>{choice===i?auditText("已選取","Selected"):auditText("選取此航班","Select this flight")}</button></div></div>})}
    {lookupSource==='aerodatabox'&&matches.length>0&&<AeroDataBoxAttribution/>}
    {lookupSource==='flightaware'&&matches.length>0&&<small>{auditText("包含 AeroAPI 資料，版權所有 © FlightAware LLC ","Contains AeroAPI data, copyright © FlightAware LLC ")}{new Date().getUTCFullYear()}。</small>}
    {choice!==null&&lookupSource!=='mock'&&<div className="provider-confirm-actions"><button type="button" className="primary" disabled={saving||searching} onClick={async()=>{if(saveLock.current||searchLock.current)return;saveLock.current=true;setSaving(true);try{await api('/flights/provider-confirm',{method:'POST',body:JSON.stringify({number:editing.number,date:editing.date,index:choice,flight_id:attachId,source:lookupSource})});invalidateSearch();setEditing(null);setChoice(null);setAchievementRevision(n=>n+1);void refresh()}catch(e){setMessage(localizeServiceMessage((e as Error).message))}finally{saveLock.current=false;setSaving(false)}}}>{saving?auditText("儲存中…","Saving…"):uiText("確認並儲存航班")}</button></div>}
    {manual&&<>
     <div className="fields">
      <label>{uiText("航空公司")}<input value={editing.airline} onChange={e=>setEditing({...editing,airline:e.target.value})}/>{editing.airline&&airlineIdentity(editing.airline,editing.date)!==editing.airline.trim()&&<small>{auditText("顯示為 ","Displayed as ")}{airlineIdentity(editing.airline,editing.date)}</small>}</label>
      <datalist id="airport-list">{Object.values(airports).map(a=><option key={a.code} value={a.code}>{a.city} · {a.name}</option>)}</datalist>
      <label>{uiText("出發機場")}<input list="airport-list" maxLength={4} value={editing.origin} onChange={e=>setEditing({...editing,origin:e.target.value.toUpperCase()})}/></label>
      <label>{uiText("抵達機場")}<input list="airport-list" maxLength={4} value={editing.destination} onChange={e=>setEditing({...editing,destination:e.target.value.toUpperCase()})}/></label>
      <label>{uiText("航班狀態")}<select value={editing.operational} onChange={e=>setEditing({...editing,operational:e.target.value})}>{[['unknown','待確認'],['scheduled','待出發'],['departed','已起飛'],['in_flight','飛行中'],['landed','已抵達'],['cancelled','取消'],['diverted','轉降']].map(([value,label])=><option key={value} value={value}>{uiText(label)}</option>)}</select></label>
      <label>{uiText("出發延誤（分鐘）")}<input type="number" min="0" value={editing.departure_delay??''} onChange={e=>setEditing({...editing,departure_delay:e.target.value===''?null:Number(e.target.value)})}/></label>
      <label>{uiText("抵達延誤（分鐘）")}<input type="number" min="0" value={editing.arrival_delay??''} onChange={e=>setEditing({...editing,arrival_delay:e.target.value===''?null:Number(e.target.value)})}/></label>
      {editing.id&&<><div className="timestamp-field"><label>{uiText("自行輸入實際出發時間")}<input type="text" placeholder="2026-01-01T12:30+08:00" value={editing.manual_actual_departure??''} onChange={e=>setEditing({...editing,manual_actual_departure:e.target.value||null,clear_actual_departure:!e.target.value})}/></label><label className="timestamp-clear"><input type="checkbox" checked={editing.clear_actual_departure??editing.field_overrides?.actual_departure?.kind==='cleared'} disabled={editing.field_overrides?.actual_departure?.kind==='cleared'&&editing.clear_actual_departure!==false} onChange={e=>setEditing({...editing,clear_actual_departure:e.target.checked,...(e.target.checked?{manual_actual_departure:null}:{})})}/> {uiText("清除實際出發時間")}</label></div><div className="timestamp-field"><label>{uiText("自行輸入實際抵達時間")}<input type="text" placeholder="2026-01-01T16:30-05:00" value={editing.manual_actual_arrival??''} onChange={e=>setEditing({...editing,manual_actual_arrival:e.target.value||null,clear_actual_arrival:!e.target.value})}/></label><label className="timestamp-clear"><input type="checkbox" checked={editing.clear_actual_arrival??editing.field_overrides?.actual_arrival?.kind==='cleared'} disabled={editing.field_overrides?.actual_arrival?.kind==='cleared'&&editing.clear_actual_arrival!==false} onChange={e=>setEditing({...editing,clear_actual_arrival:e.target.checked,...(e.target.checked?{manual_actual_arrival:null}:{})})}/> {uiText("清除實際抵達時間")}</label></div><small className="wide">{auditText("請輸入含 UTC 時差的時間，例如 2026-01-01T12:30+08:00。這些時間由你自行提供。","Enter a time with UTC offset, for example 2026-01-01T12:30+08:00. These times are supplied by you.")}</small></>}
      {editing.id&&editing.field_overrides&&Object.keys(editing.field_overrides).length>0&&<div className="wide"><small>{uiText("手動修正／既有資料。先儲存其他編輯，再恢復使用航班服務資料。")}</small>{Object.entries(editing.field_overrides).filter(([field])=>['airline','origin','destination','operational','departure_delay','arrival_delay','actual_departure','actual_arrival'].includes(field)).map(([field])=><button key={field} type="button" disabled={(()=>{const saved=flights.find(f=>f.id===editing.id);return !saved||['number','date','airline','origin','destination','operational','departure_delay','arrival_delay','notes','manual_actual_departure','manual_actual_arrival','clear_actual_departure','clear_actual_arrival'].some(k=>saved[k as keyof Flight]!==editing[k as keyof Flight])})()} onClick={async()=>{try{await api('/flights/'+editing.id+'/overrides/'+field+'/reset',{method:'POST'});const all=await api('/flights') as Flight[];setFlights(all);setSavedAnalytics(null);setAchievementRevision(n=>n+1);setEditing(all.find(f=>f.id===editing.id)??null);setMessage(auditText("已恢復使用航班服務資料。","Flight provider data restored."))}catch(e){setMessage(localizeServiceMessage((e as Error).message))}}}>{{airline:'航空公司',origin:'出發機場',destination:'抵達機場',operational:'航班狀態',departure_delay:'出發延誤',arrival_delay:'抵達延誤',actual_departure:'實際出發時間',actual_arrival:'實際抵達時間'}[field]}{auditText("：恢復使用航班服務資料",": Restore flight provider data")}</button>)}</div>}
      <label className="wide">{uiText("私人備註")}<textarea value={editing.notes} onChange={e=>setEditing({...editing,notes:e.target.value})}/></label>
     </div>
     <button disabled={saving||searching} className="primary">{saving?auditText("儲存中…","Saving…"):uiText("儲存航班")}</button>
    </>}
    {message&&<p role="status">{message}</p>}
   </fieldset></form>
  </div>
 </div>}
 </>;
}

createRoot(document.getElementById('root')!).render(<App/>);
