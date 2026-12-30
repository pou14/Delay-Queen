import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import type {Miniflare as MiniflareType} from 'miniflare';
import worker from '../worker/index';
import {digest,type Env} from '../worker/auth';
const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',admin='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
describe.skipIf(process.env.DQ_D1_TEST!=='1')('individual diaries and privacy on D1',()=>{
 let mf:MiniflareType,db:D1Database,env:Env;const now=Date.now(),headers=(id:string)=>({Cookie:`dq_session=${id}`,Origin:'http://localhost','Content-Type':'application/json'}),call=(path:string,id:string,method='GET',body?:unknown)=>worker.fetch(new Request('http://localhost'+path,{method,headers:headers(id),...(body?{body:JSON.stringify(body)}:{})}) as never,env);const f=(n:string)=>({number:n,date:'2025-01-15',airline:'Airline',origin:'TPE',destination:'IAH',operational:'landed',departure_delay:30,arrival_delay:2,notes:'Private note'});let aid='',bid='';
 beforeAll(async()=>{const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("ok")}}',d1Databases:['DB']}));db=await mf.getD1Database('DB') as unknown as D1Database;const schema=['CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT,name TEXT,role TEXT,revoked INTEGER)','CREATE TABLE sessions (token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER)','CREATE TABLE flights (id TEXT PRIMARY KEY,number TEXT,date TEXT,airline TEXT,origin TEXT,destination TEXT,operational TEXT,departure_delay INTEGER,arrival_delay INTEGER,notes TEXT,created_at TEXT,updated_at TEXT)'];const migrations=['0003_flight_tracking.sql','0005_provider_history.sql','0006_aerodatabox.sql','0007_provider_claims.sql','0008_usage_detail.sql','0009_personal_diaries.sql','0012_provider_reconciliation.sql','0015_manual_flight_times.sql','0016_flight_field_overrides.sql','0020_achievement_unlocks.sql','0021_achievement_legacy.sql','0022_achievement_notifications.sql'].map(p=>readFileSync('migrations/'+p,'utf8')).join('\n').replace(/^--.*$/gm,'').split(';').map(x=>x.trim()).filter(Boolean);await db.batch([...schema,...migrations,'CREATE TABLE privacy_review_pending (user_id TEXT PRIMARY KEY)'].map(x=>db.prepare(x)));for(const [id,role] of [[a,'owner'],[b,'owner'],[admin,'admin']]){await db.prepare('INSERT INTO users VALUES (?,?,?,?,0)').bind(id,id+'@test','Traveler',role).run();await db.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await digest(id),id,now+86400000).run()}env={DB:db,FLIGHT_PROVIDER:'mock',ASSETS:{fetch:async()=>Response.json({TPE:{country:'TW',city:'Taipei',lat:1,lon:1},IAH:{country:'US',city:'Houston',lat:2,lon:2}})} as unknown as Fetcher} as Env});
 beforeAll(async()=>{await db.prepare('ALTER TABLE flights ADD COLUMN development_seed TEXT').run()});
 afterAll(async()=>{await mf?.dispose()});
 it('lists and explicitly assigns an existing unowned record without revealing other diaries',async()=>{const legacy='dddddddd-dddd-4ddd-8ddd-dddddddddddd';await db.prepare("INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(legacy,'DQ777','2024-01-01','','','','unknown',null,null,'','now','now').run();expect(await (await call('/api/flights',admin)).json()).toEqual([]);expect((await call('/api/admin/unassigned',a)).status).toBe(403);const listed=await (await call('/api/admin/unassigned',admin)).json() as {id:string}[];expect(listed.map(x=>x.id)).toContain(legacy);expect((await call('/api/admin/unassigned/'+legacy,admin,'POST',{owner_id:b})).status).toBe(200);expect((await (await call('/api/flights',b)).json() as {id:string}[]).some(x=>x.id===legacy)).toBe(true);expect((await call('/api/flights/'+legacy,b,'DELETE')).status).toBe(200)});
 it('keeps records, mutations, refresh and export private even from admin',async()=>{const ra=await call('/api/flights',a,'POST',f('DQ100')),rb=await call('/api/flights',b,'POST',f('DQ100'));expect(ra.status).toBe(201);expect(rb.status).toBe(201);aid=(await ra.json() as {id:string}).id;bid=(await rb.json() as {id:string}).id;expect((await (await call('/api/flights',a)).json() as {id:string}[]).map(x=>x.id)).toEqual([aid]);expect(await (await call('/api/flights',admin)).json()).toEqual([]);expect((await call('/api/flights/'+bid,a,'PATCH',f('DQ101'))).status).toBe(409);expect((await call('/api/flights/'+bid,a,'DELETE')).status).toBe(404);expect((await call('/api/flights/'+bid+'/refresh',a,'POST',{})).status).toBe(404);expect(JSON.stringify(await (await call('/api/export',admin)).json())).not.toContain('DQ100');expect((await call('/api/flights',a,'POST',f('DQ100'))).status).toBe(409);expect((await call('/api/flights/'+aid,a,'DELETE')).status).toBe(200);expect((await (await call('/api/flights',b)).json() as unknown[])).toHaveLength(1)});
 it('persists one-time privacy confirmation across refreshed and separate sessions',async()=>{const device='separate-device-a';await db.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await digest(device),a,now+86400000).run();await db.prepare('INSERT OR IGNORE INTO privacy_review_pending (user_id) VALUES (?)').bind(a).run();expect((await (await call('/api/profile',a)).json() as {requires_confirmation:boolean}).requires_confirmation).toBe(true);expect((await (await call('/api/profile',device)).json() as {requires_confirmation:boolean}).requires_confirmation).toBe(true);const choices={display_name:'Aye',avatar:'👑',leaderboard:false,share_history:false};expect((await call('/api/profile',a,'PATCH',choices)).status).toBe(200);for(const token of [a,device])expect(await (await call('/api/profile',token)).json()).toMatchObject({display_name:'Aye',leaderboard:0,share_history:0,requires_confirmation:false});await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(device)).run()});
 it('ranks delay minutes and delayed flights while enforcing history-only privacy',async()=>{for(let i=0;i<4;i++)expect((await call('/api/flights',b,'POST',f('DQ10'+(i+1)))).status).toBe(201);await call('/api/flights',b,'POST',{...f('DQ300'),date:'2099-01-01',operational:'scheduled'});const profile={display_name:'Bee',avatar:'👑',leaderboard:true,share_history:false};expect((await call('/api/profile',b,'PATCH',profile)).status).toBe(200);let board=await (await call('/api/leaderboard?category=waiting&year=2025',a)).json() as {entries:{name:string;completed:number;waiting:number;delayed:number;rank:number;value:number}[]};expect(board.entries[0]).toMatchObject({name:'Bee',completed:5,waiting:150,delayed:5,rank:1,value:150});const delayBoard=await (await call('/api/leaderboard?category=delayed&year=2025',a)).json() as typeof board;expect(delayBoard.entries[0]).toMatchObject({completed:5,waiting:150,delayed:5,rank:1,value:5});expect(JSON.stringify(board)).not.toContain('@test');expect((await call('/api/friends/'+b+'/history',a)).status).toBe(404);await call('/api/profile',b,'PATCH',{...profile,share_history:true});expect((await call('/api/friends/'+b+'/history',a)).status).toBe(404);const shared=JSON.stringify(await (await call('/api/admin/members/'+b+'/history',admin)).json());expect(shared).toContain('DQ100');expect(shared).not.toContain('DQ300');expect(shared).not.toContain('Private note');for(const kind of ['map','achievements','wrapped'])expect((await call('/api/friends/'+b+'/'+kind,a)).status).toBe(404);expect((await call('/api/leaderboard?category=delayRate',a)).status).toBe(400);expect((await call('/api/leaderboard?category=completed',a)).status).toBe(400);const profileA={...profile,display_name:'Aye',share_history:true};await call('/api/profile',a,'PATCH',profileA);board=await (await call('/api/leaderboard?category=delayed&year=2025',a)).json() as typeof board;expect(board.entries.find(x=>x.name==='Aye')).toMatchObject({completed:0,delayed:0,rank:2,value:0});await call('/api/flights',a,'POST',f('DQ900'));board=await (await call('/api/leaderboard?category=delayed&year=2025',a)).json() as typeof board;expect(board.entries.find(x=>x.name==='Aye')).toMatchObject({completed:1,delayed:1,rank:2,value:1});for(let i=1;i<5;i++)await call('/api/flights',a,'POST',f('DQ90'+i));board=await (await call('/api/leaderboard?category=delayed&year=2025',a)).json() as typeof board;expect(board.entries.map(x=>x.rank)).toEqual([1,1]);await call('/api/profile',b,'PATCH',{...profile,leaderboard:false,share_history:true});board=await (await call('/api/leaderboard?category=delayed',a)).json() as typeof board;expect(board.entries.map(x=>x.name)).toEqual(['Aye'])});

 it('keeps fictional development flights out of exports and friends history',async()=>{
  const profile={display_name:'Bee',avatar:'👑',leaderboard:true,share_history:true};
  expect((await call('/api/profile',b,'PATCH',profile)).status).toBe(200);
  const baselineHistory=await (await call(`/api/admin/members/${b}/history?year=2025`,admin)).json() as {flights:unknown[]};
  const baselineBoard=await (await call('/api/leaderboard?year=2025',a)).json() as {entries:{id:string;completed:number}[]};
  const baselineCompleted=baselineBoard.entries.find(entry=>entry.id===b)?.completed;
  const response=await call('/api/flights',b,'POST',f('DQ123'));expect(response.status).toBe(201);
  const {id}=await response.json() as {id:string};
  await db.prepare("UPDATE flights SET development_seed='test-fixture' WHERE id=?").bind(id).run();
  const own=await (await call('/api/flights',b)).json() as {id:string;development_seed?:string}[];
  expect(own.find(item=>item.id===id)?.development_seed).toBe('test-fixture');
  const remoteFlights=await worker.fetch(new Request('https://app.example/api/flights',{headers:headers(b)}) as never,env);
  expect((await remoteFlights.json() as {id:string}[]).some(item=>item.id===id)).toBe(false);
  expect(await db.prepare('SELECT id FROM flights WHERE id=?').bind(id).first()).toBeTruthy();
  const board=await (await call('/api/leaderboard?year=2025',a)).json() as {entries:{id:string;completed:number}[]};
  expect(board.entries.find(entry=>entry.id===b)?.completed).toBe(baselineCompleted);
  const shared=JSON.stringify(await (await call('/api/admin/members/'+b+'/history',admin)).json());
  expect(shared).not.toContain('DQ123');
  const sharedHistory=await (await call(`/api/admin/members/${b}/history?year=2025`,admin)).json() as {flights:unknown[]};
  expect(sharedHistory.flights).toHaveLength(baselineHistory.flights.length);
  const ownerHistory=await (await call(`/api/friends/${b}/history?year=2025&preview=development`,b)).json() as {can_preview_development:boolean;development_preview:boolean;flights:{number:string;development_seed?:string}[]};
  expect(ownerHistory).toMatchObject({can_preview_development:true,development_preview:true});
  expect(ownerHistory.flights.find(flight=>flight.number==='DQ123')?.development_seed).toBe('test-fixture');
  expect((await call(`/api/friends/${b}/history?year=2025&preview=development`,a)).status).toBe(404);
  const adminPreview=await (await call(`/api/admin/members/${b}/history?year=2025&preview=development`,admin)).json() as {development_preview:boolean;flights:{number:string}[]};
  expect(adminPreview.development_preview).toBe(false);expect(adminPreview.flights.some(flight=>flight.number==='DQ123')).toBe(false);
  const remoteRequest=new Request(`https://app.example/api/friends/${b}/history?year=2025&preview=development`,{headers:headers(b)});
  const remotePreview=await worker.fetch(remoteRequest as never,env) as Response;
  expect((await remotePreview.json() as {development_preview:boolean;flights:{number:string}[]}).development_preview).toBe(false);
  const exported=JSON.stringify(await (await call('/api/export',b)).json());
  expect(exported).not.toContain('DQ123');
  expect((await call('/api/flights/'+id,b,'DELETE')).status).toBe(200);
  await call('/api/profile',b,'PATCH',{...profile,leaderboard:false,share_history:true});
 });
 it('limits admin debugging to admins, regardless of obsolete sharing flag or leaderboard participation',async()=>{
  await call('/api/profile',b,'PATCH',{display_name:'Bee',avatar:'',leaderboard:false,share_history:false});
  const path='/api/admin/members/'+b+'/history';
  expect((await call(path,a)).status).toBe(403);expect((await call(path,b)).status).toBe(403);
  expect((await call('/api/friends/'+b+'/history',a)).status).toBe(404);
  const response=await call(path,admin);expect(response.status).toBe(200);
  const history=await response.json() as {flights:{number:string;operational:string}[]};
  expect(history.flights.some(f=>f.number==='DQ100')).toBe(true);
  expect(history.flights.every(f=>f.operational==='landed')).toBe(true);expect(JSON.stringify(history)).not.toContain('Private note');expect(JSON.stringify(history)).not.toContain('DQ300');
  expect((await call('/api/flights/'+bid,admin,'DELETE')).status).toBe(404);
  await call('/api/profile',b,'PATCH',{display_name:'Bee',avatar:'',leaderboard:true,share_history:false});
  const board=await (await call('/api/leaderboard?year=2025&month=2025-01',a)).json() as {entries:Record<string,unknown>[]};
  expect(board.entries.find(x=>x.id===b)).toMatchObject({completed:5,delayed:5,onTime:0,average:30,longest:30,rate:100});
  expect(JSON.stringify(board)).not.toContain('DQ100');expect(JSON.stringify(board)).not.toContain('Private note');
  const empty=await (await call('/api/leaderboard?month=2025-02',a)).json() as {entries:Record<string,unknown>[]};expect(empty.entries.find(x=>x.id===b)).toMatchObject({completed:0,rate:null,average:null,longest:null});
  expect((await call('/api/leaderboard?month=2025-13',a)).status).toBe(400);
  const created=await call('/api/flights',b,'POST',{...f('DQ997'),date:'2024-03-01',departure_delay:null,arrival_delay:null});expect(created.status).toBe(201);
  const unknownId=(await created.json() as {id:string}).id;
  try{
   const unknownBoard=await (await call('/api/leaderboard?year=2024',a)).json() as {entries:Record<string,unknown>[]};
   expect(unknownBoard.entries.find(x=>x.id===b)).toMatchObject({completed:1,delayed:0,onTime:0,rate:null,average:null,longest:null});
   const unknownHistory=await (await call(path+'?year=2024',admin)).json() as {flights:{number:string;departure_delay:number|null}[]};
   expect(unknownHistory.flights.find(x=>x.number==='DQ997')?.departure_delay).toBeNull();
  }finally{expect((await call('/api/flights/'+unknownId,b,'DELETE')).status).toBe(200)}
  await call('/api/profile',b,'PATCH',{display_name:'Bee',avatar:'',leaderboard:false,share_history:false});
 });


 it('automatically awards imported flights and preserves medals after deletion',async()=>{
   const token='achievement-import-test';
   const owner='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

   await db.prepare(
     'INSERT INTO users VALUES (?,?,?,?,0)'
   ).bind(owner,'achievement-import@test','Traveler','owner').run();

   await db.prepare(
     'INSERT INTO sessions VALUES (?,?,?)'
   ).bind(await digest(token),owner,Date.now()+86400000).run();

   const readMedals=async()=>{
     const result=await db.prepare(`
       SELECT achievement_id,level,unlocked_at,source
       FROM achievement_unlocks
       WHERE user_id=?
       ORDER BY achievement_id,level
     `).bind(owner).all();
     return result.results;
   };

   expect(await readMedals()).toEqual([]);

   const response=await call('/api/import',token,'POST',{
     version:1,
     flights:[{
       ...f('DQ888'),
       departure_delay:720,
       source:'manual',
     }],
   });

   expect(response.status).toBe(200);
   expect(await response.json()).toMatchObject({
     added:1,skipped:0,
   });

   const earned=await readMedals();

   expect(earned.filter(
     r=>r.achievement_id==='Walking Might Be Faster'
   ).map(r=>r.level)).toEqual([1,2,3,4,5]);

   const flight=await db.prepare(
     'SELECT id FROM flights WHERE owner_id=? AND number=?'
   ).bind(owner,'DQ888').first<{id:string}>();

   expect(flight).not.toBeNull();

   const removed=await call(
     '/api/flights/'+flight!.id,token,'DELETE'
   );

   expect(removed.status).toBe(200);
   expect(await readMedals()).toEqual(earned);

   expect(await db.prepare(
     'SELECT id FROM flights WHERE id=?'
   ).bind(flight!.id).first()).toBeNull();
 });



 describe('account-wide achievement notifications',()=>{
   const owner='11111111-1111-4111-8111-111111111111';
   const phone='notification-phone';
   const laptop='notification-laptop';

   type Medal={
     achievement_id:string;
     level:number;
     notified_at:number|null;
     source:string;
   };

   const read=async(token:string)=>{
     const response=await call(
       '/api/achievements',token,'POST',{}
     );
     expect(response.status).toBe(200);
     return (await response.json() as {
       unlocks:Medal[]
     }).unlocks;
   };

   beforeAll(async()=>{
     await db.prepare(
       'INSERT INTO users VALUES (?,?,?,?,0)'
     ).bind(
       owner,'notification@test','Traveler','owner'
     ).run();

     for(const token of [phone,laptop]){
       await db.prepare(
         'INSERT INTO sessions VALUES (?,?,?)'
       ).bind(
         await digest(token),owner,Date.now()+86400000
       ).run();
     }

     await db.prepare(`
       INSERT INTO achievement_unlocks
       (user_id,achievement_id,level,unlocked_at,source)
       VALUES (?, 'Walking Might Be Faster', 1, ?, 'earned')
     `).bind(owner,Date.now()).run();
   });

   it('returns pending medals across independent sessions',async()=>{
     const first=await read(phone);
     const second=await read(laptop);

     expect(first.length).toBeGreaterThan(0);
     expect(second).toEqual(first);

     expect(first.some(row=>
       row.notified_at===null
     )).toBe(true);
   });

   it('prevents another account from acknowledging private medals',async()=>{
     const before=await read(phone);

     expect((await call(
       '/api/achievements',admin,'PATCH',{
         medals:before.map(({achievement_id,level})=>({
           achievement_id,level
         }))
       }
     )).status).toBe(200);

     expect(await read(phone)).toEqual(before);
   });

   it('rejects unauthenticated acknowledgements',async()=>{
     expect((await call(
       '/api/achievements','invalid-session','PATCH',{
         medals:[{
           achievement_id:'Walking Might Be Faster',
           level:1
         }]
       }
     )).status).toBe(401);
   });

   it('rejects invalid medal levels',async()=>{
     for(const level of [0,6,-1,1.5,'1']){
       expect((await call(
         '/api/achievements',phone,'PATCH',{
           medals:[{
             achievement_id:'Walking Might Be Faster',
             level
           }]
         }
       )).status).toBe(400);
     }
   });

   it('acknowledges on one device and persists on another',async()=>{
     const before=await read(phone);

     const medals=before.map(({achievement_id,level})=>({
       achievement_id,level
     }));

     expect((await call(
       '/api/achievements',phone,'PATCH',{medals}
     )).status).toBe(200);

     const after=await read(laptop);

     expect(after).toHaveLength(before.length);
     expect(after.every(row=>row.notified_at!==null))
       .toBe(true);

     expect((await call(
       '/api/achievements',laptop,'PATCH',{medals}
     )).status).toBe(200);

     expect(await read(phone)).toEqual(after);
   });
 });


 describe('achievement mutation failure recovery',()=>{
   const owner='22222222-2222-4222-8222-222222222222';
   const token='mutation-safety-test';

   const unavailable=()=>({
     ...env,
     ASSETS:{
       fetch:async()=>new Response('',{status:503})
     } as unknown as Fetcher
   } as Env);

   const fail=(
     path:string,
     method:string,
     body?:unknown,
     session=token
   )=>worker.fetch(new Request('http://localhost'+path,{
     method,
     headers:headers(session),
     ...(body?{body:JSON.stringify(body)}:{})
   }) as never,unavailable());

   const seed=async(id:string,number:string,delay:number)=>{
     await db.prepare(`
       INSERT INTO flights
       (id,owner_id,number,date,airline,origin,destination,
        operational,departure_delay,arrival_delay,notes,
        created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
     `).bind(
       id,owner,number,'2025-01-15','Airline','TPE','IAH',
       'landed',delay,0,'','now','now'
     ).run();
   };

   const flight=async(id:string)=>db.prepare(
     'SELECT * FROM flights WHERE id=? AND owner_id=?'
   ).bind(id,owner).first();

   const walking=async()=>{
     const rows=await db.prepare(`
       SELECT level,source,notified_at
       FROM achievement_unlocks
       WHERE user_id=?
         AND achievement_id='Walking Might Be Faster'
       ORDER BY level
     `).bind(owner).all();
     return rows.results;
   };

   beforeAll(async()=>{
     await db.prepare(
       'INSERT INTO users VALUES (?,?,?,?,0)'
     ).bind(owner,'mutation@test','Traveler','owner').run();

     await db.prepare(
       'INSERT INTO sessions VALUES (?,?,?)'
     ).bind(await digest(token),owner,Date.now()+86400000).run();

     await seed('22222222-2222-4222-8222-222222222223','DQ701',300);
     await seed('22222222-2222-4222-8222-222222222224','DQ702',300);
   });

   it('blocks deletion when synchronization is unavailable',async()=>{
     const before=await flight('22222222-2222-4222-8222-222222222223');
     expect(before).not.toBeNull();

     expect((await fail(
       '/api/flights/22222222-2222-4222-8222-222222222223','DELETE'
     )).status).toBe(503);

     expect(await flight('22222222-2222-4222-8222-222222222223')).toEqual(before);
   });

   it('blocks edits without changing the original flight',async()=>{
     const before=await flight('22222222-2222-4222-8222-222222222224');
     expect(before).not.toBeNull();

     expect((await fail(
       '/api/flights/22222222-2222-4222-8222-222222222224','PATCH',
       {...f('DQ702'),departure_delay:0}
     )).status).toBe(503);

     expect(await flight('22222222-2222-4222-8222-222222222224')).toEqual(before);
   });

   it('rejects unauthorized deletion before synchronization',async()=>{
     const before=await flight('22222222-2222-4222-8222-222222222223');

     expect((await fail(
       '/api/flights/22222222-2222-4222-8222-222222222223','DELETE',undefined,a
     )).status).toBe(404);

     expect(await flight('22222222-2222-4222-8222-222222222223')).toEqual(before);
   });

   it('blocks creation while historical initialization fails',async()=>{
     await db.prepare(
       'INSERT INTO achievement_legacy_accounts (user_id) VALUES (?)'
     ).bind(owner).run();

     expect((await fail(
       '/api/flights','POST',
       {...f('DQ703'),departure_delay:720}
     )).status).toBe(503);

     expect(await db.prepare(
       'SELECT id FROM flights WHERE owner_id=? AND number=?'
     ).bind(owner,'DQ703').first()).toBeNull();

     const baseline=await db.prepare(
       'SELECT migrated_at FROM achievement_legacy_accounts WHERE user_id=?'
     ).bind(owner).first();

     expect(baseline?.migrated_at).toBeNull();
   });

   it('recovers and distinguishes historical from new medals',async()=>{
     expect((await call(
       '/api/flights',token,'POST',
       {...f('DQ703'),departure_delay:720}
     )).status).toBe(201);

     const rows=await walking();

     expect(rows.map(row=>row.level)).toEqual([1,2,3,4,5]);
     expect(rows[0].notified_at).not.toBeNull();

     for(const row of rows.slice(1)){
       expect(row.source).toBe('earned');
       expect(row.notified_at).toBeNull();
     }
   });

   it('allows recovered mutations without losing medals',async()=>{
     const before=await walking();
     expect(before).toHaveLength(5);

     expect((await call(
       '/api/flights/22222222-2222-4222-8222-222222222223',token,'DELETE'
     )).status).toBe(200);

     expect(await flight('22222222-2222-4222-8222-222222222223')).toBeNull();

     expect((await call(
       '/api/flights/22222222-2222-4222-8222-222222222224',token,'PATCH',
       {...f('DQ702'),departure_delay:0}
     )).status).toBe(200);

     expect((await flight('22222222-2222-4222-8222-222222222224'))?.departure_delay).toBe(0);
     expect(await walking()).toEqual(before);
   });
 });

 describe('recent achievement showcase',()=>{
   const owner='ffffffff-ffff-4fff-8fff-ffffffffffff';
   const token='recent-achievement-test';
   const profile={
     display_name:'Medal Tester',
     avatar:'👑',
     leaderboard:true,
     share_history:false,
   };

   type Award={
     id:string;
     name:string;
     icon:string;
     level:number;
   };

   const expected=[
     {id:'bubble-tea',level:3},
     {id:'Delay Queen',level:2},
     {id:'weekend-delay',level:1},
     {id:'delay-magnet',level:1},
     {id:'airport-home',level:1},
     {id:'Personal Best',level:1},
   ];

   const medal=async(id:string,level:number,time:number)=>{
     await db.prepare(`
       INSERT INTO achievement_unlocks
       (user_id,achievement_id,level,unlocked_at,source)
       VALUES (?,?,?,?,'earned')
     `).bind(owner,id,level,time).run();
   };

   const entry=async(query='')=>{
     const response=await call('/api/leaderboard'+query,a);
     expect(response.status).toBe(200);
     const board=await response.json() as {
       entries:{id:string;awards:Award[]}[];
     };
     return board.entries.find(row=>row.id===owner);
   };

   beforeAll(async()=>{
     await db.prepare(
       'INSERT INTO users VALUES (?,?,?,?,0)'
     ).bind(owner,'medal-test@test','Medal Tester','owner').run();

     await db.prepare(
       'INSERT INTO sessions VALUES (?,?,?)'
     ).bind(await digest(token),owner,now+86400000).run();

     expect((await call(
       '/api/profile',token,'PATCH',profile
     )).status).toBe(200);

     await medal('Frequent Flyer',1,100);
     await medal('Personal Best',1,200);
     await medal('airport-home',1,300);
     await medal('delay-magnet',1,400);
     await medal('weekend-delay',1,500);

     await medal('Delay Queen',1,550);
     await medal('Delay Queen',2,600);

     await medal('bubble-tea',1,150);
     await medal('bubble-tea',2,650);
     await medal('bubble-tea',3,700);

     // Retired achievements must never occupy a slot.
     await medal('Movie Marathon',5,900);
     await medal('Airport Resident',5,1000);
   });

   it('returns exactly six unique active achievements',async()=>{
     const row=await entry();
     expect(row?.awards).toHaveLength(6);

     expect(new Set(
       row?.awards.map(award=>award.id)
     ).size).toBe(6);

     expect(row?.awards.map(({id,level})=>({
       id,level
     }))).toEqual(expected);
   });

   it('shares only the highest level and latest upgrade',async()=>{
     const row=await entry();

     expect(row?.awards[0]).toEqual({
       id:'bubble-tea',
       name:'珍奶都喝完了',
       icon:'🧋',
       level:3,
     });

     expect(row?.awards.filter(
       award=>award.id==='Delay Queen'
     )).toHaveLength(1);

     expect(row?.awards[1].level).toBe(2);
   });

   it('excludes retired and older achievements',async()=>{
     const row=await entry();
     const ids=row?.awards.map(award=>award.id);

     expect(ids).not.toContain('Movie Marathon');
     expect(ids).not.toContain('Airport Resident');
     expect(ids).not.toContain('Frequent Flyer');
   });

   it('keeps recent achievements independent of period filters',async()=>{
     const baseline=(await entry())?.awards;

     for(const query of [
       '?year=2025',
       '?month=2025-01',
       '?month=2025-02',
       '?category=delayed',
       '?category=rate',
     ]){
       expect((await entry(query))?.awards).toEqual(baseline);
     }
   });

   it('automatically shares medals without a separate toggle',async()=>{
     expect((await call(
       '/api/profile',token,'PATCH',profile
     )).status).toBe(200);

     expect((await entry())?.awards).toHaveLength(6);
   });

   it('hides achievements when leaderboard participation is disabled',async()=>{
     try{
       expect((await call(
         '/api/profile',token,'PATCH',{
           ...profile,leaderboard:false
         }
       )).status).toBe(200);

       expect(await entry()).toBeUndefined();
     }finally{
       await call('/api/profile',token,'PATCH',profile);
     }

     expect((await entry())?.awards).toHaveLength(6);
   });

   it('does not expose private medal metadata or flight records',async()=>{
     const row=await entry();

     for(const award of row?.awards??[]){
       expect(Object.keys(award).sort()).toEqual([
         'icon','id','level','name'
       ]);
     }

     expect((await call(
       '/api/friends/'+owner+'/history',a
     )).status).toBe(404);

     expect((await call(
       '/api/friends/'+owner+'/achievements',a
     )).status).toBe(404);
   });

   it('does not award shared medals from fictional flights',async()=>{
     const baseline=(await entry())?.awards;

     const count=async()=>{
       const row=await db.prepare(`
         SELECT COUNT(*) AS count
         FROM achievement_unlocks WHERE user_id=?
       `).bind(owner).first<{count:number}>();
       return row?.count;
     };

     const before=await count();

     // Insert directly with the development marker already set.
     await db.prepare(`
       INSERT INTO flights
       (id,owner_id,number,date,airline,origin,destination,
        operational,departure_delay,arrival_delay,notes,
        created_at,updated_at,development_seed)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     `).bind(
       'fictional-medal-flight',owner,'DQ999',
       '2025-01-15','Fictional Airline','TPE','IAH',
       'landed',10000,0,'Fictional private note',
       '2025-01-15','2025-01-15','test-fixture'
     ).run();

     expect((await call(
       '/api/achievements',token,'POST',{}
     )).status).toBe(200);

     expect(await count()).toBe(before);
     expect((await entry())?.awards).toEqual(baseline);
   });
 });

});
