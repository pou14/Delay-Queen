import {historyTableExists,historyWrite,terminalHistory} from './flightaware-history';
import {effectiveOverrideSql} from './field-overrides';
import {recordMonitoringEvent,pruneMonitoringHistory} from './monitoring-history';
import {syncAffectedAchievements,initializeAchievementBaseline} from './achievement-sync';
import {overrideTableExists} from './field-overrides';
import {arrivalGrace,monitoringArrival} from '../src/smart-flight';
import {estimateTableExists,retainEstimate} from './retained-delay';
/// <reference types="@cloudflare/workers-types" />
import type {Env,User} from './auth';
import {FlightAwareProvider,MockFlightProvider,type FlightMatch} from './provider';
import {historicalLookup,historicalWindow} from './historical';
import {external,legacyPeriod,type Period} from './budget';
import {manualRateGuard,manualRateBindings,manualRetryAfter,ManualRateLimitError} from './manual-rate';
import {quotaWarning} from './provider-warning';
import {flightAwarePeriod,observed,reconcileFlightAware,usageLookback} from './reconcile';

const minute=60_000, hour=60*minute, day=24*hour;
const month=(now:number)=>new Date(now).toISOString().slice(0,7);
const clamp=(v:string|undefined,max:number)=>{if(!v?.trim()||!/^\d+$/.test(v))return 0;const n=Number(v);return Number.isSafeInteger(n)?Math.min(max,n):0};
const flightExternal=(v:string|undefined)=>v?.trim()?external(v):null;
export const sharedAllowed=(env:Env)=>env.FLIGHTAWARE_SHARED_APPROVED==='true'&&env.FLIGHTAWARE_HISTORY_APPROVED==='true';
export const liveAllowed=(env:Env,u:Pick<User,'role'|'email'>)=>env.FLIGHT_PROVIDER==='flightaware'&&env.FLIGHTAWARE_ENABLED==='true'&&env.FLIGHTAWARE_LICENSE_CONFIRMED==='true'&&!!env.FLIGHTAWARE_API_KEY&&!!env.FLIGHTAWARE_LICENSEE_EMAIL&&env.FLIGHTAWARE_LICENSEE_EMAIL.trim().toLowerCase()===env.ADMIN_GOOGLE_EMAIL?.trim().toLowerCase()&&((u.role==='admin'&&u.email.toLowerCase()===env.FLIGHTAWARE_LICENSEE_EMAIL.trim().toLowerCase())||(u.role==='member'&&sharedAllowed(env)));
// Provider reports lag by around ten minutes. Keep a 30-minute overlap and
// count the greater of the local ledger and provider report plus recent attempts.
// The prior-period overlap is never assumed to be included in a new report.
const flightAccounting=`WITH args AS (
 SELECT ? AS start_at,? AS end_at,? AS now_at,? AS period_start,? AS period_end,? AS external_requests,? AS external_micros,? AS report_start
), observation AS (
 SELECT o.* FROM provider_usage_observations o,args a WHERE o.provider='flightaware' AND o.period_start=a.period_start AND o.period_end=a.period_end AND o.valid_until>a.now_at
), local_usage AS (
 SELECT COUNT(*) requests,COALESCE(SUM(reserved_microusd),0) micros FROM api_reservations,args WHERE attempted_at>=start_at AND attempted_at<end_at
), pending AS (
 SELECT COUNT(*) requests,COALESCE(SUM(reserved_microusd),0) micros FROM api_reservations,args
 WHERE attempted_at>=start_at AND attempted_at<end_at AND (
 attempted_at<report_start OR attempted_at>=COALESCE((SELECT observed_at-1800000 FROM observation),start_at))
), accounting AS (
 SELECT MAX(l.requests+a.external_requests,COALESCE(o.requests,0)+p.requests) requests,
 MAX(l.micros+a.external_micros,COALESCE(o.units_or_micros,0)+p.micros) micros
 FROM local_usage l,pending p,args a LEFT JOIN observation o ON 1=1
)`;
function flightAccountingBindings(p:Period,now:number,externalRequests:number,externalMicros:number,extraLookback:number){
 return [p.start-30*minute-extraLookback,p.end,now,p.start,p.end,externalRequests,externalMicros,p.start-extraLookback] as const;
}
export async function reserveRequest(db:D1Database,ownerId:string,now:number,requestLimit:number,costLimitCents:number,p:Period=legacyPeriod(now),externalRequests=0,externalMicros=0,kind='search',requireObservation=false,flightLimit=800,extraLookback=0){
 const row=await db.prepare(flightAccounting+`
 INSERT INTO api_reservations (id,owner_id,month,reserved_microusd,reserved_result_sets,attempted_at,request_kind)
 SELECT ?,?,?,5000,1,?,? FROM accounting WHERE requests<? AND micros+5000<=?
 AND (SELECT COUNT(*) FROM api_reservations,args WHERE attempted_at>=start_at AND attempted_at<end_at)<?
 AND (?=0 OR EXISTS (SELECT 1 FROM observation))
 AND (SELECT COUNT(*) FROM api_reservations WHERE attempted_at>? AND attempted_at<=?)+(SELECT COUNT(*) FROM provider_free_requests WHERE provider='flightaware' AND attempted_at>? AND attempted_at<=?)<10
 AND NOT EXISTS (SELECT 1 FROM provider_controls WHERE provider='flightaware' AND disabled=1) ${manualRateGuard} RETURNING id`)
 .bind(...flightAccountingBindings(p,now,externalRequests,externalMicros,extraLookback),crypto.randomUUID(),ownerId,month(now),now,kind,Math.min(800,requestLimit),Math.min(400,costLimitCents)*10000,Math.min(800,flightLimit),requireObservation?1:0,now-minute,now,now-minute,now,...manualRateBindings(ownerId,now,kind==='search'||kind==='refresh')).first<{id:string}>();return !!row;
}
export async function usage(db:D1Database,env:Env,now=Date.now()){
 const lookback=usageLookback(env),p=flightAwarePeriod(env,now), observation=p?await observed(db,'flightaware',p,now):null, extRequests=flightExternal(env.FLIGHTAWARE_EXTERNAL_REQUESTS),extMicros=flightExternal(env.FLIGHTAWARE_EXTERNAL_MICROUSD),start=p&&Number.isFinite(lookback)?p.start-30*minute-lookback:0,end=p?.end??0;
 const row=await db.prepare("SELECT COUNT(*) AS requests,COALESCE(SUM(reserved_microusd),0) AS micros,COALESCE(SUM(reserved_result_sets),0) AS result_sets,MAX(attempted_at) AS last_request,COALESCE(SUM(CASE WHEN request_kind='monitoring' THEN 1 ELSE 0 END),0) AS automatic FROM api_reservations WHERE attempted_at>=? AND attempted_at<?").bind(start,end).first<{requests:number;micros:number;result_sets:number;last_request:number|null;automatic:number}>();
 const free=await db.prepare("SELECT COUNT(*) AS n FROM provider_free_requests WHERE provider='flightaware' AND attempted_at>=? AND attempted_at<?").bind(start,end).first<{n:number}>();
 const hits=await db.prepare("SELECT COUNT(*) AS count FROM provider_cache_events WHERE provider='flightaware' AND hit_at>=? AND hit_at<?").bind(start,end).first<{count:number}>();
 const users=await db.prepare("SELECT r.owner_id,COALESCE(u.email,r.owner_id) label,COUNT(*) requests,SUM(CASE WHEN r.request_kind IN ('search','refresh') THEN 1 ELSE 0 END) manual_requests,SUM(CASE WHEN r.request_kind='monitoring' THEN 1 ELSE 0 END) automatic_requests FROM api_reservations r LEFT JOIN users u ON u.id=r.owner_id WHERE r.attempted_at>=? AND r.attempted_at<? GROUP BY r.owner_id,u.email").bind(p?start:0,p?end:now+1).all<{owner_id:string;label:string;requests:number;manual_requests:number;automatic_requests:number}>();const recorded=await db.prepare('SELECT COUNT(*) requests,COALESCE(SUM(reserved_microusd),0) micros FROM api_reservations').first<{requests:number;micros:number}>();
 const account=p&&Number.isFinite(lookback)?await db.prepare(flightAccounting+' SELECT requests,micros FROM accounting').bind(...flightAccountingBindings(p,now,extRequests??0,extMicros??0,lookback)).first<{requests:number;micros:number}>():null;
 const limit=clamp(env.FLIGHTAWARE_MONTHLY_REQUEST_LIMIT,800),control=await db.prepare("SELECT disabled FROM provider_controls WHERE provider='flightaware'").first<{disabled:number}>(),requests=account?.requests??0,micros=account?.micros??0,ceiling=clamp(env.FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS,400)*10000;
 const flightLimit=clamp(env.FLIGHTAWARE_FLIGHT_REQUEST_LIMIT,800);
 let reportDetails:Record<string,unknown>={};try{reportDetails=JSON.parse(observation?.details??'{}')??{}}catch{/* Older observations have no breakdown. */}
 const reportedFree=reportDetails.breakdown_verified===1&&typeof reportDetails.excluded_free_calls==='number'?reportDetails.excluded_free_calls:null;
 const reportedTotal=typeof reportDetails.total_calls==='number'?reportDetails.total_calls:null;
 const configured=!!p&&Number.isFinite(lookback)&&!!observation&&env.FLIGHTAWARE_RECONCILIATION_ENABLED==='true'&&extRequests!==null&&extMicros!==null&&env.FLIGHTAWARE_PRICE_VERIFIED==='true'&&limit>0&&flightLimit>0&&ceiling>=5000;
 const remaining=configured?Math.max(0,Math.min(limit-requests,flightLimit-(row?.requests??0),Math.floor((ceiling-micros)/5000))):0;
 const monitoringReason=env.AUTOMATIC_MONITORING_ENABLED!=='true'?'automatic_disabled':env.FLIGHT_PROVIDER!=='flightaware'?'provider_not_live':control?.disabled?'kill_switch':!liveAllowed(env,{role:'admin',email:env.ADMIN_GOOGLE_EMAIL??''})?'provider_unavailable':!configured?'budget_unverified':remaining===0?'budget_exhausted':'ready';
 return {period_start:p?.start??null,external_requests:extRequests,external_dollars:extMicros===null?null:extMicros/1_000_000,local_requests:row?.requests??0,reported_requests:reportedFree!==null?observation?.requests??null:null,reported_free_calls:reportedFree,reported_total_calls:reportedTotal,reported_discounted_dollars:typeof reportDetails.discounted_cost==='number'?reportDetails.discounted_cost:null,breakdown_verified:reportedFree!==null,reported_dollars:observation?observation.units_or_micros/1_000_000:null,consumption_ratio:configured?Math.max(requests/limit,micros/ceiling,(row?.requests??0)/flightLimit):null,recorded_requests:recorded?.requests??0,recorded_dollars:(recorded?.micros??0)/1_000_000,warning_level:configured?quotaWarning(Math.max(requests/limit,micros/ceiling,(row?.requests??0)/flightLimit)):0,monitoring_reason:monitoringReason,usage_checks:free?.n??0,reconciliation_at:observation?.observed_at??null,reconciliation_status:observation?'verified':'usage check required',kill_switch:!!control?.disabled,month:p?new Date(p.start).toISOString().slice(0,10):'unconfigured',period_end:p?.end??null,period_configured:configured,requests,remaining,reserved_dollars:micros/1_000_000,reserved_result_sets:row?.result_sets??0,cache_hits:hits?.count??0,last_request:row?.last_request??null,automatic:row?.automatic??0,users:users.results,monitoring:monitoringReason==='ready'?'enabled':'paused',cost_ceiling_dollars:ceiling/1_000_000,request_limit:limit,flight_request_limit:flightLimit};
}

// Refresh expired usage verification before an authorized manual lookup.
// Share the same lock and cooldown used by scheduled reconciliation.
export async function ensureFreshFlightAwareUsage(
  env: Env,
  p: Period,
  now: number
) {
  if (await observed(env.DB, 'flightaware', p, now)) return;

  const key = 'flightaware:usage-reconciliation';
  const token = crypto.randomUUID();

  const claim = await env.DB.prepare(
    `INSERT INTO provider_locks VALUES (?,?,?)
     ON CONFLICT(cache_key) DO UPDATE SET
       claim=excluded.claim,
       expires_at=excluded.expires_at
     WHERE provider_locks.expires_at<?
     RETURNING claim`
  ).bind(key, token, now + 30000, now).first();

  if (!claim) {
    if (await observed(env.DB, 'flightaware', p, now)) return;
    throw Error('FlightAware usage service unavailable.');
  }

  try {
    // Another request may have reconciled before we obtained the lock.
    if (await observed(env.DB, 'flightaware', p, now)) return;

    const attempt = await env.DB.prepare(
      `SELECT MAX(attempted_at) AS last
       FROM provider_free_requests
       WHERE provider='flightaware' AND attempted_at<=?`
    ).bind(now).first<{last:number|null}>();

    // Avoid repeatedly contacting an unavailable usage endpoint.
    if (attempt?.last != null && now - attempt.last < hour) {
      throw Error('FlightAware usage service unavailable.');
    }

    try {
      await reconcileFlightAware(env, now);
    } catch {
      throw Error('FlightAware usage service unavailable.');
    }

    if (!await observed(env.DB, 'flightaware', p, now)) {
      throw Error('FlightAware usage service unavailable.');
    }
  } finally {
    await env.DB.prepare(
      'DELETE FROM provider_locks WHERE cache_key=? AND claim=?'
    ).bind(key, token).run();
  }
}

export type Lookup={matches:FlightMatch[];message:string;source:'mock'|'flightaware'|'aerodatabox';checked_at:number;cache_key?:string;cached?:boolean};
export async function lookup(env:Env,u:Pick<User,'id'|'role'|'email'>,number:string,date:string,now=Date.now(),allowHistorical=true,kind='search'):Promise<Lookup>{
 if(allowHistorical&&historicalWindow(date,now)&&env.AERODATABOX_ENABLED==='true')return historicalLookup(env,u,number,date,now);
 if(env.FLIGHT_PROVIDER!=='flightaware')return {matches:await new MockFlightProvider().search(number,date),source:'mock',checked_at:now,message:'Fictional mock results; no live flight data.'};
 if(allowHistorical&&historicalWindow(date,now))return historicalLookup(env,u,number,date,now);
 if(!liveAllowed(env,u))throw Error('Live lookup is disabled or restricted to the authorized licensee.');const control=await env.DB.prepare("SELECT disabled FROM provider_controls WHERE provider='flightaware'").first<{disabled:number}>();if(control?.disabled)throw Error('FlightAware requests are disabled by the emergency switch.');
 const offset=(Date.parse(date+'T12:00:00Z')-now)/day;if(offset>3)return {matches:[],source:'flightaware',checked_at:now,message:'This future flight is not yet available for lookup.'};if(offset< -8)return {matches:[],source:'flightaware',checked_at:now,message:'This date is outside the ordinary lookup window. Enter the flight manually or try again closer to departure.'};
 const cacheOwner=sharedAllowed(env)?'shared':u.id,key=`${cacheOwner}:${number}:${date}`,cache=await env.DB.prepare('SELECT payload,received_at FROM provider_cache WHERE cache_key=? AND owner_id=? AND expires_at>?').bind(key,cacheOwner,now).first<{payload:string;received_at:number}>();
 if(cache){await env.DB.prepare("INSERT INTO provider_cache_events VALUES ('flightaware',?,?)").bind(u.id,now).run();return {matches:JSON.parse(cache.payload) as FlightMatch[],source:'flightaware',cached:true,checked_at:cache.received_at,cache_key:key,message:(JSON.parse(cache.payload) as FlightMatch[]).length?'FlightAware cached results. Confirm the correct flight; results may be incomplete.':'No matching flight found on the first page. Try manual entry.'}}
 const claim=crypto.randomUUID();const lock=await env.DB.prepare('INSERT INTO provider_locks VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET claim=excluded.claim,expires_at=excluded.expires_at WHERE provider_locks.expires_at<? RETURNING claim').bind(key,claim,now+30_000,now).first();if(!lock)throw Error('A lookup for this flight is already in progress. Try again shortly.');
 try{
  const cached=await env.DB.prepare('SELECT payload,received_at FROM provider_cache WHERE cache_key=? AND owner_id=? AND expires_at>?').bind(key,cacheOwner,now).first<{payload:string;received_at:number}>();if(cached){await env.DB.prepare("INSERT INTO provider_cache_events VALUES ('flightaware',?,?)").bind(u.id,now).run();return {matches:JSON.parse(cached.payload) as FlightMatch[],source:'flightaware',cached:true,checked_at:cached.received_at,cache_key:key,message:(JSON.parse(cached.payload) as FlightMatch[]).length?'FlightAware cached results.':'No matching flight found on the first page. Try manual entry.'}};
  const p=flightAwarePeriod(env,now),lookback=usageLookback(env),extRequests=flightExternal(env.FLIGHTAWARE_EXTERNAL_REQUESTS),extMicros=flightExternal(env.FLIGHTAWARE_EXTERNAL_MICROUSD);if(!p||!Number.isFinite(lookback)||extRequests===null||extMicros===null||env.FLIGHTAWARE_PRICE_VERIFIED!=='true'||env.FLIGHTAWARE_RECONCILIATION_ENABLED!=='true')throw Error('FlightAware budget period or verified price is not configured. Manual entry is available.');
  if (
    (env.FLIGHTAWARE_ON_DEMAND_RECONCILIATION_ENABLED === undefined || env.FLIGHTAWARE_ON_DEMAND_RECONCILIATION_ENABLED === 'true')
    && (kind === 'search' || kind === 'refresh')
    && clamp(env.FLIGHTAWARE_MONTHLY_REQUEST_LIMIT,800) > 0
    && clamp(env.FLIGHTAWARE_FLIGHT_REQUEST_LIMIT,800) > 0
    && clamp(env.FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS,400) > 0
  ) {
    if (!await observed(env.DB,'flightaware',p,now)) {
      const retry = await manualRetryAfter(env.DB,u.id,now);
      if (retry) throw new ManualRateLimitError(retry);

      await ensureFreshFlightAwareUsage(env,p,now);
    }
  }
  if(!await reserveRequest(env.DB,u.id,now,clamp(env.FLIGHTAWARE_MONTHLY_REQUEST_LIMIT,800),clamp(env.FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS,400),p,extRequests,extMicros,kind,true,clamp(env.FLIGHTAWARE_FLIGHT_REQUEST_LIMIT,800),lookback)){const retry=kind==='search'||kind==='refresh'?await manualRetryAfter(env.DB,u.id,now):0;if(retry)throw new ManualRateLimitError(retry);throw Error('FlightAware allowance or rate limit reached. Manual entry is available.')}
  const matches=await new FlightAwareProvider(env.FLIGHTAWARE_API_KEY!).search(number,date);const received=Date.now();await env.DB.prepare('INSERT INTO provider_cache VALUES (?,?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload,received_at=excluded.received_at,expires_at=excluded.expires_at').bind(key,cacheOwner,JSON.stringify(matches),received,received+hour).run();return {matches,source:'flightaware',checked_at:received,cache_key:key,message:matches.length?'FlightAware results; confirm the correct flight. One result page was requested.':'No matching flight found on the first page. Try manual entry.'};
 }finally{await env.DB.prepare('DELETE FROM provider_locks WHERE cache_key=? AND claim=?').bind(key,claim).run()}
}
// Bound follow-up to 48 hours after scheduled departure and 12 hours after expected arrival.
export function monitoringDeadline(scheduled:string|null,arrival:string|null){const start=scheduled?Date.parse(scheduled):NaN,end=arrival?Date.parse(arrival):NaN;return Number.isFinite(start)?Math.min(start+48*hour,Number.isFinite(end)?end+12*hour:Infinity):null}
export function finalized(operational:string,_actualArrival?:string|null){return ['landed','cancelled','diverted'].includes(operational)}
// Use the original departure, not a moving delay estimate, to open monitoring.
export function monitoringStart(date:string,scheduled?:string|null){const start=scheduled?Date.parse(scheduled):NaN;return (Number.isFinite(start)?start:Date.parse(date+'T00:00:00Z'))-3*day}
export function gateArrivalFollowup(now:number,match:FlightMatch,alreadyLanded=false){
 if(alreadyLanded||match.operational!=='landed'||match.actual_arrival||match.arrival_delay!==null)return null;
 const next=now+hour,arrival=monitoringArrival(match),deadline=monitoringDeadline(match.scheduled_departure??null,arrival);
 return (deadline!==null&&next>=deadline)||(arrival&&next>Date.parse(arrival)+arrivalGrace)?null:next;
}
export function nextCheck(now:number,scheduled:string|null,arrival:string|null,operational:string,failures=0,actualArrival?:string|null,estimatedDeparture?:string|null){
 if(finalized(operational,actualArrival))return null;
 const deadline=monitoringDeadline(scheduled,arrival);if(deadline!==null&&now>=deadline)return null;
 const endTime=arrival?Date.parse(arrival):NaN,graceEnd=Number.isFinite(endTime)?endTime+arrivalGrace:Infinity;
 if(now>=graceEnd)return null;
 const originalStart=scheduled?Date.parse(scheduled):NaN;
 if(Number.isFinite(originalStart)&&now<originalStart-3*day&&!['departed','in_flight'].includes(operational))return originalStart-3*day;
 if(failures){const retry=Math.min(graceEnd,now+Math.min(6*hour,15*minute*2**Math.min(failures-1,5)));return deadline!==null&&retry>=deadline?null:retry}
 const original=scheduled?Date.parse(scheduled):NaN,estimate=estimatedDeparture?Date.parse(estimatedDeparture):NaN,start=Number.isFinite(estimate)?estimate:original,end=arrival?Date.parse(arrival):NaN;
 let next:number;
 if(operational==='in_flight'||operational==='departed')next=Math.min(now+3*hour,Number.isFinite(end)&&end+30*minute>now+minute?end+30*minute:Infinity);
 else if(!Number.isFinite(start))next=now+6*hour;
 else {const points=[start-24*hour,start-3*hour,start-hour,start+15*minute].filter(point=>point>now+minute);next=points.length?points[0]:now+30*minute;if(Number.isFinite(original)&&now>=original&&operational!=='landed')next=Math.min(next,now+30*minute)}
 next=Math.min(next,graceEnd);
 return deadline!==null&&next>=deadline?null:next;
}
export async function purgeExpired(db:D1Database,now=Date.now()){await db.batch([db.prepare('DELETE FROM provider_instance_claims WHERE flight_id IN (SELECT flight_id FROM tracking_jobs WHERE instance_expires_at<=?)').bind(now),db.prepare('DELETE FROM provider_cache WHERE expires_at<=?').bind(now),db.prepare('DELETE FROM provider_locks WHERE expires_at<=?').bind(now),db.prepare('UPDATE tracking_jobs SET snapshot=NULL,snapshot_expires_at=NULL WHERE snapshot_expires_at<=?').bind(now),db.prepare("UPDATE tracking_jobs SET instance_id=NULL,instance_expires_at=NULL,snapshot=NULL,snapshot_expires_at=NULL,next_check_at=NULL,monitoring_state='unavailable' WHERE instance_expires_at<=?").bind(now)])}
type Job={flight_id:string;owner_id:string;provider:string;instance_id:string|null;failures:number;number:string;date:string;operational:string;email:string;role:User['role']};
export async function checkFlight(env:Env,job:Job,now=Date.now(),manual=false,actor?:Pick<User,'id'|'role'|'email'>){
 const token=crypto.randomUUID();const claim=await env.DB.prepare(`UPDATE tracking_jobs SET claim=?,claim_until=?,last_attempt_at=? WHERE flight_id=? AND (claim_until IS NULL OR claim_until<?) AND (?=0 OR last_attempt_at IS NULL OR last_attempt_at<=?) AND (?=1 OR next_check_at<=?) RETURNING flight_id`).bind(token,now+30000,now,job.flight_id,now,manual?1:0,now-15*minute,manual?1:0,now).first();if(!claim)throw Error(manual?'A check is in progress or the refresh cooldown has not elapsed.':'Check already claimed.');
 try{
  if(job.provider!==(env.FLIGHT_PROVIDER==='flightaware'?'flightaware':'mock'))throw Error('Provider configuration changed.');
  if(job.provider==='flightaware'&&now-Date.parse(job.date+'T12:00:00Z')>8*day){await env.DB.prepare("UPDATE tracking_jobs SET monitoring_state='unavailable',next_check_at=NULL,claim=NULL,claim_until=NULL WHERE flight_id=? AND claim=?").bind(job.flight_id,token).run();await recordMonitoringEvent(env.DB,job.flight_id,now,manual,'window_ended');return {message:'This flight is outside the monitoring window. Use historical search or manual entry.'}}
  const stored=await env.DB.prepare('SELECT snapshot FROM tracking_jobs WHERE flight_id=? AND claim=?').bind(job.flight_id,token).first<{snapshot:string|null}>();let previous:FlightMatch|null=null;try{previous=stored?.snapshot?JSON.parse(stored.snapshot) as FlightMatch:null}catch{/* Invalid snapshots cannot establish a deadline. */}
  const opens=monitoringStart(job.date,previous?.scheduled_departure);
  if(!manual&&now<opens&&!['departed','in_flight'].includes(previous?.operational??job.operational)){await env.DB.prepare("UPDATE tracking_jobs SET monitoring_state='awaiting',next_check_at=?,claim=NULL,claim_until=NULL WHERE flight_id=? AND claim=?").bind(opens,job.flight_id,token).run();return {message:'Monitoring has not started yet.'}}
  const deadline=previous?monitoringDeadline(previous.scheduled_departure??null,monitoringArrival(previous)):null;if(!manual&&deadline!==null&&now>=deadline){await env.DB.prepare("UPDATE tracking_jobs SET monitoring_state='unavailable',next_check_at=NULL,claim=NULL,claim_until=NULL WHERE flight_id=? AND claim=?").bind(job.flight_id,token).run();await recordMonitoringEvent(env.DB,job.flight_id,now,manual,'window_ended');return {message:'Monitoring window ended; manual entry remains available.'}}
  const result=await lookup(env,actor??{id:job.owner_id,role:job.role,email:job.email},job.number,job.date,now,false,manual?'refresh':'monitoring');
  const matches=job.instance_id?result.matches.filter(x=>x.instance_id===job.instance_id):result.matches;
  // A first page cannot prove an unconfirmed live flight is unique. Stop and ask for selection.
  if(job.provider==='flightaware'&&!job.instance_id&&matches.length){await env.DB.prepare("UPDATE tracking_jobs SET monitoring_state='needs_confirmation',next_check_at=NULL,last_checked_at=?,claim=NULL,claim_until=NULL WHERE flight_id=? AND claim=?").bind(result.checked_at,job.flight_id,token).run();await recordMonitoringEvent(env.DB,job.flight_id,now,manual,'needs_confirmation');return {message:'Flight information is available. Search and confirm the correct flight.'}}
  // Ambiguous results never update a saved flight automatically.
  if(matches.length!==1){await env.DB.prepare("UPDATE tracking_jobs SET monitoring_state='unavailable',next_check_at=?,last_checked_at=?,claim=NULL,claim_until=NULL WHERE flight_id=? AND claim=?").bind(previous?.operational==='landed'||job.operational==='landed'?null:previous?nextCheck(now,previous.scheduled_departure??null,monitoringArrival(previous),'unknown',6):now+6*hour,result.checked_at,job.flight_id,token).run();await recordMonitoringEvent(env.DB,job.flight_id,now,manual,'no_unique_match');return {message:matches.length?'Multiple matches found; select the correct flight in search.':'No matching flight information is available yet.'}}
  const match=matches[0];const next=gateArrivalFollowup(now,match,previous?.operational==='landed'||job.operational==='landed')??nextCheck(now,match.scheduled_departure??null,monitoringArrival(match),match.operational,0,match.actual_arrival,match.estimated_departure);const state=next===null?(finalized(match.operational,match.actual_arrival)?'complete':'unavailable'):'active';
  const affectedOwners=new Set<string>([job.owner_id]);const fieldStates=await overrideTableExists(env.DB);
  const update=env.DB.prepare('UPDATE tracking_jobs SET snapshot=?,snapshot_expires_at=?,last_checked_at=?,next_check_at=?,monitoring_state=?,failures=0,claim=NULL,claim_until=NULL WHERE flight_id=? AND claim=?').bind(JSON.stringify(match),now+day,result.checked_at,next,state,job.flight_id,token);
  if(job.provider==='flightaware'&&sharedAllowed(env)&&finalized(match.operational,match.actual_arrival)){await initializeAchievementBaseline(env,job.owner_id,now);const persist=env.DB.prepare(`UPDATE flights SET ${fieldStates?`airline=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('airline')}) THEN airline ELSE ? END,origin=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('origin')}) THEN origin ELSE ? END,destination=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('destination')}) THEN destination ELSE ? END,operational=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('operational')}) THEN operational ELSE ? END,departure_delay=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('departure_delay')}) THEN departure_delay ELSE ? END,arrival_delay=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('arrival_delay')}) THEN arrival_delay ELSE ? END`:`airline=CASE WHEN airline='' THEN ? ELSE airline END,origin=CASE WHEN origin='' THEN ? ELSE origin END,destination=CASE WHEN destination='' THEN ? ELSE destination END,operational=?,departure_delay=COALESCE(departure_delay,?),arrival_delay=COALESCE(arrival_delay,?)` },updated_at=? WHERE id=? AND EXISTS (SELECT 1 FROM tracking_jobs WHERE flight_id=? AND claim=?)`).bind(match.airline,match.origin,match.destination,match.operational,match.departure_delay,match.arrival_delay,new Date(now).toISOString(),job.flight_id,job.flight_id,token);const provenance=env.DB.prepare("INSERT INTO flight_provenance SELECT ?, 'flightaware', ? WHERE EXISTS (SELECT 1 FROM tracking_jobs WHERE flight_id=? AND claim=?) ON CONFLICT(flight_id) DO UPDATE SET source=excluded.source,recorded_at=excluded.recorded_at").bind(job.flight_id,now,job.flight_id,token);const estimates=match.operational==='landed'&&await estimateTableExists(env.DB)?retainEstimate(env.DB,job.flight_id,match,'SELECT 1 FROM tracking_jobs WHERE flight_id=? AND claim=?',[job.flight_id,token]):[];await env.DB.batch([persist,provenance,...estimates,...(await historyTableExists(env.DB)?[historyWrite(env.DB,job.flight_id,match,result.checked_at,'SELECT 1 FROM tracking_jobs WHERE flight_id=? AND claim=?',[job.flight_id,token])]:[]),update])}else await update.run();
  // A shared, licensed result updates other members' separately owned copies without touching notes.
  if(job.provider==='flightaware'&&sharedAllowed(env)&&match.instance_id){
   const ids=await env.DB.prepare(`SELECT j.flight_id,j.owner_id,f.operational,j.snapshot FROM tracking_jobs j JOIN flights f ON f.id=j.flight_id JOIN users u ON u.id=j.owner_id WHERE j.provider='flightaware' AND j.instance_id=? AND j.flight_id<>? AND f.owner_id=j.owner_id AND u.revoked=0 AND u.role IN ('admin','owner') AND (j.claim_until IS NULL OR j.claim_until<?)`).bind(match.instance_id,job.flight_id,now).all<{flight_id:string;owner_id:string;operational:string;snapshot:string|null}>();
   for(const item of ids.results){
    let priorLanded=item.operational==='landed';try{priorLanded ||= JSON.parse(item.snapshot??'null')?.operational==='landed'}catch{}
    const sharedNext=match.operational==='landed'?gateArrivalFollowup(now,match,priorLanded):next;
    const sharedState=sharedNext===null?(finalized(match.operational,match.actual_arrival)?'complete':'unavailable'):'active';
    if(finalized(match.operational,match.actual_arrival)){
      try{
        await initializeAchievementBaseline(env,item.owner_id,now);
      }catch{
        console.error('Shared achievement initialization unavailable.');
        continue;
      }
    }
    const statements=[env.DB.prepare("UPDATE tracking_jobs SET snapshot=?,snapshot_expires_at=?,last_checked_at=?,next_check_at=?,monitoring_state=?,failures=0 WHERE flight_id=? AND (claim_until IS NULL OR claim_until<?)").bind(JSON.stringify(match),now+day,result.checked_at,sharedNext,sharedState,item.flight_id,now)];if(finalized(match.operational,match.actual_arrival)){statements.unshift(env.DB.prepare(`UPDATE flights SET ${fieldStates?`airline=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('airline')}) THEN airline ELSE ? END,origin=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('origin')}) THEN origin ELSE ? END,destination=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('destination')}) THEN destination ELSE ? END,operational=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('operational')}) THEN operational ELSE ? END,departure_delay=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('departure_delay')}) THEN departure_delay ELSE ? END,arrival_delay=CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=flights.id AND ${effectiveOverrideSql('arrival_delay')}) THEN arrival_delay ELSE ? END`:`airline=CASE WHEN airline='' THEN ? ELSE airline END,origin=CASE WHEN origin='' THEN ? ELSE origin END,destination=CASE WHEN destination='' THEN ? ELSE destination END,operational=?,departure_delay=COALESCE(departure_delay,?),arrival_delay=COALESCE(arrival_delay,?)` },updated_at=? WHERE id=? AND EXISTS (SELECT 1 FROM tracking_jobs WHERE flight_id=? AND (claim_until IS NULL OR claim_until<?))`).bind(match.airline,match.origin,match.destination,match.operational,match.departure_delay,match.arrival_delay,new Date(now).toISOString(),item.flight_id,item.flight_id,now),env.DB.prepare("INSERT INTO flight_provenance SELECT ?, 'flightaware', ? WHERE EXISTS (SELECT 1 FROM tracking_jobs WHERE flight_id=? AND (claim_until IS NULL OR claim_until<?)) ON CONFLICT(flight_id) DO UPDATE SET source=excluded.source,recorded_at=excluded.recorded_at").bind(item.flight_id,now,item.flight_id,now))}if(match.operational==='landed'&&await estimateTableExists(env.DB))statements.splice(statements.length-1,0,...retainEstimate(env.DB,item.flight_id,match,'SELECT 1 FROM tracking_jobs WHERE flight_id=? AND (claim_until IS NULL OR claim_until<?)',[item.flight_id,now]));if(terminalHistory(match)&&await historyTableExists(env.DB))statements.unshift(historyWrite(env.DB,item.flight_id,match,result.checked_at,'SELECT 1 FROM tracking_jobs WHERE flight_id=? AND (claim_until IS NULL OR claim_until<?)',[item.flight_id,now]));await env.DB.batch(statements);affectedOwners.add(item.owner_id)}
  }
if(job.provider==='flightaware'&&sharedAllowed(env)&&finalized(match.operational,match.actual_arrival))await syncAffectedAchievements(env,affectedOwners,now);
await recordMonitoringEvent(env.DB,job.flight_id,now,manual,result.cached?'cached':previous&&JSON.stringify(previous)===JSON.stringify(match)?'unchanged':'updated');
return {message:'Flight information updated.',outcome:result.cached?'cached':previous&&JSON.stringify(previous)===JSON.stringify(match)?'unchanged':'updated'};
 }catch(e){if(manual&&e instanceof ManualRateLimitError){await env.DB.prepare('UPDATE tracking_jobs SET claim=NULL,claim_until=NULL,last_attempt_at=NULL WHERE flight_id=? AND claim=?').bind(job.flight_id,token).run();throw e}const failures=job.failures+1;const prior=await env.DB.prepare('SELECT snapshot FROM tracking_jobs WHERE flight_id=? AND claim=?').bind(job.flight_id,token).first<{snapshot:string|null}>();let saved:FlightMatch|null=null;try{saved=prior?.snapshot?JSON.parse(prior.snapshot) as FlightMatch:null}catch{/* No trusted schedule. */}const retry=saved?.operational==='landed'||job.operational==='landed'?null:nextCheck(now,saved?.scheduled_departure??null,saved?monitoringArrival(saved):null,'unknown',failures);await env.DB.prepare("UPDATE tracking_jobs SET failures=?,next_check_at=?,monitoring_state='unavailable',claim=NULL,claim_until=NULL WHERE flight_id=? AND claim=?").bind(failures,retry,job.flight_id,token).run();await recordMonitoringEvent(env.DB,job.flight_id,now,manual,'failed');throw e}
}
export async function getJob(db:D1Database,id:string,owner:string,shared=false){return await db.prepare(`SELECT j.flight_id,j.owner_id,j.provider,j.instance_id,j.failures,f.number,f.date,f.operational,u.email,CASE WHEN u.role='owner' THEN 'member' ELSE u.role END AS role FROM tracking_jobs j JOIN flights f ON f.id=j.flight_id JOIN users u ON u.id=j.owner_id WHERE j.flight_id=? AND f.owner_id=j.owner_id AND (j.owner_id=? OR (j.provider='flightaware' AND ?=1)) AND u.revoked=0 AND (j.provider<>'flightaware' OR j.instance_id IS NULL OR j.instance_expires_at>unixepoch()*1000)`).bind(id,owner,shared?1:0).first<Job>()}
export async function runScheduled(env:Env,now=Date.now()){
 if(sharedAllowed(env)&&await historyTableExists(env.DB)){
  const rows=await env.DB.prepare("SELECT flight_id,snapshot,last_checked_at FROM tracking_jobs WHERE provider='flightaware' AND snapshot IS NOT NULL AND snapshot_expires_at>? AND json_extract(snapshot,'$.operational') IN ('landed','cancelled','diverted')").bind(now).all<{flight_id:string;snapshot:string;last_checked_at:number|null}>();
  for(const row of rows.results){const match=JSON.parse(row.snapshot) as FlightMatch;await historyWrite(env.DB,row.flight_id,match,row.last_checked_at??now,'SELECT 1 FROM tracking_jobs WHERE flight_id=? AND snapshot=? AND snapshot_expires_at>?',[row.flight_id,row.snapshot,now]).run()}
 }
 await pruneMonitoringHistory(env.DB,now);
 // Stop terminal diary records (including manually confirmed flights) without another provider request.
 if(env.AUTOMATIC_MONITORING_ENABLED!=='true'||env.FLIGHT_PROVIDER!=='flightaware'){await purgeExpired(env.DB,now);return;}
 const hasOverrides=await overrideTableExists(env.DB);
 const status=hasOverrides?`CASE WHEN EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND ${effectiveOverrideSql('operational')}) THEN (SELECT json_extract(o.value_json,'$') FROM flight_field_overrides o WHERE o.flight_id=f.id AND ${effectiveOverrideSql('operational')}) ELSE f.operational END`:'f.operational';
 const terminal=`EXISTS (SELECT 1 FROM flights f WHERE f.id=tracking_jobs.flight_id AND f.owner_id=tracking_jobs.owner_id AND (${status}) IN ('landed','cancelled','diverted'))`;
 if(sharedAllowed(env)&&await estimateTableExists(env.DB)){
  const rows=await env.DB.prepare(`SELECT tracking_jobs.flight_id,tracking_jobs.owner_id,tracking_jobs.snapshot FROM tracking_jobs WHERE provider='flightaware' AND snapshot_expires_at>? AND snapshot IS NOT NULL AND EXISTS (SELECT 1 FROM flights f WHERE f.id=tracking_jobs.flight_id AND f.owner_id=tracking_jobs.owner_id AND (${status})='landed') AND NOT EXISTS (SELECT 1 FROM flightaware_departure_estimates e WHERE e.flight_id=tracking_jobs.flight_id)`).bind(now).all<{flight_id:string;owner_id:string;snapshot:string}>();
  for(const row of rows.results){try{const snapshot=JSON.parse(row.snapshot) as FlightMatch;const writes=retainEstimate(env.DB,row.flight_id,snapshot,'SELECT 1 FROM tracking_jobs WHERE flight_id=? AND snapshot=? AND snapshot_expires_at>?',[row.flight_id,row.snapshot,now]);if(writes.length){
      await initializeAchievementBaseline(env,row.owner_id,now);
      await env.DB.batch(writes);
      await syncAffectedAchievements(env,[row.owner_id],now);
    }}catch{/* No valid estimate to retain. */}}
 }
 await env.DB.prepare(`UPDATE tracking_jobs SET next_check_at=NULL,monitoring_state='complete' WHERE provider='flightaware' AND next_check_at IS NOT NULL AND (claim_until IS NULL OR claim_until<?) AND ${terminal} AND NOT (monitoring_state='active' AND json_valid(snapshot) AND json_extract(snapshot,'$.operational')='landed' AND json_type(snapshot,'$.actual_arrival')='null' AND json_type(snapshot,'$.arrival_delay')='null' ${hasOverrides?"AND NOT EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=tracking_jobs.flight_id AND o.field='operational' AND o.kind IN ('manual','cleared'))":""})`).bind(now).run();
 // Normalize existing jobs before reconciliation or flight requests. Never revive stopped jobs.
 const windowStart="COALESCE(CASE WHEN json_valid(j.snapshot) THEN unixepoch(json_extract(j.snapshot,'$.scheduled_departure'))*1000 END,unixepoch(f.date)*1000)-259200000";
 const notAirborne="COALESCE(CASE WHEN json_valid(j.snapshot) THEN json_extract(j.snapshot,'$.operational') END,f.operational) NOT IN ('departed','in_flight')";
 await env.DB.prepare(`UPDATE tracking_jobs AS j SET next_check_at=(SELECT ${windowStart} FROM flights f WHERE f.id=j.flight_id AND f.owner_id=j.owner_id),monitoring_state='awaiting' WHERE j.provider='flightaware' AND j.next_check_at IS NOT NULL AND (j.claim_until IS NULL OR j.claim_until<?) AND EXISTS (SELECT 1 FROM flights f WHERE f.id=j.flight_id AND f.owner_id=j.owner_id AND (${notAirborne}) AND (${windowStart})>? AND (j.next_check_at<(${windowStart}) OR (j.monitoring_state='awaiting' AND j.instance_id IS NULL AND j.last_checked_at IS NULL AND j.next_check_at<>(${windowStart}))))`).bind(now,now).run();
 await purgeExpired(env.DB,now);
 if(env.AUTOMATIC_MONITORING_ENABLED==='true'&&env.FLIGHT_PROVIDER==='flightaware'&&env.FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED==='true'&&env.FLIGHTAWARE_RECONCILIATION_ENABLED==='true'&&env.FLIGHTAWARE_ENABLED==='true'){
  const pending=await env.DB.prepare(`SELECT 1 AS due FROM tracking_jobs j JOIN flights f ON f.id=j.flight_id JOIN users u ON u.id=j.owner_id WHERE j.provider='flightaware' AND j.next_check_at<=? AND f.owner_id=j.owner_id AND u.revoked=0 AND u.role IN ('admin','owner') AND ((${windowStart})<=? OR NOT (${notAirborne})) LIMIT 1`).bind(now,now).first();
  if(pending){const token=crypto.randomUUID(),key='flightaware:usage-reconciliation',claim=await env.DB.prepare('INSERT INTO provider_locks VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET claim=excluded.claim,expires_at=excluded.expires_at WHERE provider_locks.expires_at<? RETURNING claim').bind(key,token,now+30000,now).first();if(claim){try{const p=flightAwarePeriod(env,now),last=p?await observed(env.DB,'flightaware',p,now):null,attempt=await env.DB.prepare("SELECT MAX(attempted_at) AS last FROM provider_free_requests WHERE provider='flightaware' AND attempted_at<=?").bind(now).first<{last:number|null}>();if((!last||now-last.observed_at>=90*minute)&&(!attempt?.last||now-attempt.last>=60*minute))await reconcileFlightAware(env,now)}catch{/* Failed attempts retain their reservation and wait before retrying. */}finally{await env.DB.prepare('DELETE FROM provider_locks WHERE cache_key=? AND claim=?').bind(key,token).run()}}}
 }
 if(env.AUTOMATIC_MONITORING_ENABLED!=='true'||env.FLIGHT_PROVIDER!=='flightaware')return;
 const due=await env.DB.prepare(`SELECT j.flight_id,j.owner_id,j.provider,j.instance_id,j.failures,f.number,f.date,f.operational,u.email,CASE WHEN u.role='owner' THEN 'member' ELSE u.role END AS role FROM tracking_jobs j JOIN flights f ON f.id=j.flight_id JOIN users u ON u.id=j.owner_id WHERE j.provider='flightaware' AND f.owner_id=j.owner_id AND j.next_check_at<=? AND (j.claim_until IS NULL OR j.claim_until<?) AND u.revoked=0 AND u.role IN ('admin','owner') AND ((${windowStart})<=? OR NOT (${notAirborne})) ORDER BY j.next_check_at LIMIT 3`).bind(now,now,now).all<Job>();
 for(const job of due.results){try{await checkFlight(env,job,now)}catch{/* Failure and backoff are recorded; never log itinerary data. */}}
}
