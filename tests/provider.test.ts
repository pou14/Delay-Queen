import {expect,it} from 'vitest';
import {MockFlightProvider,normalizeAeroDataBox} from '../worker/provider';
it('returns multiple labeled mock matches only for the exact date',async()=>{const p=new MockFlightProvider();expect(await p.search('DQ123','2025-01-15')).toHaveLength(2);expect(await p.search('DQ123','2025-01-16')).toHaveLength(0)});
it('matches AeroDataBox departures by local date and keeps revised times estimated',()=>{
 const flight={status:'Arrived',airline:{name:'British Airways',iata:'BA'},departure:{airport:{iata:'LHR'},scheduledTime:{utc:'2026-09-12T12:00:00Z',local:'2026-09-12T08:00'},revisedTime:{utc:'2026-09-12T12:15:00Z',local:'2026-09-12T08:15'}},arrival:{airport:{iata:'JFK'},scheduledTime:{utc:'2026-09-12T20:00:00Z',local:'2026-09-12T16:00'},revisedTime:{utc:'2026-09-12T20:10:00Z',local:'2026-09-12T16:10'}}};
 const match=normalizeAeroDataBox([flight],'BA117','2026-09-12')[0];
 expect(match).toMatchObject({airline:'British Airways',origin:'LHR',destination:'JFK',operational:'landed',scheduled_departure:'2026-09-12T12:00:00.000Z',estimated_departure:'2026-09-12T12:15:00.000Z',estimated_departure_delay:15,estimated_arrival_delay:10,actual_departure:null,actual_arrival:null,departure_delay:null,arrival_delay:null});
 expect(normalizeAeroDataBox([{...flight,departure:{...flight.departure,scheduledTime:{...flight.departure.scheduledTime,local:'2026-09-13T08:00'}}}],'BA117','2026-09-12')).toEqual([]);
 expect(normalizeAeroDataBox([{...flight,departure:{...flight.departure,scheduledTime:{utc:'2026-09-12T12:00:00Z'}}}],'BA117','2026-09-12')).toEqual([]);
});
