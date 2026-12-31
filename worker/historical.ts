/// <reference types="@cloudflare/workers-types" />
import type {Env,User} from './auth';
import {AeroDataBoxProvider,type FlightMatch} from './provider';
import {external,legacyPeriod,type Period} from './budget';
import {manualRateGuard,manualRateBindings,manualRetryAfter,ManualRateLimitError} from './manual-rate';
import {quotaWarning} from './provider-warning';
import {historicalWindow} from '../src/provider-routing';
export {historicalWindow} from '../src/provider-routing';
import {latestQuota,recordQuotaHeaders} from './reconcile';
const hour=3600000,day=24*hour;
const historicalExternal=(v:string|undefined)=>v?.trim()?external(v):null;
const bounded=(v:string|undefined,max:number)=>{if(!v?.trim())return 0;const n=Number(v);return Number.isInteger(n)&&n>=0?Math.min(n,max):0};
// Each verified observation is a cumulative floor. Add only reservations that
// could be missing from that observation, not the entire local ledger.
// Five minutes covers the accepted provider Date skew and in-flight requests.
const historicalAccounting = `WITH args AS (SELECT ? AS start_at, ? AS end_at, ? AS now_at, ? AS ext_requests, ? AS ext_units),
 latest AS (SELECT * FROM provider_quota_headers WHERE observed_at <= (SELECT now_at FROM args) ORDER BY observed_at DESC,rowid DESC LIMIT 1),
 local_usage AS (SELECT COUNT(*) requests, COALESCE(SUM(reserved_units),0) units FROM aerodatabox_reservations,args WHERE attempted_at>=start_at AND attempted_at<end_at),
 observations AS (SELECT q.*, MAX(a.start_at,q.observed_at-300000) cutoff FROM provider_quota_headers q CROSS JOIN args a CROSS JOIN latest l WHERE q.valid=1 AND q.observed_at<=a.now_at AND q.reset_at>a.now_at AND ABS(q.reset_at-l.reset_at)<=120000),
 floors AS (SELECT COALESCE(MAX(MAX(request_limit-request_remaining,hard_limit-hard_remaining)+(SELECT COUNT(*) FROM aerodatabox_reservations,args WHERE attempted_at>=o.cutoff AND attempted_at<end_at)),0) requests,
 COALESCE(MAX(unit_limit-unit_remaining+(SELECT COALESCE(SUM(reserved_units),0) FROM aerodatabox_reservations,args WHERE attempted_at>=o.cutoff AND attempted_at<end_at)),0) units FROM observations o),
 accounting AS (SELECT MAX(local_usage.requests+ext_requests,floors.requests) requests, MAX(local_usage.units+ext_units,floors.units) units FROM local_usage,floors,args)`;
export async function historicalUsage(env:Env,now=Date.now()){
 const quota=await latestQuota(env.DB,now),p=quota?.valid&&quota.reset_at&&quota.reset_at>now?{start:now-32*day,end:quota.reset_at}:null,start=p?.start??now-32*day,end=p?.end??now+1,er=historicalExternal(env.AERODATABOX_EXTERNAL_REQUESTS),eu=historicalExternal(env.AERODATABOX_EXTERNAL_UNITS);
 const row=await env.DB.prepare('SELECT COUNT(*) requests,COALESCE(SUM(reserved_units),0) units FROM aerodatabox_reservations WHERE attempted_at>=? AND attempted_at<?').bind(start,end).first<{requests:number;units:number}>();
 const hits=await env.DB.prepare("SELECT COUNT(*) count FROM provider_cache_events WHERE provider='aerodatabox' AND hit_at>=? AND hit_at<?").bind(start,end).first<{count:number}>();
 const users=await env.DB.prepare('SELECT r.owner_id,COALESCE(u.email,r.owner_id) label,COUNT(*) requests,COALESCE(SUM(r.reserved_units),0) units FROM aerodatabox_reservations r LEFT JOIN users u ON u.id=r.owner_id WHERE r.attempted_at>=? AND r.attempted_at<? GROUP BY r.owner_id,u.email').bind(start,end).all<{owner_id:string;label:string;requests:number;units:number}>();
 const recorded=await env.DB.prepare('SELECT COUNT(*) requests,COALESCE(SUM(reserved_units),0) units FROM aerodatabox_reservations').first<{requests:number;units:number}>();const control=await env.DB.prepare("SELECT disabled FROM provider_controls WHERE provider='aerodatabox'").first<{disabled:number}>();const limit=bounded(env.AERODATABOX_MONTHLY_REQUEST_LIMIT,190),units=bounded(env.AERODATABOX_MONTHLY_UNIT_LIMIT,380),account=await env.DB.prepare(historicalAccounting+' SELECT requests,units FROM accounting').bind(start,end,now,er??0,eu??0).first<{requests:number;units:number}>(),requests=account?.requests??0,used=account?.units??0,configured=!!p&&er!==null&&eu!==null&&limit>0&&units>=2;
 return {verification_state:quota?.valid?'verified':quota?.reset_at&&quota.reset_at<=now?'expired':'unverified',unit_buffer:configured&&quota?.unit_limit!==null&&quota?.unit_limit!==undefined?Math.max(0,quota.unit_limit-units):null,recorded_requests:recorded?.requests??0,recorded_units:recorded?.units??0,external_requests:er,external_units:eu,consumption_ratio:configured?Math.max(requests/limit,used/units):null,warning_level:configured?quotaWarning(Math.max(requests/limit,used/units)):0,reserved_requests:row?.requests??0,reserved_units:row?.units??0,bootstrap_allowed:env.AERODATABOX_BOOTSTRAP_ALLOWED==='true'&&env.AERODATABOX_ENABLED==='true'&&env.AERODATABOX_BACKFILL_APPROVED==='true'&&env.AUTOMATIC_MONITORING_ENABLED==='false'&&!!env.AERODATABOX_API_KEY&&env.AERODATABOX_API_HOST==='aerodatabox.p.rapidapi.com'&&er!==null&&eu!==null&&limit>0&&units>=2&&!control?.disabled,quota:quota??null,reconciliation_at:quota?.observed_at??null,reconciliation_status:configured?'verified headers':'verified quota headers required',kill_switch:!!control?.disabled,period_configured:configured,period_end:p?.end??null,request_limit:limit,unit_limit:units,requests,remaining:configured?Math.max(0,Math.min(limit-requests,Math.floor((units-used)/2))):0,units:used,units_remaining:configured?Math.max(0,units-used):0,cache_hits:hits?.count??0,users:users.results,status:configured&&env.AERODATABOX_ENABLED==='true'&&env.AERODATABOX_BACKFILL_APPROVED==='true'&&!!env.AERODATABOX_API_KEY&&env.AERODATABOX_API_HOST==='aerodatabox.p.rapidapi.com'&&units>=2&&!control?.disabled?'configured':'disabled'}
}
export async function reserveHistorical(db:D1Database,user:string,now:number,requestLimit:number,unitLimit:number,p:Period=legacyPeriod(now),externalRequests=0,externalUnits=0,requireQuota=false){
 const month=new Date(now).toISOString().slice(0,7);
 return !!await db.prepare(historicalAccounting+` INSERT INTO aerodatabox_reservations SELECT ?,?,?,2,? FROM accounting WHERE requests<? AND units+2<=? AND (?=0 OR EXISTS (SELECT 1 FROM latest WHERE valid=1 AND reset_at>? AND observed_at+request_reset*1000>? AND observed_at+unit_reset*1000>? AND observed_at+hard_reset*1000>?)) AND (SELECT COUNT(*) FROM aerodatabox_reservations WHERE attempted_at>? AND attempted_at<=?)=0 AND NOT EXISTS (SELECT 1 FROM provider_controls WHERE provider='aerodatabox' AND disabled=1) ${manualRateGuard} RETURNING id`).bind(p.start,p.end,now,externalRequests,externalUnits,crypto.randomUUID(),user,month,now,Math.min(190,requestLimit),Math.min(380,unitLimit),requireQuota?1:0,now,now,now,now,now-1000,now,...manualRateBindings(user,now,true)).first()
}
// Stored raw verification is intentionally used here, not latestQuota's
// computed validity. All reset times must have elapsed with clock-skew margin.
// A newer invalid observation or a used renewal lock blocks another attempt.
export async function claimHistoricalRenewal(db:D1Database,now:number){
 const eligible=`SELECT 1 FROM provider_quota_headers q
 WHERE q.id=(SELECT id FROM provider_quota_headers WHERE observed_at<=? ORDER BY observed_at DESC,rowid DESC LIMIT 1)
 AND q.valid=1 AND q.unit_limit=400 AND q.request_limit>=190 AND q.hard_limit>=190
 AND q.reset_at IS NOT NULL AND q.reset_at<=?
 AND q.observed_at+q.request_reset*1000<=?
 AND q.observed_at+q.unit_reset*1000<=?
 AND q.observed_at+q.hard_reset*1000<=?
 AND q.observed_at>(SELECT COALESCE(MAX(attempted_at),0) FROM provider_bootstrap_lock WHERE provider='aerodatabox')-1
 AND NOT EXISTS (SELECT 1 FROM provider_controls WHERE provider='aerodatabox' AND disabled=1)`;
 const cutoff=now-300000;
 return !!await db.prepare(`INSERT INTO provider_bootstrap_lock SELECT 'aerodatabox',? WHERE EXISTS (${eligible})
 ON CONFLICT(provider) DO UPDATE SET attempted_at=excluded.attempted_at
 WHERE provider_bootstrap_lock.attempted_at<(
 SELECT reset_at FROM provider_quota_headers WHERE observed_at<=? ORDER BY observed_at DESC,rowid DESC LIMIT 1)
 RETURNING provider`).bind(now,now,cutoff,cutoff,cutoff,cutoff,now).first();
}
export async function historicalLookup(env:Env,user:Pick<User,'id'|'role'>,number:string,date:string,now=Date.now()){
 if(!['admin','member'].includes(user.role??''))throw Error('Historical search requires membership.');
 const control=await env.DB.prepare("SELECT disabled FROM provider_controls WHERE provider='aerodatabox'").first<{disabled:number}>();if(control?.disabled)throw Error('Historical provider requests are disabled by the emergency switch.');const units=bounded(env.AERODATABOX_MONTHLY_UNIT_LIMIT,380),limit=bounded(env.AERODATABOX_MONTHLY_REQUEST_LIMIT,190);
 if(env.AERODATABOX_ENABLED!=='true'||env.AERODATABOX_BACKFILL_APPROVED!=='true'||!env.AERODATABOX_API_KEY||env.AERODATABOX_API_HOST!=='aerodatabox.p.rapidapi.com'||units<2)throw Error('Historical provider is disabled or not configured. Enter this flight manually.');
 const coverage=bounded(env.AERODATABOX_HISTORY_DAYS,365);if(!coverage||now-Date.parse(date+'T12:00:00Z')>coverage*day)return {matches:[],source:'aerodatabox' as const,checked_at:now,message:'This date is outside the configured historical coverage. Enter the flight manually.'};
 if(!historicalWindow(date,now))return {matches:[],source:'aerodatabox' as const,checked_at:now,message:'This date is outside the supported historical window. Enter the flight manually.'};
 const key=`aerodatabox:${number}:${date}`;const cache=await env.DB.prepare('SELECT payload,received_at FROM provider_cache WHERE cache_key=? AND owner_id=? AND expires_at>?').bind(key,'shared',now).first<{payload:string;received_at:number}>();if(cache){await env.DB.prepare("INSERT INTO provider_cache_events VALUES ('aerodatabox',?,?)").bind(user.id,now).run();return {matches:JSON.parse(cache.payload) as FlightMatch[],source:'aerodatabox' as const,checked_at:cache.received_at,message:(JSON.parse(cache.payload) as FlightMatch[]).length?'Cached AeroDataBox results; confirm the correct flight.':'No historical match found. Enter the flight manually.'}}
 const claim=crypto.randomUUID(),lock=await env.DB.prepare('INSERT INTO provider_locks VALUES (?,?,?) ON CONFLICT(cache_key) DO UPDATE SET claim=excluded.claim,expires_at=excluded.expires_at WHERE provider_locks.expires_at<? RETURNING claim').bind(key,claim,now+30000,now).first();if(!lock)throw Error('A lookup for this flight is already in progress. Try again shortly.');
 try{const cached=await env.DB.prepare('SELECT payload,received_at FROM provider_cache WHERE cache_key=? AND owner_id=? AND expires_at>?').bind(key,'shared',now).first<{payload:string;received_at:number}>();if(cached){await env.DB.prepare("INSERT INTO provider_cache_events VALUES ('aerodatabox',?,?)").bind(user.id,now).run();return {matches:JSON.parse(cached.payload) as FlightMatch[],source:'aerodatabox' as const,checked_at:cached.received_at,message:(JSON.parse(cached.payload) as FlightMatch[]).length?'Cached AeroDataBox results.':'No historical match found. Enter the flight manually.'}}const quota=await latestQuota(env.DB,now),p=quota?.valid&&quota.reset_at&&quota.reset_at>now?{start:now-32*day,end:quota.reset_at}:null,er=historicalExternal(env.AERODATABOX_EXTERNAL_REQUESTS),eu=historicalExternal(env.AERODATABOX_EXTERNAL_UNITS);if(er===null||eu===null)throw Error('AeroDataBox quota headers are unavailable or expired. Manual entry is available.');if(!p){
  if(env.AERODATABOX_AUTO_RENEWAL_ENABLED==='false')throw Error('AeroDataBox quota headers are unavailable or expired. Manual entry is available.');
  // Reuse the user's actual lookup as the renewal request; never make an extra quota probe.
  // Only renew after every dimension of the latest verified quota has reset.
  // The shared bootstrap lock prevents repeats after a failed renewal.
  const renewed=await claimHistoricalRenewal(env.DB,now);
  if(!renewed)throw Error('AeroDataBox quota headers are unavailable or expired. Manual entry is available.');
  const window={start:now-32*day,end:now+32*day};
  if(!await reserveHistorical(env.DB,user.id,now,limit,units,window,er,eu)){
   const retry=await manualRetryAfter(env.DB,user.id,now);if(retry)throw new ManualRateLimitError(retry);
   throw Error('AeroDataBox allowance or rate limit reached. Manual entry is available.');
  }
 }else if(!await reserveHistorical(env.DB,user.id,now,limit,units,p,er,eu,true)){const retry=await manualRetryAfter(env.DB,user.id,now);if(retry)throw new ManualRateLimitError(retry);throw Error('AeroDataBox allowance or rate limit reached. Manual entry is available.')};const matches=await new AeroDataBoxProvider(env.AERODATABOX_API_KEY,fetch,async(response,durationMs)=>{await recordQuotaHeaders(env.DB,response.headers,Date.now(),{status:response.status,duration_ms:durationMs})}).search(number,date),received=Date.now();await env.DB.prepare('INSERT INTO provider_cache VALUES (?,?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload,received_at=excluded.received_at,expires_at=excluded.expires_at').bind(key,'shared',JSON.stringify(matches),received,received+hour).run();return {matches,source:'aerodatabox' as const,checked_at:received,message:matches.length?'AeroDataBox results. Confirm the correct flight.':'No historical match found. Enter the flight manually.'}}finally{await env.DB.prepare('DELETE FROM provider_locks WHERE cache_key=? AND claim=?').bind(key,claim).run()}
}
// A separate administrator-confirmed action; the lock consumes approval before any outbound work.
export async function bootstrapHistorical(env:Env,user:Pick<User,'id'|'role'>,number:string,date:string,confirmedRequests:number,confirmedUnits:number,now=Date.now()){
 const er=historicalExternal(env.AERODATABOX_EXTERNAL_REQUESTS),eu=historicalExternal(env.AERODATABOX_EXTERNAL_UNITS),units=bounded(env.AERODATABOX_MONTHLY_UNIT_LIMIT,380),limit=bounded(env.AERODATABOX_MONTHLY_REQUEST_LIMIT,190);
 if(user.role!=='admin'||env.AERODATABOX_BOOTSTRAP_ALLOWED!=='true'||env.AERODATABOX_ENABLED!=='true'||env.AERODATABOX_BACKFILL_APPROVED!=='true'||env.AUTOMATIC_MONITORING_ENABLED!=='false'||!env.AERODATABOX_API_KEY||env.AERODATABOX_API_HOST!=='aerodatabox.p.rapidapi.com'||er===null||eu===null||er!==confirmedRequests||eu!==confirmedUnits||units<2)throw Error('Bootstrap is disabled or external usage confirmation does not match settings.');
 const control=await env.DB.prepare("SELECT disabled FROM provider_controls WHERE provider='aerodatabox'").first<{disabled:number}>();if(control?.disabled)throw Error('AeroDataBox requests are disabled by the emergency switch.');const coverage=bounded(env.AERODATABOX_HISTORY_DAYS,365);if(!historicalWindow(date,now)||!coverage||now-Date.parse(date+'T12:00:00Z')>coverage*day)throw Error('This date is outside verified historical coverage.');
 const lock=await env.DB.prepare("INSERT INTO provider_bootstrap_lock SELECT 'aerodatabox',? WHERE NOT EXISTS (SELECT 1 FROM provider_quota_headers WHERE valid=1 AND reset_at>?) ON CONFLICT(provider) DO UPDATE SET attempted_at=excluded.attempted_at WHERE provider_bootstrap_lock.attempted_at<=? AND EXISTS (SELECT 1 FROM provider_quota_headers WHERE valid=1 AND reset_at<=? AND reset_at>provider_bootstrap_lock.attempted_at) RETURNING provider").bind(now,now,now-86400000,now).first();if(!lock)throw Error('A bootstrap attempt was already used recently. No request was made.');
 const p={start:now-32*day,end:now+32*day};if(!await reserveHistorical(env.DB,user.id,now,limit,units,p,er,eu)){const retry=await manualRetryAfter(env.DB,user.id,now);if(retry)throw new ManualRateLimitError(retry);throw Error('Bootstrap blocked by the request, unit or rate limit.')};let quotaValid=false,responseStatus:number|null=null,requestDurationMs:number|null=null,responseDate:string|null=null;
 const matches=await new AeroDataBoxProvider(env.AERODATABOX_API_KEY,fetch,async(response,durationMs)=>{
  responseStatus=response.status;requestDurationMs=durationMs;responseDate=response.headers.get('date');
  const q=await recordQuotaHeaders(env.DB,response.headers,Date.now(),{status:response.status,duration_ms:durationMs});quotaValid=q.valid;
 }).search(number,date),received=Date.now(),key=`aerodatabox:${number}:${date}`;
 await env.DB.prepare('INSERT INTO provider_cache VALUES (?,?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET payload=excluded.payload,received_at=excluded.received_at,expires_at=excluded.expires_at').bind(key,'shared',JSON.stringify(matches),received,received+hour).run();
 return {matches,source:'aerodatabox' as const,checked_at:received,provider_http_status:responseStatus,request_duration_ms:requestDurationMs,response_date:responseDate,message:quotaValid?'Bootstrap completed; confirm the matching flight.':'Bootstrap completed, but quota headers could not be verified. Further requests remain paused; manual entry is available.'};
}
