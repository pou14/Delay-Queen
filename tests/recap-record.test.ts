import {describe,expect,it} from 'vitest';
import {recapExportFields} from '../worker/recap-record';
import {prepareRecap} from '../src/recap/recapData';
import {makeTimeline} from '../src/recap/recapTimeline';
import {montagePlan} from '../src/recap/recapMontage';
import type {Flight,FlightSnapshot} from '../src/model';
const base:Flight={id:'id',number:'DQ1',date:'2026-06-01',airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null,notes:'private'};
const historical:FlightSnapshot={airline:'Example',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:45,arrival_delay:null};
const airports={TPE:{city:'Taipei',country:'Taiwan',lat:25.08,lon:121.23},SFO:{city:'San Francisco',country:'US',lat:37.62,lon:-122.38}};
const now=Date.parse('2026-12-30T12:00:00Z');
describe('recap saved records',()=>{
 it('includes all twelve approved saved flights in private playback and export',()=>{
  const flights:Flight[]=Array.from({length:12},(_,i)=>{
   const row={...base,id:String(i)};
   return {...row,provenance:'aerodatabox',tracking:{source:'aerodatabox',state:'historical',last_checked_at:now,snapshot:historical},recap_export_fields:recapExportFields(row,{},undefined,historical,null,false,true,now)};
  });
  for(const scope of ['private','export'] as const){
   const report=prepareRecap(flights,'2026',airports,null,scope,now);
   expect(report.stats.done).toBe(12);expect(report.stats.total).toBe(540);
   expect(report.routes).toHaveLength(12);expect(report.aerodatabox).toBe(true);
   expect(makeTimeline(report).some(s=>s.id==='map')).toBe(true);
  }
 });
 it('retains the export approval gate and manual override semantics',()=>{
  expect(recapExportFields(base,{},undefined,historical,null,false,false,now)).toBeNull();
  expect(recapExportFields(base,{},'flightaware',null,historical,false,false,now)).toBeNull();
  expect(recapExportFields(base,{departure_delay:{kind:'manual',value:20}},'flightaware',null,historical,true,false,now)).toMatchObject({origin:'TPE',departure_delay:20,provenance:'flightaware'});
  expect(recapExportFields(base,{origin:{kind:'cleared',value:null}},'flightaware',null,historical,true,false,now)).toMatchObject({origin:''});
 });
});

it('keeps completed flights with no delay evidence unknown in private and export summaries',()=>{
 const row={...base,operational:'landed',origin:'TPE',destination:'SFO'};
 const fields=recapExportFields(row,{},undefined,null,null,false,false,now);
 expect(fields).toMatchObject({operational:'landed',departure_delay:null,arrival_delay:null});
 const flight={...row,recap_export_fields:fields};
 for(const scope of ['private','export'] as const){
  const report=prepareRecap([flight],'2026',airports,null,scope,now);
  expect(report.stats).toMatchObject({done:1,delayed:0,onTime:0,rate:null,average:null,median:null});
  expect(report.outcomes.unknown).toBe(1);
 }
});

describe('same-day recap itinerary order',()=>{
 it('animates the earlier departure first in both private playback and approved export, irrespective of record IDs',()=>{
  const rows=[
   {...base,id:'a-late',number:'DQ2',origin:'SFO',destination:'TPE'},
   {...base,id:'z-early',number:'DQ1',origin:'TPE',destination:'SFO'},
   {...base,id:'0-unknown',number:'DQ3',origin:'TPE',destination:'SFO'}
  ];
  const flights:Flight[]=rows.map((row,i)=>{
   const snapshot:FlightSnapshot={...historical,origin:row.origin,destination:row.destination,...(i===0?{actual_departure:'2026-06-01T10:00:00-07:00'}:i===1?{scheduled_departure:'2026-06-01T17:00:00+08:00'}:{})};
   return {...row,tracking:{source:'aerodatabox',state:'historical',last_checked_at:now,snapshot},recap_export_fields:recapExportFields(row,{},undefined,snapshot,null,false,true,now)};
  });
  for(const scope of ['private','export'] as const){
   const report=prepareRecap(flights,'2026',airports,null,scope,now);
   expect(report.routes.map(r=>r.flight.id)).toEqual(['z-early','a-late','0-unknown']);
   const plan=montagePlan(report);
   expect(plan.routes.map(r=>r.number)).toEqual(['DQ1','DQ2','DQ3']);
   expect(plan.routes[1].connected).toBe(true);
  }
 });
 it('does not use private provider departure times in unapproved export ordering',()=>{
  const manual={...base,operational:'landed',origin:'TPE',destination:'SFO'};
  const snapshot={...historical,actual_departure:'2026-06-01T12:00:00Z'};
  const projected=recapExportFields(manual,{},undefined,snapshot,null,false,false,now);
  expect(projected?.departure_sort_time).toBeNull();
  expect(recapExportFields(manual,{},undefined,snapshot,null,false,true,now)?.departure_sort_time).toBe(Date.parse(snapshot.actual_departure));
 });
});
