import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {lookup,reserveRequest,runScheduled,usage,purgeExpired,getJob} from '../worker/tracking';
import type {Env,User} from '../worker/auth';
import {initializeAchievementBaseline} from '../worker/achievement-sync';
import type {Miniflare as MiniflareType} from 'miniflare';
const enabled=process.env.DQ_D1_TEST==='1';
const safeBudget={FLIGHTAWARE_MONTHLY_REQUEST_LIMIT:'800',FLIGHTAWARE_FLIGHT_REQUEST_LIMIT:'800',FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS:'400',FLIGHTAWARE_EXTERNAL_REQUESTS:'0',FLIGHTAWARE_EXTERNAL_MICROUSD:'0'};
describe.skipIf(!enabled)('tracking against isolated D1',()=>{
 let mf:MiniflareType,db:D1Database;const now=Date.now(),u={id:'admin-test',email:'licensee@example.test',role:'admin'} as const;
 beforeAll(async()=>{const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',d1Databases:['DB']}));db=await mf.getD1Database('DB') as unknown as D1Database;const sql=[
 "CREATE TABLE api_reservations (id TEXT PRIMARY KEY,owner_id TEXT,month TEXT,reserved_microusd INTEGER,reserved_result_sets INTEGER,attempted_at INTEGER,request_kind TEXT DEFAULT 'search')",
 'CREATE TABLE aerodatabox_reservations (id TEXT PRIMARY KEY,owner_id TEXT,month TEXT,reserved_units INTEGER,attempted_at INTEGER)',
 'CREATE TABLE provider_instance_claims (owner_id TEXT,instance_id TEXT,flight_id TEXT UNIQUE)' ,
 'CREATE TABLE historical_instance_claims (owner_id TEXT,instance_key TEXT,flight_id TEXT UNIQUE)',
 'CREATE TABLE provider_controls (provider TEXT PRIMARY KEY,disabled INTEGER)',
 'CREATE TABLE provider_free_requests (id TEXT PRIMARY KEY,provider TEXT,attempted_at INTEGER)',
 'CREATE TABLE provider_usage_observations (provider TEXT,period_start INTEGER,period_end INTEGER,observed_at INTEGER,requests INTEGER,units_or_micros INTEGER,valid_until INTEGER,details TEXT,PRIMARY KEY(provider,period_start,period_end))',
 'CREATE TABLE provider_cache_events (provider TEXT,owner_id TEXT,hit_at INTEGER)',
 'CREATE TABLE historical_provider_snapshots (flight_id TEXT PRIMARY KEY,payload TEXT,received_at INTEGER,expires_at INTEGER)',
 'CREATE TABLE api_cache_hits (month TEXT PRIMARY KEY,count INTEGER)',
 'CREATE TABLE provider_cache (cache_key TEXT PRIMARY KEY,owner_id TEXT,payload TEXT,received_at INTEGER,expires_at INTEGER)',
 'CREATE TABLE provider_locks (cache_key TEXT PRIMARY KEY,claim TEXT,expires_at INTEGER)',
 'CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT,role TEXT,revoked INTEGER)',
 'CREATE TABLE flights (id TEXT PRIMARY KEY,number TEXT,date TEXT,operational TEXT,owner_id TEXT)',
 'CREATE TABLE tracking_jobs (flight_id TEXT PRIMARY KEY,owner_id TEXT,provider TEXT,instance_id TEXT,instance_expires_at INTEGER,next_check_at INTEGER,last_checked_at INTEGER,last_attempt_at INTEGER,claim TEXT,claim_until INTEGER,failures INTEGER DEFAULT 0,monitoring_state TEXT,snapshot TEXT,snapshot_expires_at INTEGER)'];await db.batch(sql.map(x=>db.prepare(x)));await db.prepare("INSERT INTO provider_usage_observations VALUES ('flightaware',?,?,?,?,?,?,?)").bind(now-86400000,now+86400000,now,0,0,now+86400000,'{}').run()});
 afterAll(async()=>{vi.unstubAllGlobals();await mf?.dispose()});
 it('defers existing early jobs without flight or usage requests and preserves stopped jobs',async()=>{
  const at=Date.parse('2027-01-01T12:00:00Z'),date='2027-01-10',opens=Date.parse('2027-01-07T00:00:00Z');
  const fetcher=vi.fn(async()=>{throw Error('Unexpected outbound request')});vi.stubGlobal('fetch',fetcher);
  await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();
  try{
   for(const [id,next] of [['early-unknown',at-1],['early-stopped',null]] as const){
    await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind(id,'F93283',date,'unknown',u.id).run();
    await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state) VALUES (?,?,'flightaware',?,'unavailable')").bind(id,u.id,next).run();
   }
   const env={DB:db,FLIGHT_PROVIDER:'flightaware',AUTOMATIC_MONITORING_ENABLED:'true',FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:'true'} as Env;
   await runScheduled(env,at);
   expect(fetcher).not.toHaveBeenCalled();
   expect(await db.prepare("SELECT next_check_at,monitoring_state FROM tracking_jobs WHERE flight_id='early-unknown'").first()).toEqual({next_check_at:opens,monitoring_state:'awaiting'});
   expect(await db.prepare("SELECT next_check_at FROM tracking_jobs WHERE flight_id='early-stopped'").first()).toEqual({next_check_at:null});
  }finally{await db.prepare("DELETE FROM tracking_jobs WHERE flight_id IN ('early-unknown','early-stopped')").run();await db.prepare("DELETE FROM flights WHERE id IN ('early-unknown','early-stopped')").run();vi.unstubAllGlobals()}
 });
 it('atomically enforces cost and request limits under concurrent reservations',async()=>{const result=await Promise.all(Array.from({length:20},(_,i)=>reserveRequest(db,'user-'+i,now,100,3)));expect(result.filter(Boolean)).toHaveLength(6);let rows=await db.prepare('SELECT COUNT(*) n,SUM(reserved_microusd) c FROM api_reservations').first<{n:number;c:number}>();expect(rows).toEqual({n:6,c:30000});await db.prepare('DELETE FROM api_reservations').run();const limit=await Promise.all(Array.from({length:20},(_,i)=>reserveRequest(db,'u'+i,now,2,400)));expect(limit.filter(Boolean)).toHaveLength(2);await db.prepare('DELETE FROM api_reservations').run()});
 it('stops at 100 attempted calls in one calendar month',async()=>{const start=Date.parse('2025-06-01T00:00:00Z');for(let i=0;i<100;i++)expect(await reserveRequest(db,'user',start+i*61000,100,400)).toBe(true);expect(await reserveRequest(db,'user',start+100*61000,100,400)).toBe(false);await db.prepare('DELETE FROM api_reservations').run()});
 it('deduplicates provider calls, caches responses, counts attempted calls, and honors the kill switch',async()=>{const date=new Date(now).toISOString().slice(0,10);const payload={num_pages:1,flights:[{fa_flight_id:'test-instance',origin:{code_iata:'TPE',timezone:'UTC'},destination:{code_iata:'SFO',timezone:'UTC'},scheduled_out:date+'T12:00:00Z',scheduled_in:date+'T20:00:00Z',cancelled:false,diverted:false}]};let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;await new Promise(r=>setTimeout(r,25));return new Response(JSON.stringify(payload),{status:200})}));const env={DB:db,FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'test',FLIGHTAWARE_MONTHLY_REQUEST_LIMIT:'100',FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS:'400'} as Env;const results=await Promise.allSettled(Array.from({length:8},()=>lookup(env,u,'BR52',date,now)));expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(calls).toBe(1);const cached=await lookup(env,u,'BR52',date,now+100);expect(cached.matches).toHaveLength(1);expect(calls).toBe(1);expect((await usage(db,env,now)).cache_hits).toBe(1);await expect(lookup({...env,FLIGHTAWARE_ENABLED:'false'},u,'BR52',date,now)).rejects.toThrow('disabled');expect(calls).toBe(1);vi.unstubAllGlobals()});
 it('counts failed provider attempts and never retries them',async()=>{const date=new Date(now).toISOString().slice(0,10);let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return new Response('',{status:503})}));const env={DB:db,FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'test'} as Env;const before=(await usage(db,env,now)).requests;await expect(lookup(env,u,'BR53',date,now+2000)).rejects.toThrow('temporarily unavailable');expect(calls).toBe(1);expect((await usage(db,env,now)).requests).toBe(before+1);vi.unstubAllGlobals()});
 it('requires explicit confirmation before attaching an unconfirmed live match',async()=>{const date=new Date(now).toISOString().slice(0,10);const body={num_pages:1,flights:[{fa_flight_id:'new-instance',origin:{code_iata:'TPE',timezone:'UTC'},destination:{code_iata:'SFO',timezone:'UTC'},scheduled_out:date+'T12:00:00Z',scheduled_in:date+'T20:00:00Z'}]};vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(body),{status:200})));await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('unconfirmed','BR54',date,'scheduled',u.id).run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state,failures) VALUES (?,?,?,?,'awaiting',0)").bind('unconfirmed',u.id,'flightaware',now-1).run();const env={DB:db,FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'test'} as Env;expect(await getJob(db,'unconfirmed',u.id)).not.toBeNull();await runScheduled({...env,AUTOMATIC_MONITORING_ENABLED:'true'},now+3000);const j=await db.prepare("SELECT monitoring_state,next_check_at,snapshot FROM tracking_jobs WHERE flight_id='unconfirmed'").first<{monitoring_state:string;next_check_at:number|null;snapshot:string|null}>();expect(j?.monitoring_state).toBe('needs_confirmation');expect(j?.next_check_at).toBeNull();expect(j?.snapshot).toBeNull();vi.unstubAllGlobals()});
 it('reconciles only for due jobs and avoids concurrent or rapid retry checks',async()=>{
  const at=now+121*60000,date=new Date(at).toISOString().slice(0,10);let urls:string[]=[];
  vi.stubGlobal('fetch',vi.fn(async(input)=>{urls.push(String(input));if(String(input).includes('/account/usage')){await new Promise(resolve=>setTimeout(resolve,20));return Response.json({total_calls:0,total_cost:0})}return Response.json({num_pages:1,flights:[]})}));
  const env={DB:db,FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),AUTOMATIC_MONITORING_ENABLED:'true'} as Env;
  await runScheduled({...env,AUTOMATIC_MONITORING_ENABLED:'false'},at);expect(urls).toHaveLength(0);
  await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('reconcile-due','BR67',date,'scheduled',u.id).run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state) VALUES (?,?,'flightaware',?,'awaiting')").bind('reconcile-due',u.id,at-1).run();
  await Promise.all([runScheduled(env,at),runScheduled(env,at)]);expect(urls.filter(x=>x.includes('/account/usage'))).toHaveLength(1);expect(urls.filter(x=>x.includes('/flights/'))).toHaveLength(1);expect(urls[0]).toContain('all_keys=true');
  await db.prepare("DELETE FROM tracking_jobs WHERE flight_id='reconcile-due'").run();await db.prepare("DELETE FROM flights WHERE id='reconcile-due'").run();vi.unstubAllGlobals();
 });
 it('fails closed for missing and malformed automatic switches while still purging',async()=>{
  let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;throw Error('Unexpected outbound request')}));
  await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();
  await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('closed','DQ124','2025-01-15','scheduled',u.id).run();
  await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state) VALUES (?,?,'mock',?,'awaiting')").bind('closed',u.id,now-1).run();
  for(const value of [undefined,'','false','TRUE','yes',' true ']){
   const env={DB:db,FLIGHT_PROVIDER:'mock',AUTOMATIC_MONITORING_ENABLED:value,FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:value} as Env;
   await runScheduled(env,now);expect((await db.prepare("SELECT monitoring_state FROM tracking_jobs WHERE flight_id='closed'").first<{monitoring_state:string}>())?.monitoring_state).toBe('awaiting');
  }
  for(const value of [undefined,'','false','TRUE','yes',' true ']){
   const env={DB:db,FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:value} as Env;
   await runScheduled(env,now);
  }
  const base={DB:db,FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString()} as Env;
  for(const change of [{FLIGHTAWARE_ENABLED:'false'},{FLIGHTAWARE_LICENSE_CONFIRMED:undefined},{FLIGHTAWARE_API_KEY:undefined},{FLIGHTAWARE_PERIOD_END:new Date(now-1).toISOString()}])await runScheduled({...base,...change},now);
  expect(calls).toBe(0);await db.prepare("DELETE FROM tracking_jobs WHERE flight_id='closed'").run();vi.unstubAllGlobals();
 });
 it('pauses automatic monitoring while still allowing expired snapshot cleanup',async()=>{await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('paused','DQ124','2025-01-15','scheduled',u.id).run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state,snapshot,snapshot_expires_at) VALUES (?,?,?,?,'awaiting','{}',?)").bind('paused',u.id,'mock',now-1,now-1).run();await runScheduled({DB:db,FLIGHT_PROVIDER:'mock',AUTOMATIC_MONITORING_ENABLED:'false'} as Env,now);const row=await db.prepare("SELECT monitoring_state,snapshot,next_check_at FROM tracking_jobs WHERE flight_id='paused'").first<{monitoring_state:string;snapshot:string|null;next_check_at:number}>();expect(row).toEqual({monitoring_state:'awaiting',snapshot:null,next_check_at:now-1});await db.prepare("DELETE FROM tracking_jobs WHERE flight_id='paused'").run()});
 it('never runs mock-provider jobs automatically and still expires snapshots',async()=>{await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('flight','DQ124','2025-01-15','scheduled',u.id).run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state,failures) VALUES (?,?,?,?,'awaiting',0)").bind('flight',u.id,'mock',now-1).run();const env={DB:db,FLIGHT_PROVIDER:'mock',AUTOMATIC_MONITORING_ENABLED:'true'} as Env;await Promise.all([runScheduled(env,now),runScheduled(env,now)]);const j=await db.prepare('SELECT monitoring_state,next_check_at,snapshot,last_checked_at FROM tracking_jobs WHERE flight_id=?').bind('flight').first<{monitoring_state:string;next_check_at:number|null;snapshot:string;last_checked_at:number}>();expect(j?.monitoring_state).toBe('awaiting');expect(j?.next_check_at).toBe(now-1);expect(j?.snapshot).toBeNull();expect(j?.last_checked_at).toBeNull();await db.prepare("UPDATE tracking_jobs SET snapshot='{}',snapshot_expires_at=?,instance_id='restricted-id',instance_expires_at=? WHERE flight_id='flight'").bind(now+1000,now+1000).run();await purgeExpired(db,now+1001);const expired=await db.prepare("SELECT snapshot,instance_id,next_check_at FROM tracking_jobs WHERE flight_id='flight'").first<{snapshot:string|null;instance_id:string|null;next_check_at:number|null}>();expect(expired?.snapshot).toBeNull();expect(expired?.instance_id).toBeNull();expect(expired?.next_check_at).toBeNull()});
 it('performs one final gate arrival check after runway landing',async()=>{
  const start=now+3600000,end=start+3600000,date=new Date(start).toISOString().slice(0,10),at=start+7200000;let calls=0,arrived=false;
  const payload=()=>({num_pages:1,flights:[{fa_flight_id:'lifecycle-id',origin:{code_iata:'AAA',timezone:'UTC'},destination:{code_iata:'BBB',timezone:'UTC'},scheduled_out:new Date(start).toISOString(),scheduled_in:new Date(end).toISOString(),actual_off:new Date(start+1000).toISOString(),actual_on:new Date(end).toISOString(),actual_in:arrived?new Date(at+3600000).toISOString():null}]});
  vi.stubGlobal('fetch',vi.fn(async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,20));return Response.json(payload())}));
  await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('lifecycle','BR78',date,'scheduled',u.id).run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,instance_id,instance_expires_at,next_check_at,monitoring_state,failures) VALUES (?,?,'flightaware','lifecycle-id',?,?,'active',0)").bind('lifecycle',u.id,at+86400000,at-1).run();
  const env={DB:db,FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),AUTOMATIC_MONITORING_ENABLED:'true'} as Env;
  await Promise.all([runScheduled(env,at),runScheduled(env,at)]);let job=await db.prepare("SELECT monitoring_state,next_check_at,snapshot FROM tracking_jobs WHERE flight_id='lifecycle'").first<{monitoring_state:string;next_check_at:number|null;snapshot:string}>();expect(calls).toBe(1);expect(job?.monitoring_state).toBe('active');expect(job?.next_check_at).toBe(at+3600000);expect(JSON.parse(job!.snapshot).actual_arrival).toBeNull();
  await runScheduled(env,at+1800000);expect(calls).toBe(1);arrived=true;await runScheduled(env,at+3600000);job=await db.prepare("SELECT monitoring_state,next_check_at,snapshot FROM tracking_jobs WHERE flight_id='lifecycle'").first();expect(calls).toBe(2);expect(job?.monitoring_state).toBe('complete');expect(job?.next_check_at).toBeNull();await runScheduled(env,at+3*3600000);expect(calls).toBe(2);await db.prepare("DELETE FROM tracking_jobs WHERE flight_id='lifecycle'").run();await db.prepare("DELETE FROM flights WHERE id='lifecycle'").run();vi.unstubAllGlobals();
 });

 it('backs off a failed scheduled reconciliation and blocks stale-budget lookups',async()=>{
  const at=now+5*3600000,date=new Date(at).toISOString().slice(0,10);let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return new Response('',{status:503})}));
  await db.prepare('UPDATE provider_usage_observations SET valid_until=? WHERE provider=?').bind(at-1,'flightaware').run();await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('reconcile-failure','BR89',date,'scheduled',u.id).run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state,failures) VALUES (?,?,'flightaware',?,'active',0)").bind('reconcile-failure',u.id,at-1).run();
  const env={DB:db,FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),AUTOMATIC_MONITORING_ENABLED:'true'} as Env;
  await runScheduled(env,at);expect(calls).toBe(1);await runScheduled(env,at+15*60000);expect(calls).toBe(1);const job=await db.prepare("SELECT failures,monitoring_state FROM tracking_jobs WHERE flight_id='reconcile-failure'").first<{failures:number;monitoring_state:string}>();expect(job?.failures).toBe(2);expect(job?.monitoring_state).toBe('unavailable');
  await db.prepare("DELETE FROM tracking_jobs WHERE flight_id='reconcile-failure'").run();await db.prepare("DELETE FROM flights WHERE id='reconcile-failure'").run();vi.unstubAllGlobals();
 });

 it('fails closed for missing or malformed budget limits and external offsets',async()=>{
  const at=now+7*3600000,date=new Date(at).toISOString().slice(0,10);let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;throw Error('unexpected network')}));
  await db.prepare('UPDATE provider_usage_observations SET valid_until=? WHERE provider=?').bind(now+86400000,'flightaware').run();
  const env={...safeBudget,DB:db,FLIGHT_PROVIDER:'flightaware',FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString()} as Env;
  for(const change of [{FLIGHTAWARE_MONTHLY_REQUEST_LIMIT:undefined},{FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS:'oops'},{FLIGHTAWARE_FLIGHT_REQUEST_LIMIT:undefined},{FLIGHTAWARE_EXTERNAL_REQUESTS:undefined},{FLIGHTAWARE_EXTERNAL_MICROUSD:'bad'}])await expect(lookup({...env,...change},u,'BR90',date,at)).rejects.toThrow();
  expect(calls).toBe(0);vi.unstubAllGlobals();
 });

 it('emergency shutdown and deleted-flight joins prevent scheduled outbound calls',async()=>{
  const at=now+8*3600000,date=new Date(at).toISOString().slice(0,10);let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;throw Error('unexpected provider request')}));
  await db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,0)').bind(u.id,u.email,'admin').run();await db.prepare('INSERT INTO flights VALUES (?,?,?,?,?)').bind('stopped','BR93',date,'scheduled',u.id).run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state,failures) VALUES (?,?,'flightaware',?,'active',0)").bind('stopped',u.id,at-1).run();await db.prepare("INSERT INTO provider_controls VALUES ('flightaware',1)").run();
  const env={...safeBudget,DB:db,FLIGHT_PROVIDER:'flightaware',FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:u.email,ADMIN_GOOGLE_EMAIL:u.email,FLIGHTAWARE_API_KEY:'fake',FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:'true',FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString(),AUTOMATIC_MONITORING_ENABLED:'true'} as Env;
  await runScheduled(env,at);expect(calls).toBe(0);await db.prepare("DELETE FROM provider_controls WHERE provider='flightaware'").run();await db.prepare("DELETE FROM flights WHERE id='stopped'").run();await db.prepare("UPDATE tracking_jobs SET next_check_at=? WHERE flight_id='stopped'").bind(at-1).run();await runScheduled(env,at+3600000);expect(calls).toBe(0);await db.prepare("DELETE FROM tracking_jobs WHERE flight_id='stopped'").run();vi.unstubAllGlobals();
 });


 it('renews expired usage on authorized manual searches without bypassing budgets',async()=>{
  const at=now+12*3600000;
  const date=new Date(at).toISOString().slice(0,10);

  const env={
   DB:db,
   ...safeBudget,
   FLIGHT_PROVIDER:'flightaware',
   FLIGHTAWARE_ENABLED:'true',
   FLIGHTAWARE_LICENSE_CONFIRMED:'true',
   FLIGHTAWARE_LICENSEE_EMAIL:u.email,
   ADMIN_GOOGLE_EMAIL:u.email,
   FLIGHTAWARE_API_KEY:'fake',
   FLIGHTAWARE_PRICE_VERIFIED:'true',
   FLIGHTAWARE_RECONCILIATION_ENABLED:'true',
   FLIGHTAWARE_ON_DEMAND_RECONCILIATION_ENABLED:'true',
   FLIGHTAWARE_SHARED_APPROVED:'true',
   FLIGHTAWARE_HISTORY_APPROVED:'true',
   FLIGHTAWARE_PERIOD_START:new Date(now-86400000).toISOString(),
   FLIGHTAWARE_PERIOD_END:new Date(now+86400000).toISOString()
  } as Env;

  const member={
   id:'on-demand-member',
   email:'member@example.test',
   role:'member'
  } as const;

  let usageCalls=0, flightCalls=0, unavailable=false;

  vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL)=>{
   const url=String(input);

   if(url.includes('/account/usage')){
    usageCalls++;

    if(unavailable){
     return new Response('',{status:503});
    }

    return Response.json({total_calls:0,total_cost:0});
   }

   flightCalls++;

   return Response.json({
    num_pages:1,
    flights:[{
     fa_flight_id:'on-demand-instance',
     origin:{code_iata:'TPE',timezone:'UTC'},
     destination:{code_iata:'DFW',timezone:'UTC'},
     scheduled_out:date+'T12:00:00Z',
     scheduled_in:date+'T23:00:00Z'
    }]
   });
  }));

  try {
   await db.prepare(
    "UPDATE provider_usage_observations SET valid_until=? WHERE provider='flightaware'"
   ).bind(at-1).run();

   // Disabled feature must retain the original fail-closed behavior.
   await expect(lookup({
    ...env,
    FLIGHTAWARE_ON_DEMAND_RECONCILIATION_ENABLED:'false'
   },member,'BR991',date,at,false)).rejects.toThrow();

   expect(usageCalls).toBe(0);
   expect(flightCalls).toBe(0);

   // Member search automatically verifies expired usage.
   await lookup(env,member,'BR991',date,at,false);
   expect(usageCalls).toBe(1);
   expect(flightCalls).toBe(1);

   // Another search reuses the valid account observation.
   await lookup(env,member,'BR992',date,at+1000,false);
   expect(usageCalls).toBe(1);
   expect(flightCalls).toBe(2);

   // Expired observation plus provider outage blocks paid requests.
   unavailable=true;
   const later=at+3*3600000;

   await expect(
    lookup(env,member,'BR993',date,later,false)
   ).rejects.toThrow();

   expect(usageCalls).toBe(2);
   expect(flightCalls).toBe(2);

   // Repeated search honors the one-hour failure cooldown.
   await expect(
    lookup(env,member,'BR994',date,later+1000,false)
   ).rejects.toThrow();

   expect(usageCalls).toBe(2);
   expect(flightCalls).toBe(2);

  } finally {
   vi.unstubAllGlobals();
  }
 });


 describe('achievement baseline monitoring safety',()=>{
   beforeAll(async()=>{
     await db.prepare(`
       CREATE TABLE achievement_legacy_accounts (
         user_id TEXT PRIMARY KEY,
         migrated_at INTEGER
       )
     `).run();

     await db.prepare(`
       INSERT INTO achievement_legacy_accounts
       VALUES ('pending-baseline',NULL),
              ('finished-baseline',12345)
     `).run();
   });

   it('does not load airport assets for new accounts',async()=>{
     const fetchAssets=vi.fn(async()=>{
       throw Error('Unexpected asset request');
     });

     const env={
       DB:db,
       ASSETS:{fetch:fetchAssets} as unknown as Fetcher
     } as Env;

     await initializeAchievementBaseline(
       env,'new-account',now
     );

     expect(fetchAssets).not.toHaveBeenCalled();
   });

   it('does not repeat initialization for migrated accounts',async()=>{
     const fetchAssets=vi.fn(async()=>{
       throw Error('Unexpected asset request');
     });

     const env={
       DB:db,
       ASSETS:{fetch:fetchAssets} as unknown as Fetcher
     } as Env;

     await initializeAchievementBaseline(
       env,'finished-baseline',now
     );

     expect(fetchAssets).not.toHaveBeenCalled();
   });

   it('rejects failed initialization without marking the account migrated',async()=>{
     const fetchAssets=vi.fn(async()=>
       new Response('',{status:503})
     );

     const env={
       DB:db,
       ASSETS:{fetch:fetchAssets} as unknown as Fetcher
     } as Env;

     await expect(
       initializeAchievementBaseline(
         env,'pending-baseline',now
       )
     ).rejects.toThrow(
       'Achievement initialization unavailable.'
     );

     expect(fetchAssets).toHaveBeenCalledTimes(1);

     const row=await db.prepare(`
       SELECT migrated_at
       FROM achievement_legacy_accounts
       WHERE user_id=?
     `).bind('pending-baseline').first();

     expect(row?.migrated_at).toBeNull();
   });
 });

});
