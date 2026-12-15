import {expect,it} from 'vitest';
import {completedDeparture,diaryDeparture,calculateFlightTimes,historicalCompletion} from '../src/smart-flight';
import {withLiveSnapshot,stats,type Flight} from '../src/model';
const snapshot={airline:'AA',origin:'MIA',destination:'SCL',operational:'in_flight',departure_delay:null,arrival_delay:null,scheduled_departure:'2026-08-21T02:50:00Z',estimated_departure:'2026-08-21T03:25:00Z',scheduled_arrival:'2026-08-21T11:05:00Z'};
it('counts a 35-minute historical estimate without changing actual arrival or raw input',()=>{
 const raw:Flight={id:'aa957',number:'AA957',date:'2026-08-20',airline:'AA',origin:'MIA',destination:'SCL',operational:'landed',departure_delay:null,arrival_delay:null,notes:'',field_overrides:{operational:{kind:'manual',value:'landed'}},tracking:{source:'aerodatabox',state:'historical',last_checked_at:0,snapshot}};
 const visible=withLiveSnapshot(raw,Date.now());
 expect(visible.departure_delay).toBe(35);expect(visible.departure_source).toBe('estimated');
 expect(stats([visible])).toMatchObject({done:1,delayed:1,total:35});
 expect(raw.departure_delay).toBeNull();expect(visible.arrival_delay).toBeNull();
 expect(diaryDeparture(null,snapshot)).toEqual({minutes:35,source:'estimated'});
});
it('respects manual zero, explicit clearing, actual times, unknowns and retained estimates',()=>{
 expect(diaryDeparture(0,snapshot,true)).toEqual({minutes:0,source:'manual'});
 expect(diaryDeparture(null,snapshot,true).minutes).toBeNull();
 expect(diaryDeparture(null,{...snapshot,actual_departure:'2026-08-21T03:00:00Z'})).toEqual({minutes:10});
 expect(diaryDeparture(null,{}).minutes).toBeNull();
 expect(diaryDeparture(null,null,false,undefined,35)).toEqual({minutes:35,source:'estimated'});
 expect(diaryDeparture(35,null,false,'estimated')).toEqual({minutes:35,source:'estimated'});
});

const arrivalOnly={airline:'LA',origin:'SCL',destination:'GRU',operational:'unknown',departure_delay:null,arrival_delay:null,scheduled_departure:'2026-08-22T08:15:00-04:00',scheduled_arrival:'2026-08-22T13:10:00-03:00',estimated_arrival:'2026-08-22T12:38:00-03:00'};
const afterTrip=Date.parse('2026-12-14T17:00:00Z');
it('estimates LA754 from arrival without inventing actual timestamps',()=>{
 expect(diaryDeparture(null,arrivalOnly)).toEqual({minutes:0,source:'estimated'});
 expect(calculateFlightTimes(arrivalOnly).calculatedDeparture).toBe('2026-08-22T11:43:00.000Z');
 expect(diaryDeparture(null,{...arrivalOnly,estimated_arrival:'2026-08-22T14:05:00-03:00'})).toEqual({minutes:55,source:'estimated'});
 expect(diaryDeparture(null,{...arrivalOnly,actual_departure:'2026-08-22T09:00:00-04:00'})).toEqual({minutes:45});
 expect(diaryDeparture(null,arrivalOnly,true).minutes).toBeNull();
 expect(diaryDeparture(null,{...arrivalOnly,estimated_arrival:null}).minutes).toBeNull();
 expect(diaryDeparture(null,{...arrivalOnly,operational:'cancelled'}).minutes).toBeNull();
 expect(diaryDeparture(null,arrivalOnly,false,undefined,25).minutes).toBe(25);
});
it('counts a presumed historical trip consistently without modifying the original',()=>{
 const raw:Flight={id:'la754',number:'LA754',date:'2026-08-22',airline:'LA',origin:'SCL',destination:'GRU',operational:'unknown',departure_delay:null,arrival_delay:null,notes:'',field_overrides:{},tracking:{source:'aerodatabox',state:'historical',last_checked_at:0,snapshot:arrivalOnly}};
 const view=withLiveSnapshot(raw,afterTrip);
 expect(view).toMatchObject({operational:'landed',completion_estimated:true,departure_delay:0,departure_source:'estimated',arrival_delay:null});
 expect(stats([view])).toMatchObject({done:1,onTime:1,delayed:0,total:0});
 expect(raw.operational).toBe('unknown');expect(raw.departure_delay).toBeNull();
 expect(historicalCompletion(arrivalOnly,'unknown',afterTrip)).toBe(true);
 expect(historicalCompletion(arrivalOnly,'unknown',Date.parse('2026-08-22T16:00:00Z'))).toBe(false);
 expect(historicalCompletion(arrivalOnly,'cancelled',afterTrip)).toBe(false);
 expect(historicalCompletion(arrivalOnly,'unknown',afterTrip,true)).toBe(false);
 const scheduledOnly={...arrivalOnly,estimated_arrival:null};
 const arrival=Date.parse(arrivalOnly.scheduled_arrival);

 // Scheduled-only flights require a full 24-hour grace period.
 expect(historicalCompletion(scheduledOnly,'unknown',arrival+86400000-1)).toBe(false);
 expect(historicalCompletion(scheduledOnly,'unknown',arrival+86400000)).toBe(true);
 expect(historicalCompletion(scheduledOnly,'unknown',afterTrip)).toBe(true);

 // Missing delay must remain unknown.
 expect(diaryDeparture(null,scheduledOnly).minutes).toBeNull();

 // Revised departure alone can establish presumed completion.
 expect(historicalCompletion(snapshot,'in_flight',afterTrip)).toBe(true);

 // Never override cancellation, diversion or manual status.
 expect(historicalCompletion(scheduledOnly,'cancelled',afterTrip)).toBe(false);
 expect(historicalCompletion(scheduledOnly,'diverted',afterTrip)).toBe(false);
 expect(historicalCompletion(scheduledOnly,'unknown',afterTrip,true)).toBe(false);
 expect(withLiveSnapshot({...raw,tracking:{...raw.tracking!,source:'flightaware'}},afterTrip).operational).toBe('unknown');
});

it('defaults missing completed delays to zero',()=>{
 const unknown={minutes:null};

 expect(completedDeparture(unknown,'landed'))
   .toEqual({minutes:0,source:'estimated'});

 for(const status of ['scheduled','in_flight','cancelled','diverted','unknown']){
   expect(completedDeparture(unknown,status).minutes).toBeNull();
 }

 for(const minutes of [0,4,14,15,20,30,31,180]){
   expect(completedDeparture({minutes},'landed').minutes).toBe(minutes);
 }

 // Preserve explicitly cleared manual values.
 expect(completedDeparture(unknown,'landed',true).minutes).toBeNull();

 // Do not modify the original data.
 expect(unknown.minutes).toBeNull();
});
