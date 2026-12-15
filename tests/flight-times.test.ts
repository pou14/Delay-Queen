import {describe,it,expect} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {FlightTimes,formatFlightTime,operationalStatus,timeDifference} from '../src/FlightTimes';
describe('flight times and operational status',()=>{
 it('formats each airport time in its own verified zone with dates, or labels UTC',()=>{
  expect(formatFlightTime('2026-09-12T07:20:00Z','Europe/London')).toContain('08:20');
  expect(formatFlightTime('2026-09-12T15:10:00Z','America/New_York')).toContain('11:10');
  expect(formatFlightTime('2026-09-12T15:10:00Z','invalid')).toContain('15:10 UTC');
  expect(formatFlightTime(null,'UTC')).toBe('—');
  expect(formatFlightTime('2026-01-01T09:00:00Z','Pacific/Honolulu')).toContain('2025');
 });
 it('distinguishes estimated early arrival from unknown confirmed times',()=>{
  expect(timeDifference('2026-09-12T15:10:00Z','2026-09-12T14:45:00Z')).toBe('提早 25 分鐘');
  const html=renderToStaticMarkup(createElement(FlightTimes,{snapshot:{airline:'X',origin:'LHR',destination:'JFK',operational:'landed',departure_delay:null,arrival_delay:null,scheduled_arrival:'2026-09-12T15:10:00Z',estimated_arrival:'2026-09-12T14:45:00Z'}}));
  expect(html).toContain('提早 25 分鐘');expect(html).toContain('尚無資料');expect(html).toContain('預估提早 25 分鐘');expect(html).toContain('UTC');
 });
 it('distinguishes operational status from delay status',()=>{expect(operationalStatus('landed')).toBe('已抵達');expect(operationalStatus('landed','2026-09-12T15:00:00Z')).toBe('已抵達');expect(operationalStatus('cancelled')).toBe('已取消');});
});
