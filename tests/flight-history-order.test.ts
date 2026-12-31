import {describe,expect,it} from 'vitest';
import {compareFlightHistory,departureSortTime} from '../src/flight-history-order';
import type {Flight,FlightSnapshot} from '../src/model';
function f(id:string,extra:Partial<Flight>={},times:Partial<FlightSnapshot>={}):Flight{
 const base={airline:'Example',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:0,arrival_delay:null};
 return {id,number:id,date:'2026-12-20',notes:'',...base,tracking:{source:'aerodatabox',state:'historical',last_checked_at:null,snapshot:{...base,...times}},...extra};
}
describe('flight history departure ordering',()=>{
 it('orders same-day flights by actual departure with newest first and supports oldest first',()=>{
  const early=f('early',{}, {actual_departure:'2026-12-20T08:00:00+08:00'}),late=f('late',{}, {actual_departure:'2026-12-20T18:00:00+08:00'}),unknown=f('unknown');
  expect([early,unknown,late].sort(compareFlightHistory).map(v=>v.id)).toEqual(['late','early','unknown']);
  expect([late,unknown,early].sort((a,b)=>compareFlightHistory(a,b,'oldest')).map(v=>v.id)).toEqual(['early','late','unknown']);
 });
 it('honors actual/manual/estimated/scheduled times and intentional clears',()=>{
  const times={actual_departure:'2026-12-20T12:00:00Z',estimated_departure:'2026-12-20T11:00:00Z',scheduled_departure:'2026-12-20T10:00:00Z'};
  expect(departureSortTime(f('actual',{},times))).toBe(Date.parse(times.actual_departure));
  expect(departureSortTime(f('manual',{manual_actual_departure:'2026-12-20T13:00:00Z'},times))).toBe(Date.parse('2026-12-20T13:00:00Z'));
  expect(departureSortTime(f('cleared',{field_overrides:{actual_departure:{kind:'cleared',value:null}}},times))).toBe(Date.parse(times.estimated_departure));
  expect(departureSortTime(f('cancelled',{operational:'cancelled'},times))).toBe(Date.parse(times.scheduled_departure));
  expect(departureSortTime(f('schedule',{}, {scheduled_departure:times.scheduled_departure}))).toBe(Date.parse(times.scheduled_departure));
  expect(departureSortTime(f('invalid',{}, {actual_departure:'2026-12-20T13:00:00'}))).toBeNull();
 });
 it('compares timezone offsets, preserves date grouping and delay-sort priority',()=>{
  const a=f('a',{}, {scheduled_departure:'2026-12-20T17:00:00+08:00'}),b=f('b',{}, {scheduled_departure:'2026-12-20T10:00:00-08:00'}),previous=f('previous',{date:'2026-12-19',departure_delay:60}, {scheduled_departure:'2026-12-20T20:00:00Z'});
  expect([a,previous,b].sort(compareFlightHistory).map(v=>v.id)).toEqual(['b','a','previous']);
  expect([a,previous,b].sort((a,b)=>compareFlightHistory(a,b,'delay')).map(v=>v.id)).toEqual(['previous','b','a']);
  expect(compareFlightHistory(f('unknown1'),f('unknown2'))).toBe(0);
 });
});
