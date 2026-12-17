import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {reserveRequest} from '../worker/tracking';
import {reserveHistorical} from '../worker/historical';
import {period} from '../worker/budget';
import {manualRetryAfter} from '../worker/manual-rate';
import type {Env} from '../worker/auth';
import type {Miniflare as MiniflareType} from 'miniflare';
describe.skipIf(process.env.DQ_D1_TEST!=='1')('global provider budgets on isolated D1',()=>{
 let mf:MiniflareType,db:D1Database;const now=Date.now(),p={start:now-86400000,end:now+86400000};
 beforeAll(async()=>{const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',d1Databases:['DB']}));db=await mf.getD1Database('DB') as unknown as D1Database;await db.batch(['CREATE TABLE api_reservations (id TEXT PRIMARY KEY,owner_id TEXT,month TEXT,reserved_microusd INTEGER,reserved_result_sets INTEGER,attempted_at INTEGER,request_kind TEXT)', 'CREATE TABLE aerodatabox_reservations (id TEXT PRIMARY KEY,owner_id TEXT,month TEXT,reserved_units INTEGER,attempted_at INTEGER)','CREATE TABLE provider_controls (provider TEXT PRIMARY KEY,disabled INTEGER)','CREATE TABLE provider_free_requests (id TEXT PRIMARY KEY,provider TEXT,attempted_at INTEGER)','CREATE TABLE provider_usage_observations (provider TEXT,period_start INTEGER,period_end INTEGER,observed_at INTEGER,requests INTEGER,units_or_micros INTEGER,valid_until INTEGER,details TEXT)','CREATE TABLE provider_quota_headers (id TEXT,observed_at INTEGER,reset_at INTEGER,request_limit INTEGER,request_remaining INTEGER,request_reset INTEGER,unit_limit INTEGER,unit_remaining INTEGER,unit_reset INTEGER,hard_limit INTEGER,hard_remaining INTEGER,hard_reset INTEGER,valid INTEGER,details TEXT)'].map(s=>db.prepare(s)))});
 afterAll(async()=>{await mf?.dispose()});
 it('shares 800 requests and exact $4 across three users under concurrency',async()=>{const rows=Array.from({length:799},(_,i)=>db.prepare('INSERT INTO api_reservations VALUES (?,?,?,?,?,?,?)').bind('f'+i,'seed-user-'+i,'old',5000,1,now-120000,'search'));await db.batch(rows);const attempts=await Promise.all(Array.from({length:12},(_,i)=>reserveRequest(db,'user'+i%3,now,800,400,p)));expect(attempts.filter(Boolean)).toHaveLength(1);expect(await db.prepare('SELECT COUNT(*) n,SUM(reserved_microusd) cost FROM api_reservations').first()).toEqual({n:800,cost:4000000});expect(await reserveRequest(db,'another',now+61000,800,400,p)).toBe(false)});
 it('atomically limits a controlled test to one billable lookup',async()=>{const p2={start:now+2*86400000,end:now+3*86400000};const attempts=await Promise.all(Array.from({length:12},(_,i)=>reserveRequest(db,'u'+i,p2.start+100,800,400,p2,0,0,'search',false,1)));expect(attempts.filter(Boolean)).toHaveLength(1)});
 it('independently shares 380 historical units with an atomic reservation',async()=>{const rows=Array.from({length:189},(_,i)=>db.prepare('INSERT INTO aerodatabox_reservations VALUES (?,?,?,?,?)').bind('a'+i,'seed-user-'+i,'old',2,now-120000));await db.batch(rows);const attempts=await Promise.all(Array.from({length:9},(_,i)=>reserveHistorical(db,'user'+i%3,now,190,380,p)));expect(attempts.filter(Boolean)).toHaveLength(1);expect(await db.prepare('SELECT COUNT(*) n,SUM(reserved_units) units FROM aerodatabox_reservations').first()).toEqual({n:190,units:380});expect(await reserveHistorical(db,'another',now+2000,190,380,p)).toBe(false)});
 it('uses period boundaries and counts external usage without borrowing another provider quota',async()=>{const next={start:p.end,end:p.end+86400000};expect(await reserveRequest(db,'user0',next.start,800,400,next,799,3995000)).toBe(true);expect(await reserveRequest(db,'user1',next.start+61000,800,400,next,799,3995000)).toBe(false);expect(await reserveHistorical(db,'user1',next.start,190,380,next,0,0)).toBe(true);expect(period({} as Env,'AERODATABOX',now)).toBeNull();expect(period({AERODATABOX_PERIOD_START:new Date(p.start).toISOString(),AERODATABOX_PERIOD_END:new Date(p.end).toISOString()} as Env,'AERODATABOX',p.end)).toBeNull()});
 it('atomically combines manual requests across providers without counting monitoring',async()=>{
  const at=now+10*86400000,window={start:at-86400000,end:at+86400000};
  const tries=await Promise.all(Array.from({length:8},(_,i)=>i%2?reserveRequest(db,'rate-user',at,800,400,window,0,0,'search'):reserveHistorical(db,'rate-user',at,190,380,window)));
  expect(tries.filter(Boolean)).toHaveLength(3);expect(await manualRetryAfter(db,'rate-user',at)).toBe(60);expect(await reserveRequest(db,'rate-user',at+1,800,400,window,0,0,'monitoring')).toBe(true);
  for(let i=1;i<=7;i++)expect(await reserveRequest(db,'long-rate',at+i*61000,800,400,window,0,0,'search')).toBe(true);
  for(let i=8;i<=10;i++)expect(await reserveHistorical(db,'long-rate',at+i*61000,190,380,window)).toBe(true);
  expect(await reserveRequest(db,'long-rate',at+10*61000+2000,800,400,window,0,0,'search')).toBe(false);expect(await manualRetryAfter(db,'long-rate',at+10*61000+2000)).toBeGreaterThan(0);
 });


 it('reconciles overlapping historical usage and protects the last two units',async()=>{
  const at=now+100*86400000, window={start:at-86400000,end:at+86400000};
  await db.batch(Array.from({length:88},(_,i)=>db.prepare('INSERT INTO aerodatabox_reservations VALUES (?,?,?,?,?)').bind('reconcile-'+i,'seed-'+i,'old',2,at-600000)));
  await db.prepare('INSERT INTO provider_quota_headers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind('reconcile',at,window.end,1600,1510,86400,400,220,86400,500000,499910,86400,1,'{}').run();
  expect(await reserveHistorical(db,'reconcile-user',at+1000,91,182,window,2,4,true)).toBe(true);
  expect(await reserveHistorical(db,'reconcile-user2',at+3000,91,182,window,2,4,true)).toBe(false);
  expect(await reserveHistorical(db,'reconcile-user3',at+5000,190,380,window,2,4,true)).toBe(true);
 });
});
