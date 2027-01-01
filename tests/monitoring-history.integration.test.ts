import {describe,it,expect,beforeAll,afterAll} from 'vitest';
import {readFileSync} from 'node:fs';
import type {Miniflare as MiniflareType} from 'miniflare';
import {
 recordMonitoringEvent,
 pruneMonitoringHistory,
 monitoringFlights,
 monitoringTimeline
} from '../worker/monitoring-history';

describe.skipIf(process.env.DQ_D1_TEST!=='1')(
 'Monitoring history on isolated D1',()=>{
 let mf:MiniflareType;
 let db:D1Database;
 const now=Date.now();
 const day=86400000;

 beforeAll(async()=>{
  const {Miniflare,convertV4MiniflareOptions}
   =await import('miniflare');

  mf=new Miniflare(convertV4MiniflareOptions({
   modules:true,
   script:'export default {fetch(){return new Response("ok")}}',
   d1Databases:['DB']
  }));

  db=await mf.getD1Database('DB') as unknown as D1Database;

  const schema=[
   `CREATE TABLE flights (
    id TEXT PRIMARY KEY,
    number TEXT,
    date TEXT,
    development_seed TEXT
   )`,
   `CREATE TABLE tracking_jobs (
    flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE,
    next_check_at INTEGER,
    monitoring_state TEXT,
    failures INTEGER,
    last_attempt_at INTEGER,
    owner_id TEXT,
    provider TEXT,
    instance_id TEXT,
    instance_expires_at INTEGER
   )`
  ];

  const migration=readFileSync(
   'migrations/0024_monitoring_history.sql','utf8'
  ).split(';').map(s=>s.trim()).filter(Boolean);

  await db.batch(
   [...schema,...migration].map(s=>db.prepare(s))
  );
 });

 afterAll(async()=>{await mf?.dispose()});

 async function seed(id:string,fictional=false){
  await db.prepare(
   'INSERT INTO flights VALUES (?,?,?,?)'
  ).bind(id,'BR52','2026-12-16',
   fictional?'test':null).run();

  await db.prepare(
   'INSERT INTO tracking_jobs (flight_id,next_check_at,monitoring_state,failures,last_attempt_at) VALUES (?,?,?,?,?)'
  ).bind(id,now+3600000,'active',0,now).run();
 }

 it('records automatic successful checks',async()=>{
  await seed('success');
  await recordMonitoringEvent(
   db,'success',now,false,'updated'
  );
  expect(await monitoringTimeline(db,'success',now))
   .toMatchObject([{
    mode:'automatic',
    outcome:'updated',
    state:'active',
    failures:0,
    next_check_at:now+3600000
   }]);
 });

 it('records manual cached and unchanged results',async()=>{
  await seed('cached');
  await recordMonitoringEvent(
   db,'cached',now-1000,true,'cached'
  );
  await recordMonitoringEvent(
   db,'cached',now,true,'unchanged'
  );
  const events=await monitoringTimeline(db,'cached',now);
  expect(events).toMatchObject([
   {mode:'manual',outcome:'unchanged'},
   {mode:'manual',outcome:'cached'}
  ]);
 });

 it('preserves failure count and retry time',async()=>{
  await seed('failure');
  await db.prepare(
   `UPDATE tracking_jobs SET failures=2,
    monitoring_state='unavailable',next_check_at=?
    WHERE flight_id='failure'`
  ).bind(now+7200000).run();

  await recordMonitoringEvent(
   db,'failure',now,false,'failed'
  );

  expect(await monitoringTimeline(db,'failure',now))
   .toMatchObject([{
    outcome:'failed',
    failures:2,
    state:'unavailable',
    next_check_at:now+7200000
   }]);
 });

 it('retains completed flight history',async()=>{
  await seed('complete');
  await db.prepare(
   `UPDATE tracking_jobs SET monitoring_state='complete',
    next_check_at=NULL WHERE flight_id='complete'`
  ).run();

  await recordMonitoringEvent(
   db,'complete',now,false,'updated'
  );

  expect(await monitoringTimeline(db,'complete',now))
   .toMatchObject([{
    state:'complete',
    next_check_at:null
   }]);

  expect(await monitoringFlights(db,now))
   .toEqual(expect.arrayContaining([
    expect.objectContaining({flight_id:'complete'})
   ]));
 });

 it('excludes development flights',async()=>{
  await seed('fictional',true);
  await recordMonitoringEvent(
   db,'fictional',now,false,'updated'
  );
  expect(await monitoringTimeline(db,'fictional',now))
   .toEqual([]);
  expect(await monitoringFlights(db,now))
   .not.toEqual(expect.arrayContaining([
    expect.objectContaining({flight_id:'fictional'})
   ]));
 });

 it('filters and removes events older than 30 days',async()=>{
  await seed('retention');
  await recordMonitoringEvent(
   db,'retention',now-31*day,false,'updated'
  );
  await recordMonitoringEvent(
   db,'retention',now-day,false,'updated'
  );

  expect(await monitoringTimeline(db,'retention',now))
   .toHaveLength(1);

  await pruneMonitoringHistory(db,now);

  const result=await db.prepare(
   `SELECT COUNT(*) AS n FROM monitoring_events
    WHERE flight_id='retention'`
  ).first();

  expect(result).toMatchObject({n:1});
 });

 it('removes monitoring events with deleted flights',async()=>{
  await seed('deleted');
  await recordMonitoringEvent(
   db,'deleted',now,false,'updated'
  );

  await db.prepare(
   "DELETE FROM flights WHERE id='deleted'"
  ).run();

  expect(await db.prepare(
   "SELECT id FROM monitoring_events WHERE flight_id='deleted'"
  ).first()).toBeNull();
 });

 it('limits timelines to 100 events',async()=>{
  await seed('limit');

  for(let i=0;i<105;i++){
   await recordMonitoringEvent(
    db,'limit',now-i*1000,false,'updated'
   );
  }

  expect(await monitoringTimeline(db,'limit',now))
   .toHaveLength(100);
 },30000);
 it('groups only approved, unexpired confirmed shared instances, preserving member IDs',async()=>{
  for(const id of ['group-a','group-b','group-other','group-expired','group-unconfirmed'])await seed(id);
  for(const [id,owner,instance,expiry] of [
   ['group-a','member-a','same-instance',now+day],
   ['group-b','member-b','same-instance',now+day],
   ['group-other','member-c','different-instance',now+day],
   ['group-expired','member-d','same-instance',now-1],
   ['group-unconfirmed','member-e',null,null]
  ])await db.prepare("UPDATE tracking_jobs SET owner_id=?,provider='flightaware',instance_id=?,instance_expires_at=? WHERE flight_id=?").bind(owner,instance,expiry,id).run();
  const rows=await monitoringFlights(db,now,true);
  const get=(id:string)=>rows.find(row=>row.flight_id===id);
  expect(get('group-a')?.group_id).toBe('group-a');
  expect(get('group-b')?.group_id).toBe('group-a');
  expect(get('group-b')?.owner_id).toBe('member-b');
  for(const id of ['group-other','group-expired','group-unconfirmed'])expect(get(id)?.group_id).toBe(id);
  expect(get('group-a')).not.toHaveProperty('shared_instance');
  expect((await monitoringFlights(db,now,false)).find(row=>row.flight_id==='group-b')?.group_id).toBe('group-b');
 });

});
