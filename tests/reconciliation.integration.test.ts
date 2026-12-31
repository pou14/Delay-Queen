import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import type {Miniflare as MiniflareType} from 'miniflare';
import type {Env} from '../worker/auth';
import {approveQuotaRevalidation,flightAwarePeriod,observed,paidUsageCalls,usageBreakdown,parseAccountUsage,parseQuotaHeaders,reconcileFlightAware,recordQuotaHeaders,revalidateLatestQuotaObservation} from '../worker/reconcile';
import {reserveRequest,usage} from '../worker/tracking';
import {bootstrapHistorical,claimHistoricalRenewal,historicalUsage,reserveHistorical} from '../worker/historical';
const minute=60000,day=86400000;
const safeBudget={FLIGHTAWARE_MONTHLY_REQUEST_LIMIT:'800',FLIGHTAWARE_FLIGHT_REQUEST_LIMIT:'800',FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS:'400',FLIGHTAWARE_EXTERNAL_REQUESTS:'0',FLIGHTAWARE_EXTERNAL_MICROUSD:'0'};
describe.skipIf(process.env.DQ_D1_TEST!=='1')('provider reconciliation on isolated D1',()=>{
 let mf:MiniflareType,db:D1Database,env:Env;const now=Date.now(),start=now-day,end=now+day,p={start,end};
 const headers=(remaining=398,reset=86400,unitsReset=reset,hardReset=reset)=>new Headers({'date':new Date().toUTCString(),'x-ratelimit-requests-limit':'1600','x-ratelimit-requests-remaining':'1599','x-ratelimit-requests-reset':String(reset),'x-ratelimit-api-units-limit':'400','x-ratelimit-api-units-remaining':String(remaining),'x-ratelimit-api-units-reset':String(unitsReset),'x-rate-limit-rapid-free-plans-hard-limit-limit':'1600','x-rate-limit-rapid-free-plans-hard-limit-remaining':'1599','x-rate-limit-rapid-free-plans-hard-limit-reset':String(hardReset)});
 beforeAll(async()=>{const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',d1Databases:['DB']}));db=await mf.getD1Database('DB') as unknown as D1Database;const schema=['CREATE TABLE api_reservations (id TEXT PRIMARY KEY,owner_id TEXT,month TEXT,reserved_microusd INTEGER,reserved_result_sets INTEGER,attempted_at INTEGER,request_kind TEXT)','CREATE TABLE aerodatabox_reservations (id TEXT PRIMARY KEY,owner_id TEXT,month TEXT,reserved_units INTEGER,attempted_at INTEGER)','CREATE TABLE provider_controls (provider TEXT PRIMARY KEY,disabled INTEGER)','CREATE TABLE provider_cache_events (provider TEXT,owner_id TEXT,hit_at INTEGER)','CREATE TABLE provider_cache (cache_key TEXT PRIMARY KEY,owner_id TEXT,payload TEXT,received_at INTEGER,expires_at INTEGER)','CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT)'];const sql=readFileSync('migrations/0012_provider_reconciliation.sql','utf8').split(';').map(x=>x.trim()).filter(Boolean);await db.batch([...schema,...sql].map(x=>db.prepare(x)));env={DB:db,FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:'licensee@example.test',ADMIN_GOOGLE_EMAIL:'licensee@example.test',FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PERIOD_START:new Date(start).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(end).toISOString(),FLIGHTAWARE_MONTHLY_REQUEST_LIMIT:'800',FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS:'400',AUTOMATIC_MONITORING_ENABLED:'false',AERODATABOX_ENABLED:'true',AERODATABOX_BOOTSTRAP_ALLOWED:'true',AERODATABOX_BACKFILL_APPROVED:'true',AERODATABOX_API_KEY:'fake',AERODATABOX_API_HOST:'aerodatabox.p.rapidapi.com',AERODATABOX_MONTHLY_REQUEST_LIMIT:'190',AERODATABOX_MONTHLY_UNIT_LIMIT:'380',AERODATABOX_EXTERNAL_REQUESTS:'0',AERODATABOX_EXTERNAL_UNITS:'0',AERODATABOX_HISTORY_DAYS:'365'} as Env});
 afterAll(async()=>{vi.unstubAllGlobals();await mf?.dispose()});
 it('parses zero and nonzero account-wide usage without retaining provider extras',()=>{
  const zero=parseAccountUsage({total_calls:0,total_pages:0,total_cost:0,total_discount_cost:0,total_successful_calls:0,total_failed_calls:0,resource_details:[]});expect(zero).toMatchObject({total_calls:0,total_pages:0,total_cost:0,total_discount_cost:0,resource_details:[]});
  const nonzero=parseAccountUsage({total_calls:3,total_pages:4,total_cost:.02,total_discount_cost:.01,resource_details:[{operation:'flights',total_resource_calls:3,num_pages:4,resource_cost:.02,successful_resource_calls:2,failed_resource_calls:1,secret:'excluded'}]});expect(nonzero).toMatchObject({total_calls:3,total_pages:4,total_cost:.02,total_discount_cost:.01,resource_details:[{operation:'flights',calls:3,pages:4,cost:.02,successful_calls:2,failed_calls:1}]});expect(JSON.stringify(nonzero)).not.toContain('excluded');expect(()=>parseAccountUsage({total_calls:-1,total_cost:0})).toThrow();
 });
 it('uses the requested account-wide date query without an end parameter',async()=>{
  const at=Date.parse('2026-12-15T12:00:00Z'),configured={...env,FLIGHTAWARE_PERIOD_START:'2026-12-02T00:00:00Z',FLIGHTAWARE_PERIOD_END:'2026-12-30T00:00:00Z',FLIGHTAWARE_USAGE_LOOKBACK_HOURS:'24'};let query='';
  const result=await reconcileFlightAware(configured,at,(async(input)=>{query=String(input);return Response.json({total_calls:0,total_pages:0,total_cost:0,total_discount_cost:0,resource_details:[]})}) as typeof fetch);
  expect(new URL(query).search).toBe('?start=2026-12-01&all_keys=true');expect(result.http_status).toBe(200);expect(result.report).toMatchObject({total_calls:0,total_pages:0,total_cost:0,total_discount_cost:0,resource_details:[]});
 });
 it('requires verified billing boundaries and allows UTC rollover only when explicitly verified',()=>{expect(flightAwarePeriod({} as Env,now)).toBeNull();const x={FLIGHTAWARE_BILLING_TIMEZONE:'UTC',FLIGHTAWARE_AUTO_PERIOD_VERIFIED:'true'} as Env;const p1=flightAwarePeriod(x,Date.parse('2026-12-31T23:59:59Z'))!,p2=flightAwarePeriod(x,Date.parse('2027-01-01T00:00:00Z'))!;expect(p1.end).toBe(p2.start);expect(flightAwarePeriod({...x,FLIGHTAWARE_AUTO_PERIOD_VERIFIED:'false'},now)).toBeNull()});
 it('reconciles all keys conservatively and never lowers a reported high-water mark',async()=>{let query='';const provider=(calls:number,cost:number)=>(async(input:RequestInfo|URL)=>{query=String(input);return Response.json({total_calls:calls,total_cost:cost})}) as typeof fetch;await reconcileFlightAware(env,now,provider(25,.25));expect(query).toContain('all_keys=true');expect(query).toContain('/account/usage?');expect([...new URL(query).searchParams.keys()].sort()).toEqual(['all_keys','start']);expect(new URL(query).searchParams.get('start')).toBe(new Date(p.start).toISOString());const high=await observed(db,'flightaware',p,now);expect(high).toMatchObject({requests:25,units_or_micros:250000});expect(await reserveRequest(db,'u',now+1,800,400,p,0,0,'search',true)).toBe(true);const before=await usage(db,env,now+2);await reconcileFlightAware(env,now+2*minute,provider(0,0));const after=await usage(db,env,now+2*minute+1);expect(after.remaining).toBeLessThanOrEqual(before.remaining);expect((await observed(db,'flightaware',p,now+2*minute))?.units_or_micros).toBe(250000);expect(after.reserved_dollars).toBe(.255);expect(after.usage_checks).toBe(2)});
 it('counts failed usage checks and blocks after stale observations without discarding reservations',async()=>{const before=(await db.prepare('SELECT COUNT(*) n FROM provider_free_requests').first<{n:number}>())!.n;await expect(reconcileFlightAware(env,now+4*minute,(async()=>new Response('sensitive-provider-detail',{status:503})) as typeof fetch)).rejects.toThrow(/^FlightAware usage service unavailable \(HTTP 503\)\.$/);expect((await db.prepare('SELECT COUNT(*) n FROM provider_free_requests').first<{n:number}>())!.n).toBe(before+1);expect(await reserveRequest(db,'u2',now+3*60*minute,800,400,p,0,0,'search',true)).toBe(false);expect((await db.prepare('SELECT COUNT(*) n FROM api_reservations').first<{n:number}>())!.n).toBe(1)});
 it('carries near-boundary reservations into the new period without deleting old data',async()=>{const boundary=now+3*day,period={start:boundary,end:boundary+day};await db.prepare("INSERT INTO api_reservations VALUES ('boundary','u','old',5000,1,?,'search')").bind(boundary-10*minute).run();await db.prepare("INSERT INTO provider_usage_observations VALUES ('flightaware',?,?,?,?,?,?,?)").bind(period.start,period.end,boundary,0,0,boundary+day,'{}').run();const next={...env,FLIGHTAWARE_PERIOD_START:new Date(period.start).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(period.end).toISOString()};expect((await usage(db,next,boundary+1)).requests).toBe(1);expect(await reserveRequest(db,'u2',boundary+1,1,400,period,0,0,'search',true)).toBe(false);expect((await db.prepare("SELECT COUNT(*) n FROM api_reservations WHERE id='boundary'").first<{n:number}>())?.n).toBe(1)});
 it('queries and accounts for a conservative earlier billing boundary',async()=>{const boundary=now+5*day,p2={start:boundary,end:boundary+day},requested={...env,FLIGHTAWARE_PERIOD_START:new Date(p2.start).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(p2.end).toISOString(),FLIGHTAWARE_USAGE_LOOKBACK_HOURS:'26'};let observedUrl='';await reconcileFlightAware(requested,boundary+minute,(async(input)=>{observedUrl=String(input);return Response.json({total_calls:0,total_cost:0})}) as typeof fetch);expect(new URL(observedUrl).searchParams.get('start')).toBe(new Date(p2.start-26*60*minute).toISOString());await db.prepare("INSERT INTO api_reservations VALUES ('lookback','u','old',5000,1,?,'search')").bind(p2.start-25*60*minute).run();const result=await usage(db,requested,boundary+2*minute);expect(result.requests).toBe(1);expect(await reserveRequest(db,'another',boundary+3*minute,800,400,p2,0,0,'search',true,1,26*60*minute)).toBe(false)});
 it('accepts the exact documented and observed hard-limit aliases and rejects conflicts',()=>{
  const date=new Date(now).toUTCString(),responseHeaders=new Headers({'date':date,'x-ratelimit-requests-limit':'1600','x-ratelimit-requests-remaining':'1599','x-ratelimit-requests-reset':'86400','x-ratelimit-api-units-limit':'400','x-ratelimit-api-units-remaining':'398','x-ratelimit-api-units-reset':'2592000','x-rate-limit-rapid-free-plans-hard-limit-limit':'1600','x-rate-limit-rapid-free-plans-hard-limit-remaining':'1599','x-rate-limit-rapid-free-plans-hard-limit-reset':'2592000'});
  const parsed=parseQuotaHeaders(responseHeaders,now);
  expect(parsed.valid).toBe(true);
  expect(parsed.requests?.remaining).toBe(1599);
  expect(parsed.units?.remaining).toBe(398);
  expect(parsed.hard?.remaining).toBe(1599);
  expect(parsed.resetTimestamps?.requests).toBe(Date.parse(date)+86400_000);
  expect(parsed.resetTimestamps?.api_units).toBe(Date.parse(date)+2592000_000);
  expect(parsed.resetTimestamps?.rapidapi_free_plan_requests).toBe(Date.parse(date)+2592000_000);
  expect(parsed.resetAt).toBe(Date.parse(date)+86400_000);
  const lookalike=new Headers(responseHeaders);
  lookalike.delete('x-rate-limit-rapid-free-plans-hard-limit-limit');
  lookalike.delete('x-rate-limit-rapid-free-plans-hard-limit-remaining');
  lookalike.delete('x-rate-limit-rapid-free-plans-hard-limit-reset');
  lookalike.set('x-ratelimit-rapid-free-plans-hard-limit-limit','500000');
  lookalike.set('x-ratelimit-rapid-free-plans-hard-limit-remaining','499999');
  lookalike.set('x-ratelimit-rapid-free-plans-hard-limit-reset','2592000');
  const unverified=parseQuotaHeaders(lookalike,now);
  expect(unverified.hard?.limit).toBe(500000);
  expect(unverified.valid).toBe(true);
  const both=new Headers(responseHeaders);
  both.set('x-ratelimit-rapid-free-plans-hard-limit-limit','500000');
  both.set('x-ratelimit-rapid-free-plans-hard-limit-remaining','499999');
  both.set('x-ratelimit-rapid-free-plans-hard-limit-reset','2592000');
  expect(parseQuotaHeaders(both,now).valid).toBe(false);
  expect(parseQuotaHeaders(both,now).reasons).toContain('rapidapi_free_plan_hard_limit_aliases_conflict');
  const incomplete=new Headers(lookalike); incomplete.delete('x-ratelimit-rapid-free-plans-hard-limit-reset'); expect(parseQuotaHeaders(incomplete,now).valid).toBe(false);
  expect(parseQuotaHeaders(new Headers({...Object.fromEntries(responseHeaders.entries()),date:new Date(now-10*minute).toUTCString()}),now).valid).toBe(false);
 });
 it('rejects conflicting or incomplete API-unit aliases and malformed quota values',()=>{
  const conflicting=new Headers(headers());
  conflicting.set('x-ratelimit-apiunits-limit','400');
  conflicting.set('x-ratelimit-apiunits-remaining','397');
  conflicting.set('x-ratelimit-apiunits-reset','86400');
  const conflict=parseQuotaHeaders(conflicting,now);
  expect(conflict.units).toBeNull();
  expect(conflict.reasons).toContain('api_unit_aliases_conflict');
  expect(conflict.valid).toBe(false);
  const incomplete=new Headers(headers());
  incomplete.set('x-ratelimit-apiunits-limit','400');
  expect(parseQuotaHeaders(incomplete,now).units).toBeNull();
  const malformed=new Headers(headers());
  malformed.set('x-ratelimit-requests-reset','NaN');
  expect(parseQuotaHeaders(malformed,now).requests).toBeNull();
  expect(parseQuotaHeaders(malformed,now).valid).toBe(false);
  expect(parseQuotaHeaders(new Headers({'x-ratelimit-requests-limit':'1600'}),now).valid).toBe(false);
 });
 it('validates quota reset periods independently and rejects expired or exhausted observations',()=>{
  const response=headers(398,86400,2592000,172800),parsed=parseQuotaHeaders(response,now);
  expect(parsed.valid).toBe(true);
  expect(parsed.resetTimestamps?.requests).not.toBe(parsed.resetTimestamps?.api_units);
  expect(parsed.resetTimestamps?.requests).not.toBe(parsed.resetTimestamps?.rapidapi_free_plan_requests);
  const expired=parseQuotaHeaders(response,now,Date.parse(response.get('date')!)+30*day);
  expect(expired.valid).toBe(false);
  expect(expired.resetAt).toBeNull();
  expect(expired.reasons).toContain('quota_reset_expired');
  const exhausted=new Headers(response);
  exhausted.set('x-ratelimit-api-units-remaining','0');
  expect(parseQuotaHeaders(exhausted,now).valid).toBe(false);
  expect(parseQuotaHeaders(exhausted,now).reasons).toContain('quota_exhausted');
 });
 it('fails closed without admin approval, with monitoring enabled, or with mismatched external usage',async()=>{const date=new Date(now-30*day).toISOString().slice(0,10);let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;throw Error('Unexpected live request')}));await expect(bootstrapHistorical(env,{id:'member',role:'member'},'BR52',date,0,0,now)).rejects.toThrow('disabled');await expect(bootstrapHistorical({...env,AUTOMATIC_MONITORING_ENABLED:'true'},{id:'admin',role:'admin'},'BR52',date,0,0,now)).rejects.toThrow('disabled');await expect(bootstrapHistorical(env,{id:'admin',role:'admin'},'BR52',date,1,0,now)).rejects.toThrow('confirmation');expect(calls).toBe(0);vi.unstubAllGlobals()});
 it('permits exactly one concurrently approved bootstrap request and counts it',async()=>{const date=new Date(now-30*day).toISOString().slice(0,10);let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return Response.json([],{headers:headers()})}));const attempts=await Promise.allSettled(Array.from({length:5},()=>bootstrapHistorical(env,{id:'admin',role:'admin'},'BR52',date,0,0,now)));expect(attempts.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(calls).toBe(1);expect((await db.prepare('SELECT COUNT(*) n FROM aerodatabox_reservations').first<{n:number}>())!.n).toBe(1);const state=await historicalUsage(env,Date.now()+1000);expect(state.period_configured).toBe(true);expect(state.requests).toBe(2);expect(state.units).toBe(4);const stored=await db.prepare('SELECT details FROM provider_quota_headers ORDER BY observed_at DESC,rowid DESC LIMIT 1').first<{details:string}>();const metadata=JSON.parse(stored!.details);expect(metadata.header_values['x-ratelimit-requests-reset']).toBe('86400');expect(metadata.header_values['x-ratelimit-api-units-remaining']).toBe('398');expect(metadata.header_values['x-rate-limit-rapid-free-plans-hard-limit-limit']).toBe('1600');vi.unstubAllGlobals()});
 it('returns bootstrap HTTP status, duration, and response Date without a second request',async()=>{const at=Date.now()+2*day,date=new Date(at-30*day).toISOString().slice(0,10);vi.stubGlobal('fetch',vi.fn(async()=>Response.json([],{status:200,headers:headers()})));try{const result=await bootstrapHistorical(env,{id:'admin',role:'admin'},'BR53',date,0,0,at);expect(result.provider_http_status).toBe(200);expect(result.request_duration_ms).toEqual(expect.any(Number));expect(result.response_date).toEqual(expect.any(String));expect(result.message).toContain('Bootstrap completed')}finally{vi.unstubAllGlobals()}});
 it('preserves quota high-water values, pauses for missing headers, and does not renew after expiry',async()=>{const later=Date.now()+2000,metadata={status:200,duration_ms:1};await recordQuotaHeaders(db,headers(380,86398),later,metadata);const high=await historicalUsage(env,later+1);expect(high.units).toBeGreaterThanOrEqual(22);await recordQuotaHeaders(db,headers(398,86397),later+1000,metadata);const lower=await historicalUsage(env,later+1001);expect(lower.units).toBeGreaterThanOrEqual(high.units);expect(await reserveHistorical(db,'u',later+2000,190,20,{start:now-32*day,end:now+day},0,0,true)).toBe(false);await recordQuotaHeaders(db,new Headers(),later+3000,metadata);expect((await historicalUsage(env,later+3001)).period_configured).toBe(false);expect((await historicalUsage(env,now+2*day)).period_configured).toBe(false)});
 it('does not trust otherwise complete quota headers from an unsuccessful response',async()=>{
  const at=Date.now()+10*day;
  const parsed=await recordQuotaHeaders(db,headers(),at,{status:503,duration_ms:17});
  const stored=await db.prepare('SELECT valid,details FROM provider_quota_headers ORDER BY observed_at DESC,rowid DESC LIMIT 1').first<{valid:number;details:string}>();
  expect(parsed.valid).toBe(false);
  expect(parsed.reasons).toContain('response_status_unverified');
  expect(stored?.valid).toBe(0);
  expect(JSON.parse(stored!.details).response_status).toBe(503);
 });
 it('revalidates stored headers without changing the observation or usage accounting',async()=>{
  const observedAt=now+100*day,responseDate=new Date(observedAt).toUTCString(),headerValues={'x-ratelimit-requests-limit':'1600','x-ratelimit-requests-remaining':'1599','x-ratelimit-requests-reset':'2632097','x-ratelimit-api-units-limit':'400','x-ratelimit-api-units-remaining':'398','x-ratelimit-api-units-reset':'2632097','x-ratelimit-rapid-free-plans-hard-limit-limit':'500000','x-ratelimit-rapid-free-plans-hard-limit-remaining':'499999','x-ratelimit-rapid-free-plans-hard-limit-reset':'2632097'},details=JSON.stringify({response_status:200,response_date:responseDate,duration_ms:1510,header_values:headerValues});
  await db.prepare('INSERT INTO provider_quota_headers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind('stored-observation',observedAt,null,1600,1599,2632097,400,398,2632097,null,null,null,0,details).run();
  const before=await db.prepare('SELECT (SELECT COUNT(*) FROM aerodatabox_reservations) reservations,(SELECT COUNT(*) FROM provider_bootstrap_lock) locks').first<{reservations:number;locks:number}>();
  const result=await revalidateLatestQuotaObservation(db,observedAt+1000);
  const after=await db.prepare('SELECT (SELECT COUNT(*) FROM aerodatabox_reservations) reservations,(SELECT COUNT(*) FROM provider_bootstrap_lock) locks').first<{reservations:number;locks:number}>();
  const stored=await db.prepare("SELECT valid,reset_at,details FROM provider_quota_headers WHERE id='stored-observation'").first<{valid:number;reset_at:number|null;details:string}>();
  expect(result).toMatchObject({observation_id:'stored-observation',original_valid:false,response_status:200,revalidation_valid:true,authorization_changed:false});
  expect(result?.reasons).toEqual([]);
  expect((await revalidateLatestQuotaObservation(db,observedAt+32*day))?.revalidation_valid).toBe(false);
  expect(stored).toEqual({valid:0,reset_at:null,details});
  expect(after).toEqual(before);
  const approved=await approveQuotaRevalidation(db,'stored-observation','admin',observedAt+2000);
  expect(approved.observed_at).toBe(observedAt);
  expect(approved.reset_at).toBe(Date.parse(responseDate)+2632097*1000);
  const derived=await db.prepare('SELECT observed_at,valid,details FROM provider_quota_headers WHERE id=?').bind(approved.id).first<{observed_at:number;valid:number;details:string}>();
  expect(derived?.observed_at).toBe(observedAt);expect(derived?.valid).toBe(1);
  expect(JSON.parse(derived!.details).revalidation).toMatchObject({source_observation_id:'stored-observation',approved_by:'admin'});
  expect(await db.prepare("SELECT valid,reset_at,details FROM provider_quota_headers WHERE id='stored-observation'").first()).toEqual(stored);
  await expect(approveQuotaRevalidation(db,'stored-observation','admin',observedAt+3000)).rejects.toThrow();
  expect(await db.prepare('SELECT (SELECT COUNT(*) FROM aerodatabox_reservations) reservations,(SELECT COUNT(*) FROM provider_bootstrap_lock) locks').first()).toEqual(before);
 });
 it('pauses legacy observations at the earliest independent reset',async()=>{
  const at=now+200*day;
  await db.prepare('INSERT INTO provider_quota_headers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind('legacy-distinct-resets',at,at+86400000,1600,1599,1,400,398,86400,500000,499999,86400,1,'{}').run();
  expect((await historicalUsage(env,at+2000)).period_configured).toBe(false);
  expect(await reserveHistorical(db,'test',at+2000,190,380,{start:at-day,end:at+day},0,0,true)).toBe(false);
 });

 it('allows a renewal bootstrap only after a verified reset and never repeats it in that period',async()=>{
  const at=now+300*day,reset=at+3*day,date=new Date(at-30*day).toISOString().slice(0,10),before=(await db.prepare('SELECT COUNT(*) n FROM aerodatabox_reservations').first<{n:number}>())!.n;
  await db.prepare("INSERT INTO provider_quota_headers VALUES ('renewal-evidence',?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(at,reset,1600,1599,3*86400,400,398,3*86400,500000,499999,3*86400,1,'{}').run();await db.prepare("UPDATE provider_bootstrap_lock SET attempted_at=? WHERE provider='aerodatabox'").bind(at).run();
  let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return Response.json([],{headers:headers()})}));
  await expect(bootstrapHistorical(env,{id:'admin',role:'admin'},'BR87',date,0,0,at+25*60*minute)).rejects.toThrow('bootstrap');expect(calls).toBe(0);
  await bootstrapHistorical(env,{id:'admin',role:'admin'},'BR87',date,0,0,reset+minute);expect(calls).toBe(1);
  await expect(bootstrapHistorical(env,{id:'admin',role:'admin'},'BR88',date,0,0,reset+day+minute)).rejects.toThrow('bootstrap');expect(calls).toBe(1);expect((await db.prepare('SELECT COUNT(*) n FROM aerodatabox_reservations').first<{n:number}>())!.n).toBe(before+1);vi.unstubAllGlobals();
 });

 it('uses a conservative rolling budget after fixed FlightAware dates expire without guessing a reset',()=>{
  const at=Date.parse('2027-01-02T12:00:00Z'),configured={...env,FLIGHTAWARE_PERIOD_START:'2026-12-01T00:00:00Z',FLIGHTAWARE_PERIOD_END:'2027-01-01T00:00:00Z'};
  const p=flightAwarePeriod(configured,at)!;
  expect(p.start).toBe(Date.parse('2027-01-02T00:00:00Z')-32*day);
  expect(p.end).toBe(Date.parse('2027-01-03T00:00:00Z'));
  expect(flightAwarePeriod({...configured,FLIGHTAWARE_ROLLING_BUDGET_ENABLED:'false'},at)).toBeNull();
  expect(flightAwarePeriod({...configured,FLIGHTAWARE_PRICE_VERIFIED:'false'},at)).toBeNull();
 });
 it('allows only one automatic historical renewal after every verified reset',async()=>{
  const at=now+400*day,reset=at+3*day;
  await db.prepare("INSERT INTO provider_quota_headers VALUES ('automatic-renewal',?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(at,reset,1600,1599,3*86400,400,398,4*86400,500000,499999,3*86400,1,'{}').run();
  expect(await claimHistoricalRenewal(db,reset+minute*10)).toBe(false);
  const attempts=await Promise.all(Array.from({length:5},()=>claimHistoricalRenewal(db,at+4*day+10*minute)));
  expect(attempts.filter(Boolean)).toHaveLength(1);
  expect(await claimHistoricalRenewal(db,at+5*day)).toBe(false);
 });

 it('excludes only known free account usage calls from paid lookup reports',()=>{
  const report=parseAccountUsage({total_calls:98,total_cost:.19,resource_details:[{operation:'GET /account/usage',total_resource_calls:60,resource_cost:0},{operation:'GET /flights/{ident}',total_resource_calls:38,resource_cost:.19}]});
  expect(paidUsageCalls(report)).toBe(38);
  expect(paidUsageCalls(parseAccountUsage({total_calls:98,total_cost:.19}))).toBe(98);
 });
 it('does not count already reported old local reservations twice, but retains recent attempts',async()=>{
  const at=now+500*day,period={start:at-day,end:at+day};
  await db.prepare("INSERT INTO provider_usage_observations VALUES ('flightaware',?,?,?,?,?,?,?)").bind(period.start,period.end,at,38,190000,at+60*minute,'{}').run();
  await db.batch(Array.from({length:38},(_,i)=>db.prepare('INSERT INTO api_reservations VALUES (?,?,?,?,?,?,?)').bind('paid-accounting-'+i,'seed','old',5000,1,at-60*minute,'search')));
  await db.batch(Array.from({length:60},(_,i)=>db.prepare("INSERT INTO provider_free_requests VALUES (?,'flightaware',?)").bind('free-accounting-'+i,at-60*minute)));
  const configured={...env,FLIGHTAWARE_PERIOD_START:new Date(period.start).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(period.end).toISOString()};
  const initial=await usage(db,configured,at+1);
  expect(initial.requests).toBe(38);expect(initial.remaining).toBe(762);expect(initial.reserved_dollars).toBe(.19);expect(initial.usage_checks).toBe(60);
  expect(await reserveRequest(db,'friend',at+2,800,400,period,0,0,'search',true)).toBe(true);
  expect((await usage(db,configured,at+3)).requests).toBe(39);
 });

 it('does not subtract free calls from an incomplete provider breakdown',()=>{
  const r=parseAccountUsage({total_calls:98,total_cost:.19,resource_details:[{operation:'GET /account/usage',total_resource_calls:60,resource_cost:0}]});
  expect(usageBreakdown(r)).toEqual({complete:false,paid:98,free:null});
 });

});
