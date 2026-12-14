import {expect,it} from 'vitest';
import {diaryDeparture} from '../src/smart-flight';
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
