/// <reference types="@cloudflare/workers-types" />
import type {Env} from './auth';
import {external,period,type Period} from './budget';
const minute=60000,day=86400000;
const flightExternal=(v:string|undefined)=>v?.trim()?external(v):null;
export function usageLookback(env:Env){const value=env.FLIGHTAWARE_USAGE_LOOKBACK_HOURS;if(!value?.trim())return 0;const n=Number(value);return Number.isInteger(n)&&n>=0&&n<=48?n*60*minute:NaN}
export type Observation={period_start:number;period_end:number;observed_at:number;requests:number;units_or_micros:number;valid_until:number;details?:string};
export async function observed(db:D1Database,provider:string,p:Period,now:number){return db.prepare('SELECT period_start,period_end,observed_at,requests,units_or_micros,valid_until,details FROM provider_usage_observations WHERE provider=? AND period_start=? AND period_end=? AND valid_until>?').bind(provider,p.start,p.end,now).first<Observation>()}
// Only enable calendar renewal after the provider confirms UTC is the account's billing boundary.
export function flightAwarePeriod(env:Env,now:number):Period|null{if(env.FLIGHTAWARE_BILLING_TIMEZONE==='UTC'&&env.FLIGHTAWARE_AUTO_PERIOD_VERIFIED==='true'){const d=new Date(now);return {start:Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1),end:Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)}}const configured=period(env,'FLIGHTAWARE',now);if(configured)return configured;
 // Without a verified current billing boundary, use a conservative rolling
 // window covering any supported monthly period (up to 32 days). UTC day
 // anchoring permits shared observations and never assumes a monthly reset.
 if(env.FLIGHTAWARE_PRICE_VERIFIED!=='true'||env.FLIGHTAWARE_RECONCILIATION_ENABLED!=='true'||env.FLIGHTAWARE_ROLLING_BUDGET_ENABLED==='false')return null;
 const d=new Date(now),midnight=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
 return {start:midnight-32*day,end:midnight+day};
}
export function parseAccountUsage(input:unknown){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('FlightAware usage response is invalid.');
 const v=input as Record<string,unknown>,validCount=(n:unknown)=>Number.isSafeInteger(n)&&Number(n)>=0,validCost=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1000000;
 if(!validCount(v.total_calls)||!validCost(v.total_cost))throw Error('FlightAware usage response is invalid.');
 const optionalCount=(n:unknown)=>validCount(n)?Number(n):null,optionalCost=(n:unknown)=>validCost(n)?Number(n):null;
 const resources=Array.isArray(v.resource_details)?v.resource_details.map(item=>{if(!item||typeof item!=='object'||Array.isArray(item))return null;const r=item as Record<string,unknown>;return {operation:typeof r.operation==='string'?r.operation.slice(0,150):null,calls:optionalCount(r.total_resource_calls),pages:optionalCount(r.num_pages),cost:optionalCost(r.resource_cost),successful_calls:optionalCount(r.successful_resource_calls),failed_calls:optionalCount(r.failed_resource_calls)}}).filter(item=>item!==null):null;
 return {total_calls:Number(v.total_calls),total_pages:optionalCount(v.total_pages),total_cost:Number(v.total_cost),total_discount_cost:optionalCost(v.total_discount_cost),total_successful_calls:optionalCount(v.total_successful_calls),total_failed_calls:optionalCount(v.total_failed_calls),resource_details:resources};
}
// Subtract only explicitly identified, zero-cost account usage calls.
 // Missing or ambiguous breakdowns remain conservative: count all calls.
export function usageBreakdown(report:ReturnType<typeof parseAccountUsage>){
 const rows=report.resource_details??[];
 const free=rows.filter(r=>r.operation!==null&&['account/usage','/account/usage','get /account/usage','get account/usage'].includes(r.operation.trim().toLowerCase().replace(/\s+/g,' '))&&r.cost===0&&r.calls!==null);
 const complete=report.total_calls===0||rows.length>0&&rows.every(r=>r.calls!==null)&&rows.reduce((sum,r)=>sum+(r.calls??0),0)===report.total_calls;
 const count=complete?free.reduce((sum,r)=>sum+(r.calls??0),0):0;
 return {complete,paid:report.total_calls-count,free:complete?count:null};
}
export function paidUsageCalls(report:ReturnType<typeof parseAccountUsage>){return usageBreakdown(report).paid}
export async function reconcileFlightAware(env:Env,now=Date.now(),fetcher:typeof fetch=fetch){
 const control=await env.DB.prepare("SELECT disabled FROM provider_controls WHERE provider='flightaware'").first<{disabled:number}>();if(control?.disabled)throw Error('FlightAware requests are disabled by the emergency switch.');if(env.FLIGHTAWARE_RECONCILIATION_ENABLED!=='true'||env.FLIGHTAWARE_ENABLED!=='true'||env.FLIGHT_PROVIDER!=='flightaware'||!env.FLIGHTAWARE_API_KEY||env.FLIGHTAWARE_LICENSE_CONFIRMED!=='true'||!env.FLIGHTAWARE_LICENSEE_EMAIL?.trim()||env.FLIGHTAWARE_LICENSEE_EMAIL.trim().toLowerCase()!==env.ADMIN_GOOGLE_EMAIL?.trim().toLowerCase())throw Error('FlightAware reconciliation is disabled.');const p=flightAwarePeriod(env,now);if(!p)throw Error('FlightAware billing period or timezone has not been verified.');const extra=usageLookback(env),externalRequests=flightExternal(env.FLIGHTAWARE_EXTERNAL_REQUESTS);if(!Number.isFinite(extra)||externalRequests===null||flightExternal(env.FLIGHTAWARE_EXTERNAL_MICROUSD)===null)throw Error('FlightAware external usage offsets are invalid.');for(const value of [env.FLIGHTAWARE_MONTHLY_REQUEST_LIMIT,env.FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS,env.FLIGHTAWARE_FLIGHT_REQUEST_LIMIT])if(!value?.trim()||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error('FlightAware budget limits are invalid.');const reservation=await env.DB.prepare("INSERT INTO provider_free_requests SELECT ?,'flightaware',? WHERE (SELECT COUNT(*) FROM api_reservations WHERE attempted_at>? AND attempted_at<=?)+(SELECT COUNT(*) FROM provider_free_requests WHERE provider='flightaware' AND attempted_at>? AND attempted_at<=?)<10 AND NOT EXISTS (SELECT 1 FROM provider_controls WHERE provider='flightaware' AND disabled=1) RETURNING id").bind(crypto.randomUUID(),now,now-minute,now,now-minute,now).first();if(!reservation)throw Error('FlightAware request budget or rate limit reached.');const since=new Date(p.start-extra).toISOString(),params=new URLSearchParams({start:since.endsWith('T00:00:00.000Z')?since.slice(0,10):since,all_keys:'true'});let response:Response;try{response=await fetcher('https://aeroapi.flightaware.com/aeroapi/account/usage?'+params,{headers:{'x-apikey':env.FLIGHTAWARE_API_KEY},signal:AbortSignal.timeout(10000)})}catch{throw Error('FlightAware usage service unavailable.')};if(!response.ok)throw Error(`FlightAware usage service unavailable (HTTP ${response.status}).`);let body:unknown;try{body=await response.json()}catch{throw Error('FlightAware usage response is invalid.')}const report=parseAccountUsage(body),breakdown=usageBreakdown(report),requests=breakdown.paid,micros=Math.ceil(report.total_cost*1_000_000);await env.DB.prepare(`INSERT INTO provider_usage_observations (provider,period_start,period_end,observed_at,requests,units_or_micros,valid_until,details) VALUES ('flightaware',?,?,?,?,?,?,?)
 ON CONFLICT(provider,period_start,period_end) DO UPDATE SET
 requests=CASE WHEN json_extract(excluded.details,'$.breakdown_verified')=1 AND COALESCE(json_extract(provider_usage_observations.details,'$.breakdown_verified'),0)<>1 THEN excluded.requests ELSE MAX(provider_usage_observations.requests,excluded.requests) END,
 units_or_micros=MAX(provider_usage_observations.units_or_micros,excluded.units_or_micros),
 observed_at=CASE WHEN excluded.units_or_micros>=provider_usage_observations.units_or_micros AND (json_extract(provider_usage_observations.details,'$.accounting_version') IS NOT 2 OR excluded.requests>=provider_usage_observations.requests) THEN MAX(provider_usage_observations.observed_at,excluded.observed_at) ELSE provider_usage_observations.observed_at END,
 valid_until=MAX(provider_usage_observations.valid_until,excluded.valid_until),
 details=excluded.details`).bind(p.start,p.end,now,requests,micros,Math.min(p.end,now+2*60*minute),JSON.stringify({accounting_version:3,breakdown_verified:breakdown.complete?1:0,total_calls:report.total_calls,excluded_free_calls:breakdown.free,discounted_cost:report.total_discount_cost})).run();return {period:p,requests,micros,report,http_status:response.status};
}
type Trio={limit:number;remaining:number;reset:number};
const numberHeader=(h:Headers,key:string)=>{const v=h.get(key);if(!v||!/^\d+$/.test(v))return null;const n=Number(v);return Number.isSafeInteger(n)?n:null};
function trio(h:Headers,prefix:string):Trio|null{const limit=numberHeader(h,prefix+'-limit'),remaining=numberHeader(h,prefix+'-remaining'),reset=numberHeader(h,prefix+'-reset');return limit!==null&&limit>0&&remaining!==null&&remaining<=limit&&reset!==null&&reset>0&&reset<=32*86400?{limit,remaining,reset}:null}
function present(h:Headers,prefix:string){return ['limit','remaining','reset'].some(suffix=>h.has(`${prefix}-${suffix}`))}
function equivalentTriplets(h:Headers,prefixes:string[]){
 const candidates=prefixes.filter(prefix=>present(h,prefix)).map(prefix=>({prefix,value:trio(h,prefix)}));
 if(!candidates.length)return {value:null as Trio|null,invalid:false,conflict:false};
 if(candidates.some(candidate=>candidate.value===null))return {value:null as Trio|null,invalid:true,conflict:false};
 const values=candidates.map(candidate=>candidate.value!);
 const first=values[0]!;
 const conflict=values.some(value=>value.limit!==first.limit||value.remaining!==first.remaining||value.reset!==first.reset);
 return {value:conflict?null:first,invalid:conflict,conflict};
}
export function parseQuotaHeaders(h:Headers,observedAt:number,now=observedAt){
 const requests=trio(h,'x-ratelimit-requests'),unitAliases=equivalentTriplets(h,['x-ratelimit-api-units','x-ratelimit-apiunits','x-rapidapi-api-units']),units=unitAliases.value,hardAliases=equivalentTriplets(h,['x-rate-limit-rapid-free-plans-hard-limit','x-ratelimit-rapid-free-plans-hard-limit']),hard=hardAliases.value,responseDate=h.get('date'),responseAt=responseDate?Date.parse(responseDate):NaN,dateValid=Number.isFinite(responseAt)&&Math.abs(responseAt-observedAt)<=5*minute;
 const resetTimestamps=dateValid?{requests:requests?responseAt+requests.reset*1000:null,api_units:units?responseAt+units.reset*1000:null,rapidapi_free_plan_requests:hard?responseAt+hard.reset*1000:null}:null,resetValues=resetTimestamps?[resetTimestamps.requests,resetTimestamps.api_units,resetTimestamps.rapidapi_free_plan_requests]:[],completeResets=resetValues.length===3&&resetValues.every((value):value is number=>value!==null),activeResets=completeResets&&resetValues.every(value=>value>now),resetAt=activeResets?Math.min(...resetValues as number[]):null;
 const exhausted=[requests,units,hard].some(value=>value?.remaining===0),reasons:string[]=[];
 if(!requests)reasons.push('requests_headers_missing_or_invalid');
 if(!units)reasons.push(unitAliases.conflict?'api_unit_aliases_conflict':'api_units_headers_missing_or_invalid');
 if(!hard)reasons.push(hardAliases.conflict?'rapidapi_free_plan_hard_limit_aliases_conflict':'rapidapi_free_plan_hard_limit_headers_missing_or_invalid');
 if(!dateValid)reasons.push('response_date_missing_or_unverified');
 if(completeResets&&!activeResets)reasons.push('quota_reset_expired');
 if(exhausted)reasons.push('quota_exhausted');
 if(unitAliases.invalid&&!unitAliases.conflict)reasons.push('api_unit_alias_triplet_incomplete_or_invalid');
 if(units&&units.limit!==400)reasons.push('api_unit_limit_unverified');
 if(requests&&requests.limit<190)reasons.push('request_limit_below_application_ceiling');
 if(hard&&hard.limit<190)reasons.push('hard_limit_below_application_ceiling');
 const valid=!!(requests&&units&&hard&&dateValid&&activeResets&&!exhausted&&!unitAliases.invalid&&units.limit===400&&requests.limit>=190&&hard.limit>=190);
 return {requests,units,hard,resetAt,resetTimestamps,responseDate,valid,reasons}
}
export async function revalidateLatestQuotaObservation(db:D1Database,now=Date.now()){
 const row=await db.prepare('SELECT id,observed_at,valid,details FROM provider_quota_headers ORDER BY observed_at DESC,rowid DESC LIMIT 1').first<{id:string;observed_at:number;valid:number;details:string}>();
 if(!row)return null;
 let details:unknown;
 try{details=JSON.parse(row.details)}catch{throw Error('Stored quota observation details are malformed.')}
 if(!details||typeof details!=='object'||Array.isArray(details))throw Error('Stored quota observation details are malformed.');
 const value=details as Record<string,unknown>,headers=new Headers(),headerValues=value.header_values;
 if(headerValues&&typeof headerValues==='object'&&!Array.isArray(headerValues)){
  for(const [name,headerValue] of Object.entries(headerValues)){
   if(/^(x-ratelimit-|x-rate-limit-rapid-free-plans-hard-limit-|x-rapidapi-)[a-z0-9-]{1,80}$/.test(name)&&typeof headerValue==='string'&&/^\d{1,15}$/.test(headerValue))headers.set(name,headerValue);
  }
 }
 if(typeof value.response_date==='string'&&value.response_date.length<=100&&!/[\r\n]/.test(value.response_date))headers.set('date',value.response_date);
 const parsed=parseQuotaHeaders(headers,row.observed_at,now),status=value.response_status;
 if(status!==200&&status!==204)parsed.reasons.push('response_status_unverified');
 return {observation_id:row.id,observed_at:row.observed_at,original_valid:row.valid===1,response_status:typeof status==='number'?status:null,revalidation_valid:parsed.valid&&(status===200||status===204),authorization_changed:false,requests:parsed.requests,units:parsed.units,hard:parsed.hard,reset_at:parsed.resetAt,reasons:[...new Set(parsed.reasons)]}
}
// Approval appends a derived observation: original evidence and its timestamp remain unchanged.
export async function approveQuotaRevalidation(db:D1Database,observationId:string,adminId:string,now=Date.now()){
 const checked=await revalidateLatestQuotaObservation(db,now);
 if(!checked||checked.observation_id!==observationId||checked.original_valid||!checked.revalidation_valid||!checked.requests||!checked.units||!checked.hard||!checked.reset_at)throw Error('Quota observation cannot be approved; revalidate the latest evidence first.');
 const source=await db.prepare('SELECT details FROM provider_quota_headers WHERE id=?').bind(observationId).first<{details:string}>();
 if(!source)throw Error('Quota observation is unavailable.');
 const details=JSON.parse(source.details) as Record<string,unknown>;
 details.revalidation={source_observation_id:observationId,approved_by:adminId,approved_at:now};
 const id=crypto.randomUUID(),r=checked.requests,u=checked.units,h=checked.hard;
 const saved=await db.prepare('INSERT INTO provider_quota_headers SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ?=(SELECT id FROM provider_quota_headers ORDER BY observed_at DESC,rowid DESC LIMIT 1) AND ?>? RETURNING id').bind(id,checked.observed_at,checked.reset_at,r.limit,r.remaining,r.reset,u.limit,u.remaining,u.reset,h.limit,h.remaining,h.reset,1,JSON.stringify(details),observationId,checked.reset_at,now).first();
 if(!saved)throw Error('Quota observation changed or expired; revalidate again.');
 return {id,source_observation_id:observationId,observed_at:checked.observed_at,reset_at:checked.reset_at};
}
export async function recordQuotaHeaders(db:D1Database,h:Headers,now=Date.now(),metadata:{status:number;duration_ms:number}){
 const q=parseQuotaHeaders(h,now,now);
 if(metadata.status!==200&&metadata.status!==204){q.valid=false;q.reasons.push('response_status_unverified')}
 const prior=await db.prepare('SELECT observed_at,request_reset,unit_reset,hard_reset FROM provider_quota_headers WHERE valid=1 AND reset_at>? AND observed_at<=? ORDER BY observed_at DESC,rowid DESC LIMIT 1').bind(now,now).first<{observed_at:number;request_reset:number|null;unit_reset:number|null;hard_reset:number|null}>();
 if(prior){const priorResets={requests:prior.request_reset===null?null:prior.observed_at+prior.request_reset*1000,api_units:prior.unit_reset===null?null:prior.observed_at+prior.unit_reset*1000,rapidapi_free_plan_requests:prior.hard_reset===null?null:prior.observed_at+prior.hard_reset*1000};for(const name of Object.keys(priorResets) as (keyof typeof priorResets)[]){const old=priorResets[name],current=q.resetTimestamps?.[name];if(old!==null&&old!==undefined&&old>now&&(!current||Math.abs(current-old)>120000)){q.valid=false;q.reasons.push('quota_reset_changed')}}}
 const headerValues=Object.fromEntries([...h.entries()].filter(([k,v])=>/^(x-ratelimit-|x-rate-limit-rapid-free-plans-hard-limit-|x-rapidapi-)[a-z0-9-]{1,80}$/.test(k)&&/-(limit|remaining|reset)$/.test(k)&&/^\d{1,15}$/.test(v)).slice(0,50)),resetTimestamps=q.resetTimestamps?Object.fromEntries(Object.entries(q.resetTimestamps).map(([name,value])=>[name,value===null?null:new Date(value).toISOString()])):null;
 await db.prepare('INSERT INTO provider_quota_headers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),now,q.resetAt,q.requests?.limit??null,q.requests?.remaining??null,q.requests?.reset??null,q.units?.limit??null,q.units?.remaining??null,q.units?.reset??null,q.hard?.limit??null,q.hard?.remaining??null,q.hard?.reset??null,q.valid?1:0,JSON.stringify({response_status:metadata.status,response_date:q.responseDate,duration_ms:metadata.duration_ms,reset_timestamps:resetTimestamps,validation_reasons:q.reasons,header_values:headerValues})).run();
 return q
}
export async function latestQuota(db:D1Database,now=Date.now()){return db.prepare('SELECT id,observed_at,reset_at,request_limit,request_remaining,request_reset,unit_limit,unit_remaining,unit_reset,hard_limit,hard_remaining,hard_reset,details, CASE WHEN valid=1 AND reset_at>? AND observed_at+request_reset*1000>? AND observed_at+unit_reset*1000>? AND observed_at+hard_reset*1000>? THEN 1 ELSE 0 END AS valid FROM provider_quota_headers WHERE observed_at<=? ORDER BY observed_at DESC,rowid DESC LIMIT 1').bind(now,now,now,now,now).first<{observed_at:number;reset_at:number|null;request_limit:number|null;request_remaining:number|null;unit_limit:number|null;unit_remaining:number|null;hard_limit:number|null;hard_remaining:number|null;valid:number;details:string}>()}
export const MAX_PERIOD=32*day;
