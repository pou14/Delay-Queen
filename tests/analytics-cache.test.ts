import {expect,it,vi} from 'vitest';
import {savedAnalytics} from '../worker/analytics-cache';
import type {Flight} from '../src/model';
const f:Flight={id:'f',number:'AA1',date:'2026-01-01',airline:'AA',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:999,arrival_delay:null,notes:'PRIVATE NOTE',recap_export_fields:{airline:'AA',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:20,arrival_delay:null,provenance:'manual'}};
it('reuses identical approved snapshots and invalidates on corrections, deletion and owner changes',async()=>{
 const rows=new Map<string,{hash:string;payload:string}>();let writes=0;
 const db={prepare:(sql:string)=>({bind:(...args:unknown[])=>({first:async()=>{const row=rows.get(String(args[0]));return row?.hash===args[1]?{payload:row.payload}:null},run:async()=>{writes++;rows.set(String(args[0]),{hash:String(args[1]),payload:String(args[2])})}})})} as unknown as D1Database;
 const first=await savedAnalytics(db,'a',[f],{});expect(first.all.stats.total).toBe(20);
 expect(await savedAnalytics(db,'a',[{...f,departure_delay:888,notes:'changed'}],{})).toEqual(first);expect(writes).toBe(1);
 expect((await savedAnalytics(db,'a',[{...f,recap_export_fields:{...f.recap_export_fields!,departure_delay:40}}],{})).all.stats.total).toBe(40);
 expect((await savedAnalytics(db,'a',[],{})).all.stats.done).toBe(0);
 expect((await savedAnalytics(db,'b',[f],{})).all.stats.total).toBe(20);
 expect(writes).toBe(4);expect(JSON.stringify([...rows.values()])).not.toContain('PRIVATE NOTE');
});
it('falls back without the migration and never persists development records',async()=>{
 const db={prepare:vi.fn(()=>{throw Error('no table')})} as unknown as D1Database;
 expect((await savedAnalytics(db,'a',[f],{})).all.stats.total).toBe(20);
 vi.mocked(db.prepare).mockClear();
 await savedAnalytics(db,'a',[{...f,development_seed:'demo'}],{});expect(db.prepare).not.toHaveBeenCalled();
});

it('rebuilds approved summaries when a provider projection is revoked or airport data changes',async()=>{
 let row:{hash:string;payload:string}|undefined,writes=0;
 const db={prepare:()=>({bind:(...args:unknown[])=>({first:async()=>row?.hash===args[1]?{payload:row.payload}:null,run:async()=>{writes++;row={hash:String(args[1]),payload:String(args[2])}}})})} as unknown as D1Database;
 const airports={TPE:{city:'Taipei',country:'Taiwan',lat:25,lon:121},SFO:{city:'San Francisco',country:'US',lat:37,lon:-122}};
 const a=await savedAnalytics(db,'owner',[f],airports);
 const b=await savedAnalytics(db,'owner',[f],{...airports,TPE:{...airports.TPE,lat:26}});
 expect(a.all.travel.distanceKm).not.toBe(b.all.travel.distanceKm);
 expect((await savedAnalytics(db,'owner',[{...f,recap_export_fields:null}],airports)).all.stats.done).toBe(0);
 expect(writes).toBe(3);
});

it('rejects obsolete or malformed cache entries and recomputes the current version',async()=>{
 let row:{hash:string;payload:string}|undefined,writes=0;
 const db={prepare:()=>({bind:(...args:unknown[])=>({first:async()=>row?.hash===args[1]?{payload:row.payload}:null,run:async()=>{writes++;row={hash:String(args[1]),payload:String(args[2])}}})})} as unknown as D1Database;
 const expected=await savedAnalytics(db,'owner',[f],{});
 row!.payload=JSON.stringify({...expected,version:expected.version-1});
 expect(await savedAnalytics(db,'owner',[f],{})).toEqual(expected);
 row!.payload='{broken';
 expect(await savedAnalytics(db,'owner',[f],{})).toEqual(expected);
 expect(writes).toBe(3);
});

it('does not return a stale snapshot after concurrent requests write out of order',async()=>{
 let row:{hash:string;payload:string}|undefined,releaseOld!:()=>void,oldWriteStarted!:()=>void;
 const waiting=new Promise<void>(resolve=>{releaseOld=resolve}),started=new Promise<void>(resolve=>{oldWriteStarted=resolve});
 const db={prepare:()=>({bind:(...args:unknown[])=>({first:async()=>row?.hash===args[1]?{payload:row.payload}:null,run:async()=>{
  const payload=String(args[2]);
  if(JSON.parse(payload).all.stats.total===20){oldWriteStarted();await waiting}
  row={hash:String(args[1]),payload};
 }})})} as unknown as D1Database;
 const old=savedAnalytics(db,'owner',[f],{});
 await started;
 const updated={...f,recap_export_fields:{...f.recap_export_fields!,departure_delay:40}};
 expect((await savedAnalytics(db,'owner',[updated],{})).all.stats.total).toBe(40);
 releaseOld();
 expect((await old).all.stats.total).toBe(20);
 expect((await savedAnalytics(db,'owner',[updated],{})).all.stats.total).toBe(40);
});
