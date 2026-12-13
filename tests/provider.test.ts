import {expect,it} from 'vitest';
import {MockFlightProvider,normalizeAeroDataBox} from '../worker/provider';
it('returns multiple labeled mock matches only for the exact date',async()=>{const p=new MockFlightProvider();expect(await p.search('DQ123','2025-01-15')).toHaveLength(2);expect(await p.search('DQ123','2025-01-16')).toHaveLength(0)});
it('matches AeroDataBox departures by local date and treats completed revised times as approximate',()=>{
 const flight={status:'Arrived',airline:{name:'British Airways',iata:'BA'},departure:{airport:{iata:'LHR'},scheduledTime:{utc:'2026-09-12T12:00:00Z',local:'2026-09-12T08:00'},revisedTime:{utc:'2026-09-12T12:15:00Z',local:'2026-09-12T08:15'}},arrival:{airport:{iata:'JFK'},scheduledTime:{utc:'2026-09-12T20:00:00Z',local:'2026-09-12T16:00'},revisedTime:{utc:'2026-09-12T20:10:00Z',local:'2026-09-12T16:10'}}};
 const match=normalizeAeroDataBox([flight],'BA117','2026-09-12')[0];
 expect(match).toMatchObject({airline:'British Airways',origin:'LHR',destination:'JFK',operational:'landed',scheduled_departure:'2026-09-12T12:00:00.000Z',estimated_departure:'2026-09-12T12:15:00.000Z',estimated_departure_delay:15,estimated_arrival_delay:10,actual_departure:null,actual_arrival:null,departure_delay:15,arrival_delay:10,time_provenance:'approximate_historical'});
 expect(normalizeAeroDataBox([{...flight,departure:{...flight.departure,scheduledTime:{...flight.departure.scheduledTime,local:'2026-09-13T08:00'}}}],'BA117','2026-09-12')).toEqual([]);
 expect(normalizeAeroDataBox([{...flight,departure:{...flight.departure,scheduledTime:{utc:'2026-09-12T12:00:00Z'}}}],'BA117','2026-09-12')).toEqual([]);
});

it('characterizes ambiguous completed AeroDataBox movements without promoting them to confirmed times',()=>{
 const movement=(airport:string,scheduled:string,revised:string,runway:string)=>({airport:{iata:airport},quality:['Live'],scheduledTime:{utc:scheduled,local:scheduled.replace('Z','+00:00')},revisedTime:{utc:revised,local:revised.replace('Z','+00:00')},runwayTime:{utc:runway,local:runway.replace('Z','+00:00')}});
 const flight={status:'Arrived',airline:{name:'Example Air'},departure:movement('LHR','2026-09-12T11:00:00Z','2026-09-12T11:15:00Z','2026-09-12T11:30:00Z'),arrival:movement('JFK','2026-09-12T19:00:00Z','2026-09-12T19:15:00Z','2026-09-12T19:05:00Z')};
 const result=normalizeAeroDataBox([flight],'DQ123','2026-09-12')[0];
 expect(result).toMatchObject({operational:'landed',actual_departure:null,actual_arrival:null,departure_delay:15,arrival_delay:15,time_provenance:'approximate_historical',estimated_departure:'2026-09-12T11:15:00.000Z',estimated_arrival:'2026-09-12T19:15:00.000Z'});
 expect(result.departure_movement).toMatchObject({runway_utc:'2026-09-12T11:30:00.000Z',revised_event:'gate',quality:['Live']});
 expect(result.departure_movement?.scheduled_local).toBe('2026-09-12T11:00:00+00:00');
});

it('does not use predicted or runway times as confirmed gate times when revised times are absent',()=>{
 const flight={status:'Arrived',departure:{airport:{iata:'LHR'},quality:['Approximate'],scheduledTime:{utc:'2026-09-12T11:00:00Z',local:'2026-09-12T12:00+01:00'},predictedTime:{utc:'2026-09-12T11:45:00Z'},runwayTime:{utc:'2026-09-12T11:30:00Z'}},arrival:{airport:{iata:'JFK'},quality:['Basic'],scheduledTime:{utc:'2026-09-12T19:00:00Z',local:'2026-09-12T15:00-04:00'},runwayTime:{utc:'2026-09-12T19:20:00Z'}}};
 expect(normalizeAeroDataBox([flight],'DQ123','2026-09-12')[0]).toMatchObject({actual_departure:null,actual_arrival:null,estimated_departure:null,estimated_arrival:null,departure_delay:null,arrival_delay:null});
});
it('rejects inconsistent provider local timestamps and keeps upcoming and cancelled delays out of completed statistics',()=>{
 const movement={airport:{iata:'TPE'},quality:['Live'],scheduledTime:{utc:'2026-09-12T10:00:00Z',local:'2026-09-12T18:00:00+08:00'},revisedTime:{utc:'2026-09-12T10:30:00Z',local:'2026-09-12T19:30:00+08:00'}};
 for(const status of ['Expected','Canceled','Diverted']){const result=normalizeAeroDataBox([{status,departure:movement,arrival:{airport:{iata:'LAX'}}}],'DQ123','2026-09-12')[0];expect(result.departure_delay).toBeNull();expect(result.departure_movement?.scheduled_local).toBe('2026-09-12T18:00:00+08:00');expect(result.departure_movement?.revised_local).toBeNull()}
});
