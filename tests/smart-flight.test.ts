import {describe,it,expect} from 'vitest';
import {calculateFlightTimes,completionHint,monitoringArrival,arrivalGrace} from '../src/smart-flight';
import {nextCheck} from '../worker/tracking';
const sample={scheduled_departure:'2026-08-20T22:50:00-04:00',scheduled_arrival:'2026-08-21T07:05:00-04:00',estimated_departure:'2026-08-20T23:25:00-04:00',departure_movement:{runway_utc:'2026-08-21T03:25:00Z',quality:['Live']},actual_arrival:null};
describe('Smart flight data',()=>{
 it('calculates the missing arrival estimate, without changing actual data',()=>{
  const result=calculateFlightTimes(sample);
  expect(result.departureShift).toBe(35);
  expect(result.calculatedArrival).toBe('2026-08-21T11:40:00.000Z');
  expect(sample.actual_arrival).toBeNull();
 });
 it('does not replace a provider ETA or a confirmed arrival',()=>{
  for(const field of ['estimated_arrival','actual_arrival'] as const){
   const result=calculateFlightTimes({...sample,[field]:'2026-08-21T12:00:00Z'});
   expect(result.calculatedArrival).toBeNull();
   expect(result.expectedArrival).toBe('2026-08-21T12:00:00Z');
  }
 });
 it('honors recorded delay corrections, including zero, for calculations',()=>{
  expect(calculateFlightTimes(sample,0).calculatedArrival).toBe('2026-08-21T11:05:00.000Z');
  expect(calculateFlightTimes(sample,35,10).calculatedArrival).toBe('2026-08-21T11:15:00.000Z');
 });
 it('calculates missing departure time without manufacturing an actual timestamp',()=>{
  expect(calculateFlightTimes({scheduled_departure:sample.scheduled_departure,departure_delay:35}).calculatedDeparture).toBe('2026-08-21T03:25:00.000Z');
  expect(calculateFlightTimes({scheduled_arrival:sample.scheduled_arrival}).calculatedArrival).toBeNull();
 });
 it('requires departure evidence and a grace period for presumed completion',()=>{
  const expected=Date.parse(monitoringArrival(sample)!);
  expect(completionHint(sample,'in_flight',expected+arrivalGrace-1)).toBeNull();
  expect(completionHint(sample,'in_flight',expected+arrivalGrace)).toBe('推定已完成 · 待確認');
  expect(completionHint({...sample,departure_movement:undefined},'scheduled',expected+arrivalGrace)).toBeNull();
  for(const status of ['landed','cancelled','diverted'])expect(completionHint(sample,status,expected+arrivalGrace)).toBeNull();
 });
 it('distinguishes reliable runway evidence from approximate landing data',()=>{
  const at=Date.parse('2026-08-21T12:00:00Z'),runway_utc='2026-08-21T11:30:00Z';
  expect(completionHint({...sample,arrival_movement:{runway_utc,quality:['Live']}},'in_flight',at)).toBe('有降落紀錄 · 待確認');
  expect(completionHint({...sample,arrival_movement:{runway_utc,quality:['Approximate']}},'in_flight',at)).toBeNull();
 });
 it('stops at a confirmed landing and bounds missing-status follow-ups',()=>{
  const arrival=monitoringArrival(sample)!,end=Date.parse(arrival);
  expect(nextCheck(end,sample.scheduled_departure,arrival,'landed')).toBeNull();
  expect(nextCheck(end+30*60_000,sample.scheduled_departure,arrival,'in_flight')).toBe(end+arrivalGrace);
  expect(nextCheck(end+arrivalGrace,sample.scheduled_departure,arrival,'in_flight')).toBeNull();
  expect(nextCheck(end+arrivalGrace,sample.scheduled_departure,arrival,'unknown',1)).toBeNull();
 });
});
