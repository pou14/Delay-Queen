import {historyTableExists,historyWrite,readHistory} from './flightaware-history';
import {recapExportFields} from './recap-record';
import {savedAnalytics} from './analytics-cache';
import type {Flight} from '../src/model';
import {effectiveOverrideSql} from './field-overrides';
import {monitoringFlights,monitoringTimeline} from './monitoring-history';
import {bannerWarning} from './provider-warning';
import {syncAffectedAchievements} from './achievement-sync';
import {
  syncAchievementUnlocks,
  acknowledgeAchievementNotifications
} from './achievement-storage';
import type {AirportInfo} from '../src/model';
import {editableFields,overrideTableExists,readOverrides,readOwnerOverrides,effectiveFields,changeStatements,type EditableField} from './field-overrides';
/// <reference types="@cloudflare/workers-types" />
import {auth,currentUser,membership,json,type Env} from './auth';
import {lookup,usage,checkFlight,getJob,runScheduled,liveAllowed,nextCheck,monitoringStart,finalized,sharedAllowed,gateArrivalFollowup} from './tracking';
import {monitoringArrival} from '../src/smart-flight';
import {estimateTableExists,retainEstimate} from './retained-delay';
import {historicalUsage,historicalWindow,bootstrapHistorical} from './historical';
import {approveQuotaRevalidation,reconcileFlightAware,revalidateLatestQuotaObservation} from './reconcile';
import {isLocalDevelopmentRequest,social} from './social';
import {ManualRateLimitError} from './manual-rate';
const safeProviderErrors=new Set([
 'Live lookup is disabled or restricted to the authorized licensee.','FlightAware requests are disabled by the emergency switch.','A lookup for this flight is already in progress. Try again shortly.','FlightAware budget period or verified price is not configured. Manual entry is available.','FlightAware allowance or rate limit reached. Manual entry is available.','A check is in progress or the refresh cooldown has not elapsed.','Provider configuration changed.','Historical search requires membership.','Historical provider requests are disabled by the emergency switch.','Historical provider is disabled or not configured. Enter this flight manually.','AeroDataBox quota headers are unavailable or expired. Manual entry is available.','AeroDataBox allowance or rate limit reached. Manual entry is available.','Bootstrap is disabled or external usage confirmation does not match settings.','AeroDataBox requests are disabled by the emergency switch.','This date is outside verified historical coverage.','A bootstrap attempt was already used recently. No request was made.','Bootstrap blocked by the request, unit or rate limit.','Flight information is temporarily unavailable.','Historical flight information is temporarily unavailable.','Flight provider authorization failed.','Flight provider rate limit reached.','Flight provider returned invalid JSON.','Flight provider response could not be parsed.','Unexpected provider response.','Unexpected historical provider response.','Historical provider authorization failed.','Historical provider rate limit reached.','Historical flight information is unavailable.'
]);
function providerError(e:unknown,fallback:string){if(e instanceof ManualRateLimitError)return new Response(JSON.stringify({error:e.message}),{status:429,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Retry-After':String(e.retryAfter)}});const message=e instanceof Error?e.message:'';return json({error:/^Flight information is temporarily unavailable \(HTTP \d{3}\)\.$/.test(message)?'Flight information is temporarily unavailable.':safeProviderErrors.has(message)?message:fallback},503)}
const states=['scheduled','departed','in_flight','landed','cancelled','diverted','unknown'];
function validate(o:Record<string,unknown>){
 const number=String(o.number??'').replace(/\s+/g,'').toUpperCase(),date=String(o.date??''),operational=String(o.operational??'unknown');
 if(!/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(number)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!states.includes(operational)) throw Error('Enter a valid flight number, date, and status.');
 const str=(v:unknown,max:number)=>String(v??'').trim().slice(0,max);
 const delay=(v:unknown)=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);if(!Number.isInteger(n)||n<0||n>100000)throw Error('Delay must be a non-negative number of minutes.');return n};
 const origin=str(o.origin,4).toUpperCase(),destination=str(o.destination,4).toUpperCase();
 if((origin&&!/^[A-Z]{3,4}$/.test(origin))||(destination&&!/^[A-Z]{3,4}$/.test(destination))||(origin&&origin===destination)) throw Error('Enter different valid airport codes.');
 return {number,date,airline:str(o.airline,100),origin,destination,operational,departure_delay:delay(o.departure_delay),arrival_delay:delay(o.arrival_delay),notes:str(o.notes,2000)};
}
function manualTime(value:unknown):string|null {
 if(value===null||value===undefined||value==='')return null;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)||!Number.isFinite(Date.parse(value)))throw Error('Enter valid actual times with a UTC offset.');
 return new Date(value).toISOString();
}
function validateManualTimes(body:Record<string,unknown>,snapshot:Record<string,unknown>|null,f:{departure_delay:number|null;arrival_delay:number|null}){
 const departure=manualTime(body.manual_actual_departure),arrival=manualTime(body.manual_actual_arrival);
 if(departure&&arrival&&Date.parse(arrival)<Date.parse(departure))throw Error('Enter actual arrival after departure.');
 for(const [actual,scheduled,minutes] of [[departure,snapshot?.scheduled_departure,f.departure_delay],[arrival,snapshot?.scheduled_arrival,f.arrival_delay]] as const){
  if(actual&&minutes!==null){if(typeof scheduled!=='string'||!Number.isFinite(Date.parse(scheduled)))throw Error('Enter either an actual time or delay when no scheduled time is available.');const difference=Math.max(0,Math.round((Date.parse(actual)-Date.parse(scheduled))/60000));if(difference!==minutes)throw Error('Enter actual times and delay minutes that agree.');}
 }
 return {departure,arrival};
}
// The locally bundled GLTF Meshopt/Basis decoders compile WebAssembly. Allow
// WASM only; do not enable JavaScript eval, remote scripts, or inline scripts.
const csp = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https://tiles.openfreemap.org", "font-src 'self' data: https://tiles.openfreemap.org", "connect-src 'self' https://tiles.openfreemap.org", "worker-src 'self' blob:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'"] .join('; ');
function secureResponse(response:Response,request:Request){
 const headers=new Headers(response.headers);
 headers.set('Content-Security-Policy',csp);headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','strict-origin-when-cross-origin');headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');headers.set('X-Frame-Options','DENY');
 if(new URL(request.url).protocol==='https:')headers.set('Strict-Transport-Security','max-age=31536000');
 if(new URL(request.url).pathname.startsWith('/api/'))headers.set('Cache-Control','no-store');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function handleRequest(request:Request,env:Env):Promise<Response>{
 const url=new URL(request.url); if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
 try {
  if(!['GET','HEAD'].includes(request.method)){const origin=request.headers.get('Origin');if(!origin||origin!==url.origin)return json({error:'Invalid request origin.'},403);}
  const result=await auth(request,env);if(result)return result;
  const user=await currentUser(request,env);if(!user)return json({error:'Sign in required.'},401);
  if(url.pathname==='/api/admin/providers/flightaware/reconcile'&&request.method==='POST'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);try{const result=await reconcileFlightAware(env);return json({ok:true,provider_http_status:result.http_status,report:result.report})}catch(e){return json({error:e instanceof Error?e.message:'Usage reconciliation unavailable.'},503)}}
  if(url.pathname==='/api/admin/providers/aerodatabox/revalidate'&&request.method==='POST'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);try{const observation=await revalidateLatestQuotaObservation(env.DB);return observation?json({ok:true,observation}):json({error:'No stored AeroDataBox quota observation is available.'},404)}catch(e){return json({error:e instanceof Error?e.message:'Stored quota observation is unavailable.'},503)}}
  if(url.pathname==='/api/admin/providers/aerodatabox/approve-revalidation'&&request.method==='POST'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);const b=await request.json() as Record<string,unknown>;if(b.confirm!=='APPROVE STORED QUOTA' || typeof b.observation_id!=='string')return json({error:'Explicit quota approval is required.'},400);try{return json({ok:true,observation:await approveQuotaRevalidation(env.DB,b.observation_id,user.id)})}catch(e){return json({error:e instanceof Error?e.message:'Quota approval unavailable.'},409)}}
  if(url.pathname==='/api/admin/providers/aerodatabox/bootstrap'&&request.method==='POST'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);const b=await request.json() as Record<string,unknown>;if(b.confirm!=='APPROVE ONE AERODATABOX REQUEST'||!Number.isSafeInteger(b.external_requests)||!Number.isSafeInteger(b.external_units))return json({error:'Explicit one-request approval and external usage are required.'},400);const f=validate({...b,operational:'unknown'});try{return json(await bootstrapHistorical(env,user,f.number,f.date,b.external_requests as number,b.external_units as number))}catch(e){return providerError(e,'Bootstrap unavailable.')}}
  const kill=url.pathname.match(/^\/api\/admin\/providers\/(flightaware|aerodatabox)\/disable$/);if(kill&&request.method==='POST'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);await env.DB.prepare('INSERT INTO provider_controls VALUES (?,1) ON CONFLICT(provider) DO UPDATE SET disabled=1').bind(kill[1]).run();return json({ok:true})}
  const resume=url.pathname.match(/^\/api\/admin\/providers\/(flightaware|aerodatabox)\/enable$/);
  if(resume&&request.method==='POST'){
   if(user.role!=='admin')return json({error:'Administrator access required.'},403);
   const body=await request.json().catch(()=>null) as {confirm?:unknown}|null;
   if(body?.confirm!=='RESUME PROVIDER')return json({error:'Explicit confirmation required.'},400);
   await env.DB.prepare('UPDATE provider_controls SET disabled=0 WHERE provider=?').bind(resume[1]).run();
   return json({ok:true});
  }
  if(url.pathname==='/api/admin/monitoring'&&request.method==='GET'){
   if(user.role!=='admin')return json({error:'Administrator access required.'},403);
   const id=url.searchParams.get('flight_id');
   return json(id?await monitoringTimeline(env.DB,id):await monitoringFlights(env.DB,Date.now(),sharedAllowed(env)));
  }
  if(url.pathname==='/api/admin/usage'&&request.method==='GET'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);const data=await usage(env.DB,env);const historical=await historicalUsage(env);const active=await env.DB.prepare("SELECT COUNT(*) n FROM tracking_jobs WHERE monitoring_state='active' AND next_check_at IS NOT NULL").first<{n:number}>();return json({...data,config_enabled:env.FLIGHTAWARE_ENABLED==='true',provider_selected:env.FLIGHT_PROVIDER==='flightaware',manual_authorized:liveAllowed(env,user),automatic_enabled:env.AUTOMATIC_MONITORING_ENABLED==='true',active_jobs:active?.n??0,aerodatabox:{...historical,config_enabled:env.AERODATABOX_ENABLED==='true'}})}
  const member=await membership(request,env,user);if(member)return member;
  if(!user.role)return json({error:'Invitation required.'},403);

  if(url.pathname==='/api/achievements'){
   if(request.method==='PATCH'){
    const raw=await request.text();

    if(raw.length>20000)
     return json({error:'Request too large.'},413);

    let body:any;

    try{
     body=JSON.parse(raw);
    }catch{
     return json({error:'Invalid JSON.'},400);
    }

    if(!body||!Array.isArray(body.medals)||
       body.medals.length>130)
     return json({error:'Invalid medals.'},400);

    const medals:{achievement_id:string;level:number}[]=[];

    for(const medal of body.medals){
     if(!medal||typeof medal!=='object'||
        typeof medal.achievement_id!=='string'||
        !medal.achievement_id.length||
        medal.achievement_id.length>100||
        !Number.isInteger(medal.level)||
        medal.level<1||medal.level>5)
      return json({error:'Invalid medal.'},400);

     medals.push({
      achievement_id:medal.achievement_id,
      level:medal.level
     });
    }

    try{
     await acknowledgeAchievementNotifications(
      env.DB,user.id,medals
     );
     return json({ok:true});
    }catch{
     return json({error:'Acknowledgement failed.'},503);
    }
   }

   if(request.method!=='POST')
    return json({error:'Method not allowed.'},405);

   try {
    const airportResponse = await env.ASSETS.fetch(
      new Request(new URL('/airports.json', request.url))
    );

    if(!airportResponse.ok)
     throw new Error('Airport dataset unavailable.');

    const airports = await airportResponse.json() as Record<string, AirportInfo>;

    const unlocks = await syncAchievementUnlocks(
      env.DB,
      user.id,
      airports,
      new Date(),
      sharedAllowed(env)
    );

    return json({unlocks});
   } catch(e) {
    console.error('Achievement synchronization failed', e);
    return json({
      error:'Achievement synchronization unavailable.'
    },503);
   }
  }

  if(url.pathname==='/api/provider-warnings'&&request.method==='GET'){
   const flight=env.FLIGHTAWARE_ENABLED==='true'&&env.FLIGHT_PROVIDER==='flightaware'?await usage(env.DB,env):null;
   const historical=env.AERODATABOX_ENABLED==='true'?await historicalUsage(env):null;
   const controls=await env.DB.prepare('SELECT provider,disabled FROM provider_controls').all<{provider:string;disabled:number}>();
   const stopped=(provider:string)=>controls.results.some(row=>row.provider===provider&&row.disabled===1);
   return json({
    flightaware:flight?.warning_level??0,
    aerodatabox:historical?.warning_level??0,
    banners:{
     flightaware:{
      stopped:stopped('flightaware'),
      level:bannerWarning(
       flight?.consumption_ratio,
       flight?.remaining
      ),
      remaining:null,
     },
     aerodatabox:{
      stopped:stopped('aerodatabox'),
      level:bannerWarning(
       historical?.consumption_ratio,
       historical?.remaining
      ),
      remaining:historical?.period_configured
       ?historical.remaining:null,
     },
    },
   });
  }

  if(url.pathname==='/api/preferences'&&request.method==='GET'){const x=await env.DB.prepare('SELECT value FROM user_dashboard_preferences WHERE user_id=?').bind(user.id).first<{value:string}>();return json(x?JSON.parse(x.value):null)}
  if(url.pathname==='/api/preferences'&&request.method==='PATCH'){const v=await request.json() as {order?:unknown;hidden?:unknown};const allowed=['metrics','recent','summary','friends'];if(!Array.isArray(v.order)||![3,4].includes(v.order.length)||new Set(v.order).size!==v.order.length||!v.order.every(x=>allowed.includes(x))||!Array.isArray(v.hidden)||v.hidden.length>allowed.length||new Set(v.hidden).size!==v.hidden.length||!v.hidden.every(x=>allowed.includes(x)))return json({error:'Invalid dashboard preferences.'},400);await env.DB.prepare('INSERT INTO user_dashboard_preferences VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET value=excluded.value').bind(user.id,JSON.stringify({order:v.order,hidden:v.hidden})).run();return json({ok:true})}
  const socialResponse=await social(request,env,user);if(socialResponse)return socialResponse;
  if(url.pathname==='/api/admin/unassigned'&&request.method==='GET'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);return json((await env.DB.prepare('SELECT id,number,date,origin,destination FROM flights WHERE owner_id IS NULL ORDER BY date DESC').all()).results)}
  const assign=url.pathname.match(/^\/api\/admin\/unassigned\/([0-9a-f-]+)$/);if(assign&&request.method==='POST'){if(user.role!=='admin')return json({error:'Administrator access required.'},403);const b=await request.json() as {owner_id?:unknown};if(typeof b.owner_id!=='string')return json({error:'Choose a member.'},400);const member=await env.DB.prepare("SELECT id FROM users WHERE id=? AND revoked=0 AND role IN ('admin','owner','viewer')").bind(b.owner_id).first();if(!member)return json({error:'Member unavailable.'},400);const exists=await env.DB.prepare('SELECT id FROM flights WHERE id=? AND owner_id IS NULL').bind(assign[1]).first();if(!exists)return json({error:'Unassigned flight not found.'},404);if(!await preserveAchievements(request,env,b.owner_id,true))return json({error:'Achievement synchronization unavailable. Please try again.'},503);const changed=await env.DB.batch([env.DB.prepare('UPDATE flights SET owner_id=? WHERE id=? AND owner_id IS NULL').bind(b.owner_id,assign[1]),env.DB.prepare('UPDATE tracking_jobs SET owner_id=? WHERE flight_id=? AND EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=?)').bind(b.owner_id,assign[1],assign[1],b.owner_id),env.DB.prepare('UPDATE provider_instance_claims SET owner_id=? WHERE flight_id=? AND EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=?)').bind(b.owner_id,assign[1],assign[1],b.owner_id)]);if(changed[0].meta.changes)await syncAffectedAchievements(env,[b.owner_id]);return changed[0].meta.changes?json({ok:true}):json({error:'Unassigned flight not found.'},404)}
  if(user.role==='viewer'&&!['GET','HEAD'].includes(request.method))return json({error:'Viewers cannot modify the diary.'},403);
  if(url.pathname==='/api/export'&&request.method==='GET'){
   const hasManualTimes=!!await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='flight_manual_times'").first();
   const times=hasManualTimes?'m.actual_departure AS manual_actual_departure,m.actual_arrival AS manual_actual_arrival':'NULL AS manual_actual_departure,NULL AS manual_actual_arrival';
   const join=hasManualTimes?'LEFT JOIN flight_manual_times m ON m.flight_id=f.id':'';
   const columns=`f.number,f.date,f.airline,f.origin,f.destination,f.operational,f.departure_delay,f.arrival_delay,f.notes,COALESCE(p.source,'manual') AS source,${times}`;
   const rows=await env.DB.prepare(`SELECT f.id,${columns} FROM flights f LEFT JOIN flight_provenance p ON p.flight_id=f.id ${join} WHERE f.owner_id=? AND f.development_seed IS NULL ORDER BY f.date DESC`).bind(user.id).all<Record<string,unknown>>();const overrides=await overrideTableExists(env.DB)?await readOwnerOverrides(env.DB,user.id):null;
   return json({version:1,flights:rows.results.map(({id,...flight})=>{const fields=Object.fromEntries(Object.entries(overrides?.get(String(id))??{}).filter(([field,value])=>value?.kind==='cleared'||(value?.kind==='manual'&&!['actual_departure','actual_arrival'].includes(field))));return {...flight,...(Object.keys(fields).length?{field_overrides:fields}:{})}})});
  }
  if(url.pathname==='/api/import'&&request.method==='POST'){
   const raw=await request.text();if(raw.length>200000)return json({error:'Import file is too large.'},413);const b=JSON.parse(raw) as {version?:number;flights?:unknown};if(b.version!==1||!Array.isArray(b.flights)||b.flights.length>200)return json({error:'Choose a valid export with at most 200 flights.'},400);
   const records=b.flights.map(x=>{if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Enter valid flight records.');const r=x as Record<string,unknown>,keys=['number','date','airline','origin','destination','operational','departure_delay','arrival_delay','notes','source','manual_actual_departure','manual_actual_arrival','field_overrides'];if(Object.keys(r).some(k=>!keys.includes(k))||['airline','origin','destination','notes'].some(k=>r[k]!=null&&typeof r[k]!=='string')||String(r.airline??'').length>100||String(r.notes??'').length>2000||!['manual','flightaware'].includes(String(r.source??'manual'))||(r.source==='flightaware'&&!sharedAllowed(env)))throw Error('Enter valid permitted flight records.');const departure=manualTime(r.manual_actual_departure),arrival=manualTime(r.manual_actual_arrival);if(departure&&arrival&&Date.parse(arrival)<Date.parse(departure))throw Error('Enter actual arrival after departure.');const flight=validate(r),fields:Record<string,{kind:'manual'|'cleared';value:string|number|null}>={};if(r.field_overrides!==undefined){if(!r.field_overrides||typeof r.field_overrides!=='object'||Array.isArray(r.field_overrides))throw Error('Enter valid flight overrides.');for(const [field,entry] of Object.entries(r.field_overrides)){if(![...editableFields,'actual_departure','actual_arrival'].includes(field as EditableField)||!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('Enter valid flight overrides.');const o=entry as Record<string,unknown>;if(Object.keys(o).some(k=>!['kind','value'].includes(k))||(o.kind!=='manual'&&o.kind!=='cleared')||(o.kind==='cleared'&&o.value!==null))throw Error('Enter valid flight overrides.');if(field==='actual_departure'||field==='actual_arrival'){if(o.kind!=='cleared'||(field==='actual_departure'?departure:arrival)!==null)throw Error('Enter valid flight overrides.')}else if(o.kind==='manual'){if(o.value===null||o.value===undefined||validate({...r,[field]:o.value})[field as EditableField]!==o.value)throw Error('Enter valid flight overrides.')}fields[field]={kind:o.kind,value:o.value as string|number|null}}}return {flight,source:String(r.source??'manual'),departure,arrival,fields}});
   if(records.some(r=>Object.keys(r.fields).length)&&!await overrideTableExists(env.DB))return json({error:'Enter flight overrides after the local database is updated.'},400);
   if(records.some(r=>r.departure||r.arrival)&&!await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='flight_manual_times'").first())return json({error:'Enter actual times after the local database is updated.'},400);
   const now=new Date().toISOString(),statements:D1PreparedStatement[]=[],indexes:number[]=[];
   for(const r of records){const f=r.flight,id=crypto.randomUUID();indexes.push(statements.length);statements.push(env.DB.prepare("INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM flights WHERE owner_id=? AND number=? AND date=? AND origin=? AND destination=?)").bind(id,f.number,f.date,f.airline,f.origin,f.destination,f.operational,f.departure_delay,f.arrival_delay,f.notes,now,now,user.id,user.id,f.number,f.date,f.origin,f.destination));if(r.source==='flightaware')statements.push(env.DB.prepare("INSERT INTO flight_provenance SELECT ?, 'flightaware', ? WHERE EXISTS (SELECT 1 FROM flights WHERE id=?)").bind(id,Date.now(),id));if(r.departure||r.arrival)statements.push(env.DB.prepare('INSERT INTO flight_manual_times SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM flights WHERE id=?)').bind(id,r.departure,r.arrival,id));for(const [field,override] of Object.entries(r.fields))statements.push(env.DB.prepare('INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM flights WHERE id=?)').bind(id,field,override.kind,JSON.stringify(override.value),id));}
   if(statements.length){if(!await preserveAchievements(request,env,user.id,true))return json({error:'Achievement synchronization unavailable. Please try again.'},503);}const result=statements.length?await env.DB.batch(statements):[];const added=indexes.reduce((n,i)=>n+(result[i]?.meta.changes??0),0);if(added>0)await syncAffectedAchievements(env,[user.id]);return json({added,skipped:records.length-added});
  }
  if(url.pathname==='/api/flights/search'&&request.method==='POST'){const b=await request.json() as Record<string,unknown>,f=validate({...b,operational:'unknown'});const existing=await env.DB.prepare('SELECT COUNT(*) n FROM flights WHERE owner_id=? AND number=? AND date=? AND id<>?').bind(user.id,f.number,f.date,typeof b.flight_id==='string'?b.flight_id:'').first<{n:number}>();if((existing?.n??0)>0&&b.search_anyway!==true)return json({matches:[],source:'existing',existing:true,message:'A flight with this number and date is already saved in your diary.'});try{return json(await lookup(env,user,f.number,f.date))}catch(e){return providerError(e,'Lookup unavailable.')}}
  if(url.pathname==='/api/flights/provider-confirm'&&request.method==='POST'){
   const b=await request.json() as {number?:string;date?:string;index?:number;flight_id?:string;source?:string},f=validate({...b,operational:'unknown'});if(!Number.isInteger(b.index)||b.index!<0||b.index!>99)return json({error:'Invalid selection.'},400);const now=Date.now(),stamp=new Date(now).toISOString();
   if(b.source==='aerodatabox'){if(env.AERODATABOX_ENABLED!=='true'||env.AERODATABOX_BACKFILL_APPROVED!=='true'||!historicalWindow(f.date)||b.flight_id)return json({error:'Historical selection is unavailable.'},400);const key=`aerodatabox:${f.number}:${f.date}`,cache=await env.DB.prepare('SELECT payload,received_at FROM provider_cache WHERE cache_key=? AND owner_id=? AND expires_at>?').bind(key,'shared',now).first<{payload:string;received_at:number}>();if(!cache)return json({error:'Search results expired. Search again.'},400);const selected=(JSON.parse(cache.payload) as import('./provider').FlightMatch[])[b.index!];if(!selected)return json({error:'Invalid selection.'},400);const duplicate=await env.DB.prepare("SELECT f.id FROM flights f JOIN historical_provider_snapshots h ON h.flight_id=f.id WHERE f.owner_id=? AND json_extract(h.payload,'$.number')=? AND json_extract(h.payload,'$.date')=? AND json_extract(h.payload,'$.origin')=? AND json_extract(h.payload,'$.destination')=? AND COALESCE(json_extract(h.payload,'$.scheduled_departure'),'')=?").bind(user.id,selected.number,selected.date,selected.origin,selected.destination,selected.scheduled_departure??'').first();if(duplicate)return json({error:'This flight is already in your diary.'},409);const id=crypto.randomUUID();
    if(!await preserveAchievements(request,env,user.id,true))
      return json({error:'Achievement synchronization unavailable. Please try again.'},503);
    await env.DB.batch([env.DB.prepare('INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,f.number,f.date,'','','','unknown',null,null,'',stamp,stamp,user.id),env.DB.prepare('INSERT INTO historical_provider_snapshots VALUES (?,?,?,?)').bind(id,JSON.stringify(selected),cache.received_at,null),env.DB.prepare('INSERT INTO historical_instance_claims VALUES (?,?,?)').bind(user.id,JSON.stringify([selected.number,selected.date,selected.origin,selected.destination,selected.scheduled_departure??'']),id)]);await syncAffectedAchievements(env,[user.id],now);
    return json({id},201)}
   if(!liveAllowed(env,user)||b.index!>14)return json({error:'Invalid selection.'},400);const providerOwner=sharedAllowed(env)?'shared':user.id,key=`${providerOwner}:${f.number}:${f.date}`,cached=await env.DB.prepare('SELECT payload,received_at FROM provider_cache WHERE cache_key=? AND owner_id=? AND expires_at>?').bind(key,providerOwner,now).first<{payload:string;received_at:number}>();if(!cached)return json({error:'Search results expired. Search again.'},400);const selected=(JSON.parse(cached.payload) as import('./provider').FlightMatch[])[b.index!];if(!selected?.instance_id)return json({error:'This result cannot be uniquely identified. Add it manually.'},400);const exists=await env.DB.prepare('SELECT flight_id FROM tracking_jobs WHERE owner_id=? AND instance_id=? AND flight_id<>?').bind(user.id,selected.instance_id,b.flight_id??'').first();if(exists)return json({error:'This flight is already in your diary.'},409);const next=gateArrivalFollowup(now,selected)??nextCheck(now,selected.scheduled_departure??null,monitoringArrival(selected),selected.operational,0,selected.actual_arrival,selected.estimated_departure),terminal=finalized(selected.operational,selected.actual_arrival);
   if(b.flight_id){const confirmationFields=await overrideTableExists(env.DB)?editableFields.map(field=>`${field}=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql(field)}) THEN ${field} ELSE ? END`).join(','):"airline=CASE WHEN airline='' THEN ? ELSE airline END,origin=CASE WHEN origin='' THEN ? ELSE origin END,destination=CASE WHEN destination='' THEN ? ELSE destination END,operational=?,departure_delay=COALESCE(departure_delay,?),arrival_delay=COALESCE(arrival_delay,?)";const existing=await env.DB.prepare("SELECT f.id FROM flights f JOIN tracking_jobs j ON j.flight_id=f.id WHERE f.id=? AND f.owner_id=? AND f.number=? AND f.date=? AND j.owner_id=? AND j.provider='flightaware'").bind(b.flight_id,user.id,f.number,f.date,user.id).first();if(!existing)return json({error:'Saved flight does not match this search.'},404);const operations=[env.DB.prepare('DELETE FROM provider_instance_claims WHERE flight_id=? AND owner_id=?').bind(b.flight_id,user.id),env.DB.prepare('INSERT INTO provider_instance_claims VALUES (?,?,?)').bind(user.id,selected.instance_id,b.flight_id),env.DB.prepare("UPDATE tracking_jobs SET instance_id=?,instance_expires_at=?,next_check_at=?,last_checked_at=?,monitoring_state=?,snapshot=?,snapshot_expires_at=? WHERE flight_id=? AND owner_id=?").bind(selected.instance_id,now+29*86400000,next,cached.received_at,next===null?(terminal?'complete':'unavailable'):'active',JSON.stringify(selected),now+86400000,b.flight_id,user.id)];if(sharedAllowed(env))operations.push(env.DB.prepare(`UPDATE flights SET ${confirmationFields},updated_at=? WHERE id=? AND owner_id=?`).bind(selected.airline,selected.origin,selected.destination,terminal?selected.operational:'unknown',terminal?selected.departure_delay:null,terminal?selected.arrival_delay:null,stamp,b.flight_id,user.id),env.DB.prepare("INSERT INTO flight_provenance VALUES (?, 'flightaware', ?) ON CONFLICT(flight_id) DO UPDATE SET source=excluded.source,recorded_at=excluded.recorded_at").bind(b.flight_id,now));if(sharedAllowed(env)&&terminal&&selected.operational==='landed'&&await estimateTableExists(env.DB))operations.push(...retainEstimate(env.DB,b.flight_id,selected,'SELECT 1 FROM flights WHERE id=? AND owner_id=?',[b.flight_id,user.id]));if(!await preserveAchievements(request,env,user.id))return json({error:'Achievement synchronization unavailable. Please try again.'},503);if(sharedAllowed(env)&&terminal&&await historyTableExists(env.DB))operations.push(historyWrite(env.DB,b.flight_id,selected,cached.received_at,'SELECT 1 FROM flights WHERE id=? AND owner_id=?',[b.flight_id,user.id]));await env.DB.batch(operations);await syncAffectedAchievements(env,[user.id],now);return json({id:b.flight_id})}
   const id=crypto.randomUUID(),commands=[env.DB.prepare('INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,f.number,f.date,sharedAllowed(env)?selected.airline:'',sharedAllowed(env)?selected.origin:'',sharedAllowed(env)?selected.destination:'',sharedAllowed(env)&&terminal?selected.operational:'unknown',sharedAllowed(env)&&terminal?selected.departure_delay:null,sharedAllowed(env)&&terminal?selected.arrival_delay:null,'',stamp,stamp,user.id),env.DB.prepare('INSERT INTO provider_instance_claims VALUES (?,?,?)').bind(user.id,selected.instance_id,id),env.DB.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,instance_id,instance_expires_at,next_check_at,last_checked_at,monitoring_state,snapshot,snapshot_expires_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(id,user.id,'flightaware',selected.instance_id,now+29*86400000,next,cached.received_at,next===null?(terminal?'complete':'unavailable'):'active',JSON.stringify(selected),now+86400000)];if(sharedAllowed(env))commands.push(env.DB.prepare("INSERT INTO flight_provenance VALUES (?, 'flightaware', ?)").bind(id,now));if(sharedAllowed(env)&&terminal&&selected.operational==='landed'&&await estimateTableExists(env.DB))commands.push(...retainEstimate(env.DB,id,selected,'SELECT 1 FROM flights WHERE id=? AND owner_id=?',[id,user.id]));if(!await preserveAchievements(request,env,user.id,true))return json({error:'Achievement synchronization unavailable. Please try again.'},503);if(sharedAllowed(env)&&terminal&&await historyTableExists(env.DB))commands.push(historyWrite(env.DB,id,selected,cached.received_at,'SELECT 1 FROM flights WHERE id=? AND owner_id=?',[id,user.id]));await env.DB.batch(commands);await syncAffectedAchievements(env,[user.id],now);return json({id},201)
  }
  const pendingCache=url.pathname.match(/^\/api\/flights\/([0-9a-f-]+)\/pending-cache$/);if(pendingCache&&request.method==='GET'){
   const pending=await env.DB.prepare("SELECT f.number,f.date FROM flights f JOIN tracking_jobs j ON j.flight_id=f.id AND j.owner_id=f.owner_id WHERE f.id=? AND f.owner_id=? AND j.provider='flightaware' AND j.monitoring_state='needs_confirmation'").bind(pendingCache[1],user.id).first<{number:string;date:string}>();
   if(!pending||!liveAllowed(env,user))return json({error:'Saved flight does not match this search.'},404);
   const owner=sharedAllowed(env)?'shared':user.id,key=`${owner}:${pending.number}:${pending.date}`;
   const cached=await env.DB.prepare('SELECT payload,received_at FROM provider_cache WHERE cache_key=? AND owner_id=? AND expires_at>?').bind(key,owner,Date.now()).first<{payload:string;received_at:number}>();
   if(!cached)return json({matches:[],expired:true,source:'flightaware'});
   try{return json({matches:JSON.parse(cached.payload),expired:false,source:'flightaware',checked_at:cached.received_at})}catch{return json({matches:[],expired:true,source:'flightaware'})}
  }
  if(url.pathname==='/api/flights'&&request.method==='GET'){
   const now=Date.now(),rows=await env.DB.prepare('SELECT * FROM flights WHERE owner_id=? AND (development_seed IS NULL OR ?=1) ORDER BY date DESC,created_at DESC').bind(user.id,isLocalDevelopmentRequest(request,env)?1:0).all<Record<string,unknown>>(),jobs=await env.DB.prepare('SELECT j.flight_id,j.provider,j.monitoring_state,j.last_checked_at,j.next_check_at,j.snapshot,j.snapshot_expires_at FROM tracking_jobs j JOIN flights f ON f.id=j.flight_id WHERE f.owner_id=? AND j.owner_id=?').bind(user.id,user.id).all<{flight_id:string;provider:string;monitoring_state:string;last_checked_at:number|null;next_check_at:number|null;snapshot:string|null;snapshot_expires_at:number|null}>(),history=await env.DB.prepare('SELECT h.flight_id,h.payload,h.received_at,h.expires_at FROM historical_provider_snapshots h JOIN flights f ON f.id=h.flight_id WHERE f.owner_id=?').bind(user.id).all<{flight_id:string;payload:string;received_at:number;expires_at:number}>(),provenance=await env.DB.prepare('SELECT p.flight_id,p.source FROM flight_provenance p JOIN flights f ON f.id=p.flight_id WHERE f.owner_id=?').bind(user.id).all<{flight_id:string;source:string}>();
   const manualRows=await env.DB.prepare('SELECT m.flight_id,m.actual_departure,m.actual_arrival FROM flight_manual_times m JOIN flights f ON f.id=m.flight_id WHERE f.owner_id=?').bind(user.id).all<{flight_id:string;actual_departure:string|null;actual_arrival:string|null}>().catch(()=>({results:[]}));
   const manuals=new Map(manualRows.results.map(m=>[m.flight_id,m])),sources=new Map(provenance.results.map(p=>[p.flight_id,p.source])),byId=new Map(jobs.results.map(j=>[j.flight_id,j])),historical=new Map(history.results.map(h=>[h.flight_id,h])),hasOverrides=await overrideTableExists(env.DB),overrideMap=hasOverrides?await readOwnerOverrides(env.DB,user.id):new Map();
   const permanent=new Map<string,Record<string,unknown>>();if(sharedAllowed(env)&&await historyTableExists(env.DB)){const saved=await env.DB.prepare('SELECT h.flight_id,h.payload FROM flightaware_history h JOIN flights f ON f.id=h.flight_id WHERE f.owner_id=?').bind(user.id).all<{flight_id:string;payload:string}>();for(const h of saved.results)permanent.set(h.flight_id,JSON.parse(h.payload))}
   const retainedEstimates=new Map<string,{minutes:number;estimated:number}>();if(sharedAllowed(env)&&await estimateTableExists(env.DB)){const saved=await env.DB.prepare('SELECT e.flight_id,e.minutes,e.estimated FROM flightaware_departure_estimates e JOIN flights f ON f.id=e.flight_id WHERE f.owner_id=?').bind(user.id).all<{flight_id:string;minutes:number;estimated:number}>();for(const e of saved.results)retainedEstimates.set(e.flight_id,e)}
   const flights=await Promise.all(rows.results.map(async row=>{const id=String(row.id),h=historical.get(id),j=byId.get(id),source=sources.get(id),manual=manuals.get(id);let tracking:Record<string,unknown>|undefined;
    if(h)tracking={source:'aerodatabox',state:'historical',last_checked_at:h.received_at,snapshot:JSON.parse(h.payload)};
    else if(j&&(j.provider!=='flightaware'||liveAllowed(env,user)))tracking={source:j.provider,state:j.monitoring_state,last_checked_at:j.last_checked_at,next_check_at:j.next_check_at,snapshot:j.snapshot&&j.snapshot_expires_at&&j.snapshot_expires_at>now?JSON.parse(j.snapshot):null};
    const saved=permanent.get(id);if(saved&&!h){const live=tracking?.snapshot as Record<string,unknown>|null;tracking={source:'flightaware',state:'complete',...tracking,snapshot:{...saved,...Object.fromEntries(Object.entries(live??{}).filter(([,v])=>v!==null&&v!==undefined&&v!==''))}}}
    const base={...row,manual_actual_departure:manual?.actual_departure??null,manual_actual_arrival:manual?.actual_arrival??null,...(source==='flightaware'&&sharedAllowed(env)?{retained_departure_estimate:retainedEstimates.get(id)?.minutes??null,retained_departure_is_estimated:retainedEstimates.get(id)?.estimated!==0}:{})};
    const overrides=overrideMap.get(id)??{};for(const field of ['actual_departure','actual_arrival'] as const){const value=manual?.[field];if(value&&overrides[field]?.kind!=='cleared')overrides[field]={kind:'manual',value}}const recap_export_fields=recapExportFields(base,overrides,source,h?JSON.parse(h.payload):null,saved??null,sharedAllowed(env),env.AERODATABOX_RECAP_EXPORT_APPROVED==='true',now);if(!hasOverrides)return {...base,recap_export_fields,provenance:h?'aerodatabox':source||'manual',...(tracking?{tracking}:{})};const effective=effectiveFields(base,tracking?.snapshot as Record<string,unknown>|null,overrides);if(tracking?.snapshot){const snapshot={...(tracking.snapshot as Record<string,unknown>)};for(const field of ['actual_departure','actual_arrival'] as const)if(overrides[field]?.kind==='cleared')snapshot[field]=null;tracking={...tracking,snapshot}}const independent=effectiveFields(base,null,overrides);const independent_fields=h?Object.fromEntries(editableFields.map(field=>[field,independent[field]])):undefined;return {...effective,recap_export_fields,field_overrides:overrides,...(independent_fields?{independent_fields}:{}),provenance:h?'aerodatabox':source||'manual',...(tracking?{tracking}:{})};
   }));
   if(url.searchParams.get('analytics')==='1'){
    let analytics=null;
    try{const response=await env.ASSETS.fetch(new Request(new URL('/airports.json',request.url)));if(response.ok){const airports=await response.json() as Record<string,AirportInfo>;if(airports&&typeof airports==='object'&&!Array.isArray(airports))analytics=await savedAnalytics(env.DB,user.id,flights as Flight[],airports)}}catch{}
    return json({flights,analytics});
   }
   return json(flights);
  }
  if(url.pathname==='/api/flights'&&request.method==='POST'){const f=validate(await request.json() as Record<string,unknown>),id=crypto.randomUUID(),now=new Date().toISOString();const statement=env.DB.prepare("INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM flights WHERE owner_id=? AND number=? AND date=? AND origin=? AND destination=? AND origin<>'' AND destination<>'')").bind(id,f.number,f.date,f.airline,f.origin,f.destination,f.operational,f.departure_delay,f.arrival_delay,f.notes,now,now,user.id,user.id,f.number,f.date,f.origin,f.destination);const hasOverrides=await overrideTableExists(env.DB),initial:Partial<Record<EditableField,string|number|null>>={};if(hasOverrides)for(const field of editableFields){const v=f[field];if(v!==null&&v!==''&&!(field==='operational'&&v==='unknown'))initial[field]=v}if(!await preserveAchievements(request,env,user.id,true))return json({error:'Achievement synchronization unavailable. Please try again.'},503);const inserted=(await env.DB.batch([statement,...(hasOverrides?changeStatements(env.DB,id,user.id,initial):[])]))[0];if(!inserted.meta.changes)return json({error:'This route is already saved for this flight and date.'},409);if(f.date>=now.slice(0,10)&&['scheduled','unknown'].includes(f.operational)&&(env.FLIGHT_PROVIDER!=='flightaware'||liveAllowed(env,user))){const next=Math.max(Date.now()+3600000,monitoringStart(f.date));await env.DB.prepare('INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state) VALUES (?,?,?,?,?)').bind(id,user.id,env.FLIGHT_PROVIDER==='flightaware'?'flightaware':'mock',next,'awaiting').run()}await syncFlightAchievements(request,env,user.id).catch(e=>console.error('Achievement sync failed',e));return json({id},201)}
  const resetMatch=url.pathname.match(/^\/api\/flights\/([0-9a-f-]+)\/overrides\/([a-z_]+)\/reset$/);
  if(resetMatch&&request.method==='POST'){
   const id=resetMatch[1],field=resetMatch[2],isTime=field==='actual_departure'||field==='actual_arrival';if((!isTime&&!editableFields.includes(field as EditableField))||!await overrideTableExists(env.DB))return json({error:'Override unavailable.'},404);
   const owner=await env.DB.prepare('SELECT id FROM flights WHERE id=? AND owner_id=?').bind(id,user.id).first();if(!owner)return json({error:'Flight not found.'},404);
   const historical=await env.DB.prepare('SELECT payload FROM historical_provider_snapshots WHERE flight_id=?').bind(id).first<{payload:string}>();
   const live=!historical&&liveAllowed(env,user)?await env.DB.prepare("SELECT snapshot FROM tracking_jobs WHERE flight_id=? AND owner_id=? AND provider='flightaware' AND snapshot_expires_at>?").bind(id,user.id,Date.now()).first<{snapshot:string|null}>():null;
   const retained=!historical&&sharedAllowed(env)?await readHistory(env.DB,id,user.id):null;
   let snapshot:Record<string,unknown>|null=null;try{snapshot=JSON.parse(historical?.payload||retained?.snapshot||live?.snapshot||'null')}catch{snapshot=null}
   if(!snapshot||snapshot[field]===null||snapshot[field]===undefined||(isTime&&(snapshot.time_provenance==='approximate_historical'||typeof snapshot[field]!=='string'||!Number.isFinite(Date.parse(snapshot[field] as string)))))return json({error:'Provider data is unavailable or expired. Refresh before resetting.'},409);
   const fallback=field==='operational'?'unknown':['airline','origin','destination'].includes(field)?'':null;
   const gate=historical?"EXISTS (SELECT 1 FROM historical_provider_snapshots WHERE flight_id=? AND payload=?)":retained?"EXISTS (SELECT 1 FROM flightaware_history h JOIN flights f ON f.id=h.flight_id WHERE h.flight_id=? AND f.owner_id=? AND h.payload=?)":"EXISTS (SELECT 1 FROM tracking_jobs WHERE flight_id=? AND owner_id=? AND provider='flightaware' AND snapshot=? AND snapshot_expires_at>?)";
   const gateValues=historical?[id,historical.payload]:retained?[id,user.id,retained.snapshot]:[id,user.id,live?.snapshot,Date.now()];
   if(!await preserveAchievements(request,env,user.id))return json({error:'Achievement synchronization unavailable. Please try again.'},503);
   if(isTime){
    const result=await env.DB.batch([env.DB.prepare(`UPDATE flight_manual_times SET ${field}=NULL WHERE flight_id=? AND ${field} IS NOT NULL AND EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=?) AND ${gate}`).bind(id,id,user.id,...gateValues),env.DB.prepare(`DELETE FROM flight_field_overrides WHERE flight_id=? AND field=? AND EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=?) AND ${gate}`).bind(id,field,id,user.id,...gateValues)]);
    if(result.some(r=>r.meta.changes)){
      await syncAffectedAchievements(env,[user.id]);
      return json({ok:true});
    }
    return json({error:'Override unavailable or provider data expired. Refresh before resetting.'},409);
   }
   const result=await env.DB.batch([env.DB.prepare(`UPDATE flights SET ${field}=?,updated_at=? WHERE id=? AND owner_id=? AND EXISTS (SELECT 1 FROM flight_field_overrides WHERE flight_id=? AND field=?) AND ${gate}`).bind(fallback,new Date().toISOString(),id,user.id,id,field,...gateValues),env.DB.prepare(`DELETE FROM flight_field_overrides WHERE flight_id=? AND field=? AND EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=?) AND ${gate}`).bind(id,field,id,user.id,...gateValues)]);
   if(result[0].meta.changes){
     await syncAffectedAchievements(env,[user.id]);
     return json({ok:true});
    }
    return json({error:'Override unavailable.'},404);
  }
  const refreshMatch=url.pathname.match(/^\/api\/flights\/([0-9a-f-]+)\/refresh$/);if(refreshMatch&&request.method==='POST'){const job=await getJob(env.DB,refreshMatch[1],user.id,false);if(!job)return json({error:'Monitoring is not configured for this flight.'},404);try{return json(await checkFlight(env,job,Date.now(),true,user))}catch(e){return providerError(e,'Flight check unavailable.')}}
  const match=url.pathname.match(/^\/api\/flights\/([0-9a-f-]+)$/);if(match&&request.method==='DELETE'){const owner=await env.DB.prepare(
      'SELECT id FROM flights WHERE id=? AND owner_id=?'
    ).bind(match[1],user.id).first();
    if(!owner)return json({error:'Flight not found.'},404);
    if(!await preserveAchievements(request,env,user.id))return json({error:'Achievement synchronization unavailable. Please try again.'},503);const r=await env.DB.prepare('DELETE FROM flights WHERE id=? AND owner_id=?').bind(match[1],user.id).run();return r.meta.changes?json({ok:true}):json({error:'Flight not found.'},404)}
  if(match&&request.method==='PATCH'){const body=await request.json() as Record<string,unknown>,f=validate(body);const previous=await env.DB.prepare('SELECT number,date,airline,origin,destination,operational,departure_delay,arrival_delay,updated_at FROM flights WHERE id=? AND owner_id=?').bind(match[1],user.id).first<Record<string,unknown>>();if(!previous)return json({error:'Flight not found or duplicates an existing route.'},409);const submitted=body.tracking as {source?:unknown;last_checked_at?:unknown}|null|undefined;if(submitted?.source==='aerodatabox'){const saved=await env.DB.prepare('SELECT received_at FROM historical_provider_snapshots WHERE flight_id=?').bind(match[1]).first<{received_at:number}>();if(!saved||saved.received_at!==submitted.last_checked_at)return json({error:'Historical flight data changed. Reopen the flight before editing.'},409)}const hasOverrides=await overrideTableExists(env.DB);let priorEffective=previous;
   if(previous&&hasOverrides){const historical=await env.DB.prepare('SELECT payload FROM historical_provider_snapshots WHERE flight_id=?').bind(match[1]).first<{payload:string}>();const live=!historical&&liveAllowed(env,user)?await env.DB.prepare('SELECT snapshot FROM tracking_jobs WHERE flight_id=? AND owner_id=? AND snapshot_expires_at>?').bind(match[1],user.id,Date.now()).first<{snapshot:string|null}>():null;let snapshot:Record<string,unknown>|null=null;try{snapshot=JSON.parse(historical?.payload||live?.snapshot||'null')}catch{snapshot=null}priorEffective=effectiveFields(previous,snapshot,await readOverrides(env.DB,match[1],user.id))}
   const changes:Partial<Record<EditableField,string|number|null>>={};if(priorEffective&&hasOverrides)for(const field of editableFields)if(f[field]!==priorEffective[field])changes[field]=f[field];
   const identityKeys:readonly ('number'|'date'|'origin'|'destination')[]=hasOverrides?['number','date']:['number','date','origin','destination'];const identityUnchanged=!!priorEffective&&identityKeys.every(k=>priorEffective![k]===f[k]);if(!identityUnchanged&&await env.DB.prepare('SELECT flight_id FROM historical_provider_snapshots WHERE flight_id=?').bind(match[1]).first())return json({error:'Saved historical flight identity cannot be changed. Delete the flight and add a new one.'},409);const supplied=Object.hasOwn(body,'manual_actual_departure')||Object.hasOwn(body,'manual_actual_arrival');let manual:{departure:string|null;arrival:string|null}|null=null;if(supplied){let snapshot:Record<string,unknown>|null=null;if(identityUnchanged){const historical=await env.DB.prepare('SELECT payload FROM historical_provider_snapshots WHERE flight_id=?').bind(match[1]).first<{payload:string}>();const live=historical?null:await env.DB.prepare('SELECT snapshot FROM tracking_jobs WHERE flight_id=? AND owner_id=? AND snapshot_expires_at>?').bind(match[1],user.id,Date.now()).first<{snapshot:string|null}>();try{snapshot=JSON.parse(historical?.payload||live?.snapshot||'null')}catch{snapshot=null}}const existingTimes=await env.DB.prepare('SELECT actual_departure,actual_arrival FROM flight_manual_times WHERE flight_id=?').bind(match[1]).first<{actual_departure:string|null;actual_arrival:string|null}>().catch(()=>null);if(!Object.hasOwn(body,'manual_actual_departure'))body.manual_actual_departure=existingTimes?.actual_departure??null;if(!Object.hasOwn(body,'manual_actual_arrival'))body.manual_actual_arrival=existingTimes?.actual_arrival??null;const departure=manualTime(body.manual_actual_departure),arrival=manualTime(body.manual_actual_arrival),unchanged=identityUnchanged&&departure===(existingTimes?.actual_departure??null)&&arrival===(existingTimes?.actual_arrival??null)&&f.departure_delay===previous?.departure_delay&&f.arrival_delay===previous?.arrival_delay;manual=unchanged?{departure,arrival}:validateManualTimes(body,snapshot,f);if(!identityUnchanged&&(departure||arrival))throw Error('Enter actual times again after changing flight identity.');const available=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='flight_manual_times'").first();if(!available&&(manual.departure||manual.arrival))throw Error('Enter actual times after the local database is updated.')}const value=(field:EditableField)=>hasOverrides&&!Object.hasOwn(changes,field)?previous?.[field]??(field==='operational'?'unknown':['airline','origin','destination'].includes(field)?'':null):f[field];
   const statement=env.DB.prepare("UPDATE flights SET number=?,date=?,airline=?,origin=?,destination=?,operational=?,departure_delay=?,arrival_delay=?,notes=?,updated_at=? WHERE id=? AND owner_id=? AND updated_at=? AND NOT EXISTS (SELECT 1 FROM flights WHERE owner_id=? AND id<>? AND number=? AND date=? AND origin=? AND destination=? AND origin<>'' AND destination<>'')").bind(f.number,f.date,value('airline'),value('origin'),value('destination'),value('operational'),value('departure_delay'),value('arrival_delay'),f.notes,new Date().toISOString(),match[1],user.id,previous?.updated_at,user.id,match[1],f.number,f.date,f.origin,f.destination);
   const duplicate=await env.DB.prepare("SELECT id FROM flights WHERE owner_id=? AND id<>? AND number=? AND date=? AND origin=? AND destination=? AND origin<>'' AND destination<>''").bind(user.id,match[1],f.number,f.date,f.origin,f.destination).first();if(!previous||duplicate)return json({error:'Flight not found or duplicates an existing route.'},409);
   const updates=hasOverrides?changeStatements(env.DB,match[1],user.id,changes,{updatedAt:previous.updated_at,number:f.number,date:f.date,origin:f.origin,destination:f.destination}):[];
   const timeUpdates:D1PreparedStatement[]=[];for(const [field,key,clearKey] of [['actual_departure','manual_actual_departure','clear_actual_departure'],['actual_arrival','manual_actual_arrival','clear_actual_arrival']] as const){if(body[clearKey]!==undefined&&typeof body[clearKey]!=='boolean')throw Error('Enter a valid timestamp choice.');if(body[clearKey]===true){if(!Object.hasOwn(body,key))throw Error('Enter an empty actual time to clear it.');if(!hasOverrides)throw Error('Enter actual times after the local database is updated.');if(manualTime(body[key])!==null)throw Error('Enter an empty actual time to clear it.');timeUpdates.push(env.DB.prepare("INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT ?,?,'cleared','null' WHERE EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=? AND updated_at=? AND NOT EXISTS (SELECT 1 FROM flights d WHERE d.owner_id=? AND d.id<>? AND d.number=? AND d.date=? AND d.origin=? AND d.destination=? AND d.origin<>'' AND d.destination<>'')) ON CONFLICT(flight_id,field) DO UPDATE SET kind='cleared',value_json='null'").bind(match[1],field,match[1],user.id,previous.updated_at,user.id,match[1],f.number,f.date,f.origin,f.destination))}else if(hasOverrides&&Object.hasOwn(body,key)&&manualTime(body[key])!==null){timeUpdates.push(env.DB.prepare("DELETE FROM flight_field_overrides WHERE flight_id=? AND field=? AND kind='cleared' AND EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=? AND updated_at=? AND NOT EXISTS (SELECT 1 FROM flights d WHERE d.owner_id=? AND d.id<>? AND d.number=? AND d.date=? AND d.origin=? AND d.destination=? AND d.origin<>'' AND d.destination<>''))").bind(match[1],field,match[1],user.id,previous.updated_at,user.id,match[1],f.number,f.date,f.origin,f.destination))}}
   if(!await preserveAchievements(request,env,user.id))return json({error:'Achievement synchronization unavailable. Please try again.'},503);const related:D1PreparedStatement[]=[];
   const gate="EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=? AND updated_at=? AND NOT EXISTS (SELECT 1 FROM flights d WHERE d.owner_id=? AND d.id<>? AND d.number=? AND d.date=? AND d.origin=? AND d.destination=? AND d.origin<>'' AND d.destination<>''))";
   const gateValues=[match[1],user.id,previous.updated_at,user.id,match[1],f.number,f.date,f.origin,f.destination];
   const manualTable=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='flight_manual_times'").first();
   if(manualTable){if(!identityUnchanged||(manual&&!manual.departure&&!manual.arrival))related.push(env.DB.prepare(`DELETE FROM flight_manual_times WHERE flight_id=? AND ${gate}`).bind(match[1],...gateValues));else if(manual)related.push(env.DB.prepare(`INSERT INTO flight_manual_times SELECT ?,?,? WHERE ${gate} ON CONFLICT(flight_id) DO UPDATE SET actual_departure=excluded.actual_departure,actual_arrival=excluded.actual_arrival`).bind(match[1],manual.departure,manual.arrival,...gateValues));}
   if(!identityUnchanged){for(const table of ['provider_instance_claims','tracking_jobs','historical_provider_snapshots','historical_instance_claims']){const owned=table==='provider_instance_claims'||table==='tracking_jobs';related.push(env.DB.prepare(`DELETE FROM ${table} WHERE flight_id=? ${owned?'AND owner_id=?':''} AND ${gate}`).bind(match[1],...(owned?[user.id]:[]),...gateValues));}}
   if(!identityUnchanged&&await historyTableExists(env.DB))related.push(env.DB.prepare(`DELETE FROM flightaware_history WHERE flight_id=? AND ${gate}`).bind(match[1],...gateValues));
   const results=await env.DB.batch([...updates,...timeUpdates,...related,statement]);if(!results[results.length-1].meta.changes)return json({error:'Flight not found or duplicates an existing route.'},409);await syncFlightAchievements(request,env,user.id).catch(e=>console.error('Achievement sync failed',e));return json({ok:true})}
  return json({error:'Not found.'},404);
 }catch(e){return json({error:e instanceof SyntaxError?'Invalid JSON.':e instanceof Error&&e.message.startsWith('Enter')?e.message:'Request could not be completed.'},400)}
}

async function preserveAchievements(
  request:Request,
  env:Env,
  userId:string,
  baselineOnly=false
):Promise<boolean>{
  try{
    if(baselineOnly){
      const pending=await env.DB.prepare(`
        SELECT user_id
        FROM achievement_legacy_accounts
        WHERE user_id=? AND migrated_at IS NULL
      `).bind(userId).first();

      if(!pending)return true;
    }

    await syncFlightAchievements(request,env,userId);
    return true;
  }catch{
    console.error('Achievement preservation unavailable.');
    return false;
  }
}

async function syncFlightAchievements(
  request: Request,
  env: Env,
  userId: string
) {
  const response = await env.ASSETS.fetch(
    new Request(new URL('/airports.json', request.url))
  );

  if (!response.ok)
    throw new Error('Airport dataset unavailable.');

  const airports = await response.json() as Record<string, AirportInfo>;

  await syncAchievementUnlocks(
    env.DB,userId,airports,new Date(),sharedAllowed(env)
  );
}

export default {async fetch(request:Request,env:Env):Promise<Response>{return secureResponse(await handleRequest(request,env),request)},async scheduled(_event:ScheduledController,env:Env,ctx:ExecutionContext){ctx.waitUntil(runScheduled(env))}};
