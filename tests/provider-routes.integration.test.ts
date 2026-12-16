import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import worker from '../worker/index';
import {digest,type Env} from '../worker/auth';
import {purgeExpired,runScheduled} from '../worker/tracking';
import type {Miniflare as MiniflareType} from 'miniflare';
const safeBudget={FLIGHTAWARE_MONTHLY_REQUEST_LIMIT:'800',FLIGHTAWARE_FLIGHT_REQUEST_LIMIT:'800',FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS:'400',FLIGHTAWARE_EXTERNAL_REQUESTS:'0',FLIGHTAWARE_EXTERNAL_MICROUSD:'0'};
describe.skipIf(process.env.DQ_D1_TEST!=='1')('provider routes on isolated D1',()=>{
 let mf:MiniflareType,db:D1Database,env:Env;const admin='test-admin-token',member='test-member-token',email='licensee@example.test',day=new Date().toISOString().slice(0,10);
 const request=(path:string,token:string,body?:unknown)=>worker.fetch(new Request('http://localhost'+path,{method:body?'POST':'GET',headers:{Cookie:'dq_session='+token,Origin:'http://localhost','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}) as never,env);
 beforeAll(async()=>{const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',d1Databases:['DB']}));db=await mf.getD1Database('DB') as unknown as D1Database;const schema=["CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT,name TEXT,role TEXT,revoked INTEGER)","CREATE TABLE sessions (token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER)","CREATE TABLE flights (id TEXT PRIMARY KEY,number TEXT,date TEXT,airline TEXT,origin TEXT,destination TEXT,operational TEXT,departure_delay INTEGER,arrival_delay INTEGER,notes TEXT,created_at TEXT,updated_at TEXT)"];const migration=['migrations/0003_flight_tracking.sql','migrations/0005_provider_history.sql','migrations/0006_aerodatabox.sql','migrations/0007_provider_claims.sql','migrations/0008_usage_detail.sql','migrations/0009_personal_diaries.sql','migrations/0012_provider_reconciliation.sql','migrations/0014_development_flight_marker.sql','migrations/0015_manual_flight_times.sql','migrations/0016_flight_field_overrides.sql','migrations/0020_achievement_unlocks.sql','migrations/0021_achievement_legacy.sql','migrations/0022_achievement_notifications.sql','migrations/0024_monitoring_history.sql'].map(p=>readFileSync(p,'utf8')).join('\n').replace(/^--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);await db.batch([...schema,...migration,'CREATE TABLE privacy_review_pending (user_id TEXT PRIMARY KEY)'].map(sql=>db.prepare(sql)));await db.prepare('INSERT INTO users VALUES (?,?,?,?,0),(?,?,?,?,0)').bind('admin',email,'Admin','admin','member','member@example.test','Member','owner').run();await db.prepare('INSERT INTO sessions VALUES (?,?,?),(?,?,?)').bind(await digest(admin),'admin',Date.now()+1000000,await digest(member),'member',Date.now()+1000000).run();env={DB:db,ASSETS:{fetch:async()=>Response.json({TPE:{country:'TW',city:'Taipei',lat:1,lon:1},IAH:{country:'US',city:'Houston',lat:2,lon:2},SFO:{country:'US',city:'San Francisco',lat:3,lon:3}})} as unknown as Fetcher,FLIGHTAWARE_PERIOD_START:new Date(Date.now()-86400000).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(Date.now()+86400000).toISOString(),AERODATABOX_PERIOD_START:new Date(Date.now()-86400000).toISOString(),AERODATABOX_PERIOD_END:new Date(Date.now()+86400000).toISOString(),FLIGHTAWARE_PRICE_VERIFIED:'true',FLIGHTAWARE_RECONCILIATION_ENABLED:'true',FLIGHT_PROVIDER:'flightaware',...safeBudget,FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_LICENSEE_EMAIL:email,ADMIN_GOOGLE_EMAIL:email,FLIGHTAWARE_API_KEY:'fake-test-key'} as Env;const start=Date.parse(env.FLIGHTAWARE_PERIOD_START!),end=Date.parse(env.FLIGHTAWARE_PERIOD_END!);await db.prepare("INSERT INTO provider_usage_observations VALUES ('flightaware',?,?,?,?,?,?,?)").bind(start,end,Date.now(),0,0,end,'{}').run()});
 afterAll(async()=>{vi.unstubAllGlobals();await mf?.dispose()});
 it('restricts monitoring and provider controls to administrators without external requests',async()=>{
  const external=vi.fn(async()=>{throw Error('Unexpected external request')});vi.stubGlobal('fetch',external);
  try{
   expect((await request('/api/admin/monitoring',member)).status).toBe(403);
   expect((await request('/api/admin/monitoring',admin)).status).toBe(200);
   for(const provider of ['flightaware','aerodatabox']){
    const path='/api/admin/providers/'+provider;
    expect((await request(path+'/disable',member,{})).status).toBe(403);
    expect((await request(path+'/disable',admin,{})).status).toBe(200);
    expect((await request(path+'/enable',member,{confirm:'RESUME PROVIDER'})).status).toBe(403);
    expect((await request(path+'/enable',admin,{})).status).toBe(400);
    expect((await request(path+'/enable',admin,{confirm:'RESUME PROVIDER'})).status).toBe(200);
    expect(await db.prepare('SELECT disabled FROM provider_controls WHERE provider=?').bind(provider).first()).toMatchObject({disabled:0});
   }
   expect(external).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
 });


 it('reports emergency stops and blocks direct searches without outbound calls',async()=>{
  const external=vi.fn(async()=>{throw Error('Unexpected external request')});
  vi.stubGlobal('fetch',external);
  try{
   for(const provider of ['flightaware','aerodatabox'] as const){
    const path='/api/admin/providers/'+provider;
    expect((await request(path+'/disable',admin,{})).status).toBe(200);
    const warnings=await request('/api/provider-warnings',admin);
    expect(warnings.status).toBe(200);
    const data=await warnings.json() as {banners:Record<string,{stopped:boolean}>};
    expect(data.banners[provider].stopped).toBe(true);
    const date=provider==='flightaware'?day:new Date(Date.now()-30*86400000).toISOString().slice(0,10);
    const result=await request('/api/flights/search',admin,{number:'BR9876',date,search_anyway:true});
    expect(result.status).toBe(503);
    expect(await result.json()).toMatchObject({error:expect.stringContaining('emergency switch')});
    expect((await request(path+'/enable',admin,{confirm:'RESUME PROVIDER'})).status).toBe(200);
   }
   expect(external).not.toHaveBeenCalled();
  }finally{
   await db.prepare('UPDATE provider_controls SET disabled=0').run();
   vi.unstubAllGlobals();
  }
 });

 async function seedAchievementHistory(
   owner:string,id:string,delay:number
 ){
   await db.prepare(`
     INSERT INTO flights (
       id,number,date,airline,origin,destination,
       operational,departure_delay,arrival_delay,
       notes,created_at,updated_at,owner_id
     ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
   `).bind(
     id,id,'2024-01-01','BR','TPE','SFO',
     'landed',delay,0,'','now','now',owner
   ).run();
 }

 async function walkingBronze(owner:string){
   return db.prepare(`
     SELECT achievement_id,level,source
     FROM achievement_unlocks
     WHERE user_id=?
       AND achievement_id='Walking Might Be Faster'
       AND level=1
   `).bind(owner).first();
 }


 it('confirms a fake match without sharing provider data with other members',async()=>{let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return new Response(JSON.stringify({num_pages:1,flights:[{fa_flight_id:'fake-instance',operator_iata:'BR',origin:{code_iata:'TPE',timezone:'UTC'},destination:{code_iata:'SFO',timezone:'UTC'},scheduled_out:day+'T12:00:00Z',scheduled_in:day+'T20:00:00Z'}]}),{status:200})}));const search=await request('/api/flights/search',admin,{number:'BR52',date:day});expect(search.status).toBe(200);expect((await search.json() as {matches:unknown[]}).matches).toHaveLength(1);expect(calls).toBe(1);const denied=await request('/api/flights/provider-confirm',member,{number:'BR52',date:day,index:0});expect(denied.status).toBe(400);const saved=await request('/api/flights/provider-confirm',admin,{number:'BR52',date:day,index:0});expect(saved.status).toBe(201);const mine=await (await request('/api/flights',admin)).json() as {tracking:{snapshot:{origin:string}}}[];expect(mine[0].tracking.snapshot.origin).toBe('TPE');const shared=await (await request('/api/flights',member)).json() as {origin:string;tracking?:unknown}[];expect(shared).toHaveLength(0);expect((await request('/api/flights/provider-confirm',admin,{number:'BR52',date:day,index:0})).status).toBe(409);const off={...env,FLIGHTAWARE_ENABLED:'false'};const hidden=await worker.fetch(new Request('http://localhost/api/flights',{headers:{Cookie:'dq_session='+admin}}) as never,off);expect((await hidden.json() as {tracking?:unknown}[])[0].tracking).toBeUndefined();expect(calls).toBe(1)});
 it('attaches a selected match to an existing waiting flight without replacing manual fields',async()=>{const now=Date.now(),id='11111111-1111-4111-8111-111111111111',selected={number:'BR53',date:day,instance_id:'other-fake-instance',airline:'BR',origin:'TPE',destination:'SFO',operational:'scheduled',departure_delay:null,arrival_delay:null,notes:'',scheduled_departure:new Date(now+3600000).toISOString()};await db.prepare('INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,'BR53',day,'Manual Airline','','','unknown',null,null,'my note','now','now','admin').run();await db.prepare("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state) VALUES (?,?,?,?,'needs_confirmation')").bind(id,'admin','flightaware',null).run();await db.prepare('INSERT INTO provider_cache VALUES (?,?,?,?,?)').bind('admin:BR53:'+day,'admin',JSON.stringify([selected]),now,now+3600000).run();const pending=await request('/api/flights/'+id+'/pending-cache',admin);expect(pending.status).toBe(200);expect((await pending.json() as {matches:unknown[]}).matches).toHaveLength(1);expect((await request('/api/flights/'+id+'/pending-cache',member)).status).toBe(404);await db.prepare('UPDATE provider_cache SET expires_at=? WHERE cache_key=?').bind(now-1,'admin:BR53:'+day).run();expect((await (await request('/api/flights/'+id+'/pending-cache',admin)).json() as {expired:boolean}).expired).toBe(true);await db.prepare('UPDATE provider_cache SET expires_at=? WHERE cache_key=?').bind(now+3600000,'admin:BR53:'+day).run();const response=await request('/api/flights/provider-confirm',admin,{number:'BR53',date:day,index:0,flight_id:id});expect(response.status).toBe(200);const row=await db.prepare('SELECT airline,notes FROM flights WHERE id=?').bind(id).first<{airline:string;notes:string}>();expect(row).toEqual({airline:'Manual Airline',notes:'my note'});const job=await db.prepare('SELECT instance_id,monitoring_state FROM tracking_jobs WHERE flight_id=?').bind(id).first<{instance_id:string;monitoring_state:string}>();expect(job?.instance_id).toBe('other-fake-instance');expect(job?.monitoring_state).toBe('active')});

 it('shares a confirmed completed flight and keeps approved history after snapshots expire',async()=>{let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return new Response(JSON.stringify({num_pages:1,flights:[{fa_flight_id:'shared-instance',operator_iata:'BR',origin:{code_iata:'TPE',timezone:'UTC'},destination:{code_iata:'SFO',timezone:'UTC'},scheduled_out:day+'T12:00:00Z',actual_out:day+'T17:00:00Z',scheduled_in:day+'T20:00:00Z',actual_in:day+'T20:00:00Z'}]}),{status:200})}));const shared={...env,FLIGHTAWARE_SHARED_APPROVED:'true',FLIGHTAWARE_HISTORY_APPROVED:'true'};const run=(path:string,token:string,body?:unknown)=>worker.fetch(new Request('http://localhost'+path,{method:body?'POST':'GET',headers:{Cookie:'dq_session='+token,Origin:'http://localhost','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}) as never,shared);expect((await run('/api/flights/search',member,{number:'BR54',date:day})).status).toBe(200);expect((await run('/api/flights/search',admin,{number:'BR54',date:day})).status).toBe(200);expect(calls).toBe(1);
await seedAchievementHistory(
  'member','achievement-confirm-history',0
);
expect(await walkingBronze('member')).toBeNull();
const saved=await run('/api/flights/provider-confirm',member,{number:'BR54',date:day,index:0});expect(saved.status).toBe(201);const id=(await saved.json() as {id:string}).id;
expect(await walkingBronze('member')).toMatchObject({
  achievement_id:'Walking Might Be Faster',
  level:1,
  source:'earned',
});
expect(calls).toBe(1);

await db.prepare(
  'DELETE FROM flights WHERE id=?'
).bind('achievement-confirm-history').run();

await purgeExpired(db,Date.now()+86400001);expect((await (await run('/api/flights',admin)).json() as {id:string}[]).some(x=>x.id===id)).toBe(false);const rows=await (await run('/api/flights',member)).json() as {id:string;origin:string;operational:string;departure_delay:number}[];const flight=rows.find(x=>x.id===id);expect(flight?.origin).toBe('TPE');expect(flight?.operational).toBe('landed');expect(flight?.departure_delay).toBe(300);expect((await db.prepare('SELECT source FROM flight_provenance WHERE flight_id=?').bind(id).first<{source:string}>())?.source).toBe('flightaware')});

 it('reuses one provider result and monitoring update for two independent diaries',async()=>{const now=Date.now(),shared={...env,AUTOMATIC_MONITORING_ENABLED:'true',FLIGHTAWARE_SHARED_APPROVED:'true',FLIGHTAWARE_HISTORY_APPROVED:'true'};let calls=0,landed=false;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return new Response(JSON.stringify({num_pages:1,flights:[{fa_flight_id:'same-instance',operator_iata:'BR',origin:{code_iata:'TPE',timezone:'UTC'},destination:{code_iata:'SFO',timezone:'UTC'},scheduled_out:day+'T12:00:00Z',scheduled_in:day+'T20:00:00Z',...(landed?{actual_out:day+'T12:45:00Z',actual_in:day+'T20:00:00Z'}:{})}]}),{status:200})}));const run=(path:string,token:string,method:string,body?:unknown)=>worker.fetch(new Request('http://localhost'+path,{method,headers:{Cookie:'dq_session='+token,Origin:'http://localhost','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}) as never,shared);expect((await run('/api/flights/search',member,'POST',{number:'BR55',date:day})).status).toBe(200);expect((await run('/api/flights/search',admin,'POST',{number:'BR55',date:day})).status).toBe(200);expect(calls).toBe(1);const first=await run('/api/flights/provider-confirm',member,'POST',{number:'BR55',date:day,index:0}),second=await run('/api/flights/provider-confirm',admin,'POST',{number:'BR55',date:day,index:0});expect(first.status).toBe(201);expect(second.status).toBe(201);const id1=(await first.json() as {id:string}).id,id2=(await second.json() as {id:string}).id;await db.prepare('DELETE FROM provider_cache').run();const currentResponse=await run('/api/flights',member,'GET');
expect(currentResponse.status).toBe(200);
const currentFlights=await currentResponse.json() as Record<string,unknown>[];
const current=currentFlights.find(f=>f.id===id1);
expect(current).toBeDefined();
const correction=await run('/api/flights/'+id1,member,'PATCH',{
 ...current,
 departure_delay:52,
 airline:'Manual Airline',
 notes:'my correction'
});
expect(correction.status).toBe(200);
const overrides=await db.prepare(
 "SELECT field,kind,value_json FROM flight_field_overrides WHERE flight_id=?"
).bind(id1).all();
expect(overrides.results).toEqual(expect.arrayContaining([
 expect.objectContaining({
  field:'departure_delay',kind:'manual',value_json:'52'
 }),
 expect.objectContaining({
  field:'airline',kind:'manual',value_json:JSON.stringify('Manual Airline')
 })
]));await db.prepare('UPDATE tracking_jobs SET next_check_at=? WHERE flight_id IN (?,?)').bind(now-1,id1,id2).run();
await seedAchievementHistory(
  'member','achievement-monitor-member',280
);
await seedAchievementHistory(
  'admin','achievement-monitor-admin',330
);


for(const owner of ['member','admin']){
  await seedAchievementHistory(
    owner,'achievement-extra-'+owner,90
  );
}

const readBronze=async(owner:string)=>db.prepare(`
  SELECT achievement_id,level,source
  FROM achievement_unlocks
  WHERE user_id=?
    AND achievement_id='Déjà Vu'
    AND level=1
`).bind(owner).first();

expect(await readBronze('member')).toBeNull();
expect(await readBronze('admin')).toBeNull();
landed=true;await runScheduled(shared,now+61000);expect(calls).toBe(2);

for(const owner of ['member','admin']){
  expect(await readBronze(owner)).toMatchObject({
    achievement_id:'Déjà Vu',
    level:1,
    source:'earned',
  });
}

await db.prepare(
  'DELETE FROM flights WHERE id IN (?,?)'
).bind(
  'achievement-monitor-member',
  'achievement-monitor-admin'
).run();

const jobs=await db.prepare('SELECT monitoring_state FROM tracking_jobs WHERE flight_id IN (?,?) ORDER BY flight_id').bind(id1,id2).all<{monitoring_state:string}>();expect(jobs.results.map(x=>x.monitoring_state)).toEqual(['complete','complete']);const saved=await db.prepare('SELECT COUNT(*) n FROM flights WHERE id IN (?,?) AND operational=\'landed\' AND departure_delay=45').bind(id1,id2).first<{n:number}>();expect(saved?.n).toBe(1);expect(await db.prepare('SELECT departure_delay,airline,notes FROM flights WHERE id=?').bind(id1).first()).toEqual({departure_delay:52,airline:'Manual Airline',notes:'my correction'});expect((await run('/api/flights/'+id1,member,'DELETE')).status).toBe(200);expect((await db.prepare('SELECT id FROM flights WHERE id=?').bind(id2).first())).not.toBeNull();vi.unstubAllGlobals()});
 it('monitors a future flight, persists a pending choice, and attaches only a cached owner-selected match',async()=>{
  const base=Date.now(),date=new Date(base+7*86400000).toISOString().slice(0,10),later=base+5*86400000,periodStart=base-86400000,periodEnd=base+30*86400000;const shared={...env,AUTOMATIC_MONITORING_ENABLED:'true',FLIGHTAWARE_PERIOD_START:new Date(periodStart).toISOString(),FLIGHTAWARE_PERIOD_END:new Date(periodEnd).toISOString()};
  await db.prepare("INSERT INTO provider_usage_observations VALUES ('flightaware',?,?,?,?,?,?,?)").bind(periodStart,periodEnd,later,0,0,periodEnd,'{}').run();
  let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;return new Response(JSON.stringify({num_pages:1,flights:[{fa_flight_id:'pending-test-instance',operator_iata:'AA',origin:{code_iata:'DFW',timezone:'UTC'},destination:{code_iata:'IAH',timezone:'UTC'},scheduled_out:date+'T12:00:00Z',scheduled_in:date+'T14:00:00Z'}]}),{status:200})}));
  const call=(path:string,token:string,method='GET',body?:unknown)=>worker.fetch(new Request('http://localhost'+path,{method,headers:{Cookie:'dq_session='+token,Origin:'http://localhost','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}) as never,shared);
  const created=await call('/api/flights',admin,'POST',{number:'AA111',date,airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null,notes:'private note'});expect(created.status).toBe(201);const id=(await created.json() as {id:string}).id;expect(calls).toBe(0);
  await db.prepare('UPDATE sessions SET expires_at=?').bind(later+86400000).run();await db.prepare('UPDATE tracking_jobs SET next_check_at=NULL WHERE flight_id<>?').bind(id).run();await db.prepare('UPDATE tracking_jobs SET next_check_at=? WHERE flight_id=?').bind(later-1,id).run();const clock=vi.spyOn(Date,'now').mockReturnValue(later);try{
   await runScheduled(shared,later);expect(calls).toBe(1);const job=await db.prepare('SELECT monitoring_state,next_check_at FROM tracking_jobs WHERE flight_id=?').bind(id).first();expect(job).toEqual({monitoring_state:'needs_confirmation',next_check_at:null});
   const own=await (await call('/api/flights',admin)).json() as {id:string;tracking?:{state:string}}[];expect(own.find(f=>f.id===id)?.tracking?.state).toBe('needs_confirmation');expect((await call('/api/flights/'+id+'/pending-cache',member)).status).toBe(404);
   const cached=await (await call('/api/flights/'+id+'/pending-cache',admin)).json() as {matches:unknown[];expired:boolean};expect(cached.expired).toBe(false);expect(cached.matches).toHaveLength(1);expect(calls).toBe(1);
   const confirmed=await call('/api/flights/provider-confirm',admin,'POST',{number:'AA111',date,index:0,flight_id:id,source:'flightaware'});expect(confirmed.status).toBe(200);expect((await confirmed.json() as {id:string}).id).toBe(id);expect(calls).toBe(1);expect(await db.prepare('SELECT COUNT(*) n FROM flights WHERE owner_id=? AND number=?').bind('admin','AA111').first()).toEqual({n:1});expect(await db.prepare('SELECT notes FROM flights WHERE id=?').bind(id).first()).toEqual({notes:'private note'});expect(await db.prepare('SELECT monitoring_state FROM tracking_jobs WHERE flight_id=?').bind(id).first()).toEqual({monitoring_state:'active'});
  }finally{clock.mockRestore();vi.unstubAllGlobals()}
 });
 it('revalidates saved AeroDataBox quota headers for admins without changing accounting or making provider calls',async()=>{
  const observedAt=Date.now(),id='route-revalidation-observation',details=JSON.stringify({response_status:200,response_date:new Date(observedAt).toUTCString(),duration_ms:1510,header_values:{'x-ratelimit-requests-limit':'1600','x-ratelimit-requests-remaining':'1599','x-ratelimit-requests-reset':'2632097','x-ratelimit-api-units-limit':'400','x-ratelimit-api-units-remaining':'398','x-ratelimit-api-units-reset':'2632097','x-ratelimit-rapid-free-plans-hard-limit-limit':'500000','x-ratelimit-rapid-free-plans-hard-limit-remaining':'499999','x-ratelimit-rapid-free-plans-hard-limit-reset':'2632097'}});
  await db.prepare('INSERT INTO provider_quota_headers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,observedAt,null,1600,1599,2632097,400,398,2632097,null,null,null,0,details).run();
  const before=await db.prepare('SELECT (SELECT COUNT(*) FROM provider_quota_headers) observations,(SELECT COUNT(*) FROM aerodatabox_reservations) reservations').first<{observations:number;reservations:number}>();
  const response=await request('/api/admin/providers/aerodatabox/revalidate',admin,{});
  const value=await response.json() as {observation:{observation_id:string;revalidation_valid:boolean;authorization_changed:boolean;reasons:string[]}};
  const denied=await request('/api/admin/providers/aerodatabox/revalidate',member,{});
  const after=await db.prepare('SELECT (SELECT COUNT(*) FROM provider_quota_headers) observations,(SELECT COUNT(*) FROM aerodatabox_reservations) reservations').first<{observations:number;reservations:number}>();
  const stored=await db.prepare("SELECT valid,details FROM provider_quota_headers WHERE id=?").bind(id).first<{valid:number;details:string}>();
  expect(response.status).toBe(200);
  expect(value.observation).toMatchObject({observation_id:id,revalidation_valid:true,authorization_changed:false});
  expect(value.observation.reasons).toEqual([]);
  expect(denied.status).toBe(403);
  expect(after).toEqual(before);
  expect(stored).toEqual({valid:0,details});
  const payload={observation_id:id,confirm:'APPROVE STORED QUOTA'};
  expect((await request('/api/admin/providers/aerodatabox/approve-revalidation',member,payload)).status).toBe(403);
  expect((await request('/api/admin/providers/aerodatabox/approve-revalidation',admin,{observation_id:id})).status).toBe(400);
  const approved=await request('/api/admin/providers/aerodatabox/approve-revalidation',admin,payload);
  expect(approved.status).toBe(200);
  expect((await request('/api/admin/providers/aerodatabox/approve-revalidation',admin,payload)).status).toBe(409);
  expect(await db.prepare('SELECT valid,details FROM provider_quota_headers WHERE id=?').bind(id).first()).toEqual(stored);

 });

 it('returns 429 with Retry-After while permitting cached results and reports budget thresholds',async()=>{
  await db.prepare('DELETE FROM api_reservations').run();const at=Date.now();let calls=0;vi.stubGlobal('fetch',vi.fn(async()=>{calls++;throw Error('unexpected outbound request')}));
  const rows=Array.from({length:640},(_,i)=>db.prepare("INSERT INTO api_reservations VALUES (?,?,?,?,?,?,?)").bind('warning-'+i,'seed-'+i,'test',5000,1,at-120000,'search'));await db.batch(rows);
  let w=await (await request('/api/provider-warnings',member)).json() as {flightaware:number};expect(w.flightaware).toBe(80);
  await db.batch(Array.from({length:80},(_,i)=>db.prepare("INSERT INTO api_reservations VALUES (?,?,?,?,?,?,?)").bind('warning-more-'+i,'more-'+i,'test',5000,1,at-120000,'search')));w=await (await request('/api/provider-warnings',member)).json() as {flightaware:number};expect(w.flightaware).toBe(90);const dashboard=await request('/api/admin/usage',admin);expect(dashboard.status).toBe(200);const reported=await dashboard.json() as {consumption_ratio:number;warning_level:number;config_enabled:boolean;users:{manual_requests:number}[]};expect(reported.consumption_ratio).toBeGreaterThanOrEqual(.9);expect(reported.warning_level).toBe(90);expect(reported.config_enabled).toBe(true);expect(reported.users.some(x=>x.manual_requests>0)).toBe(true);expect((await request('/api/admin/usage',member)).status).toBe(403);
  await db.batch(Array.from({length:3},(_,i)=>db.prepare("INSERT INTO api_reservations VALUES (?,?,?,?,?,?,?)").bind('rate-'+i,'admin','test',5000,1,at,'search')));
  const cachedKey=`admin:BR91:${day}`;await db.prepare('INSERT INTO provider_cache VALUES (?,?,?,?,?)').bind(cachedKey,'admin','[]',at,at+3600000).run();
  expect((await request('/api/flights/search',admin,{number:'BR91',date:day})).status).toBe(200);
  const denied=await request('/api/flights/search',admin,{number:'BR92',date:day});expect(denied.status).toBe(429);expect(Number(denied.headers.get('Retry-After'))).toBeGreaterThan(0);expect((await denied.json() as {error:string}).error).toBe('不要催啦，催了也不會比較快飛！航班查詢太頻繁，請稍後再試；您也可以手動輸入。');expect(calls).toBe(0);vi.unstubAllGlobals();
 });

});
