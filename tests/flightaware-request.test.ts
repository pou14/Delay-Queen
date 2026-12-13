import {describe,expect,it,vi} from 'vitest';
import {FlightAwareProvider,normalizeResponse} from '../worker/provider';

const flight=(scheduled:string, overrides:Record<string,unknown>={})=>({
  fa_flight_id:'fixture-instance',origin:{code_iata:'DFW',timezone:'America/Chicago'},destination:{code_iata:'IAH'},
  scheduled_out:scheduled,scheduled_in:null,actual_out:null,actual_in:null,cancelled:false,diverted:false,...overrides,
});

describe('FlightAware current flight lookup',()=>{
 it('sends the requested designator, one page and no date range',async()=>{
  const fetcher=vi.fn(async()=>Response.json({num_pages:1,flights:[flight('2026-12-14T01:07:00Z')]}));
  const result=await new FlightAwareProvider('fixture-key',fetcher as typeof fetch).search('AA1392','2026-12-13');
  expect(result).toHaveLength(1);const [url,options]=fetcher.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe('https://aeroapi.flightaware.com/aeroapi/flights/AA1392?ident_type=designator&max_pages=1');
  expect(new URL(url).searchParams.has('start')).toBe(false);expect(new URL(url).searchParams.has('end')).toBe(false);
  expect(options.headers).toEqual({'x-apikey':'fixture-key'});expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('matches local departure dates and keeps multiple qualifying flights',()=>{
  const result=normalizeResponse({num_pages:1,flights:[flight('2026-12-14T01:07:00Z'),flight('2026-12-14T04:00:00Z',{fa_flight_id:'fixture-second'}),flight('2026-12-14T07:00:00Z',{fa_flight_id:'other-date'})]},'AA1392','2026-12-13');
  expect(result.map(f=>f.instance_id)).toEqual(['fixture-instance','fixture-second']);
  expect(result.every(f=>f.actual_departure===null&&f.departure_delay===null)).toBe(true);
 });
 it('uses scheduled runway time for matching only when the scheduled gate time is unavailable',()=>{
  const result=normalizeResponse({num_pages:1,flights:[flight('2026-12-14T01:07:00Z',{scheduled_out:null,scheduled_off:'2026-12-14T01:30:00Z'})]},'AA1392','2026-12-13');
  expect(result).toHaveLength(1);expect(result[0].scheduled_departure).toBeNull();expect(result[0].operational).toBe('scheduled');
 });
 it('returns empty results and does not guess missing or invalid departure time zones',async()=>{
  expect(normalizeResponse({num_pages:1,flights:[]},'AA1392','2026-12-13')).toEqual([]);
  expect(normalizeResponse({num_pages:1,flights:[flight('2026-12-14T01:07:00Z',{origin:{code_iata:'DFW',timezone:null}}),flight('2026-12-14T01:07:00Z',{origin:{code_iata:'DFW',timezone:'invalid'}})]},'AA1392','2026-12-13')).toEqual([]);
 });
 it('distinguishes upstream failures, invalid JSON, malformed payloads and network errors without retries',async()=>{
  for(const [response,message] of [[new Response('private body',{status:400}),'Flight information is temporarily unavailable (HTTP 400).'],[new Response('bad json',{status:200}),'Flight provider returned invalid JSON.'],[Response.json({flights:[],num_pages:2}),'Unexpected provider response.']] as const){
   const fetcher=vi.fn(async()=>response);await expect(new FlightAwareProvider('fixture-key',fetcher as typeof fetch).search('AA1392','2026-12-13')).rejects.toThrow(message);expect(fetcher).toHaveBeenCalledTimes(1);
  }
  const fetcher=vi.fn(async()=>{throw new Error('private network detail')});await expect(new FlightAwareProvider('fixture-key',fetcher as typeof fetch).search('AA1392','2026-12-13')).rejects.toThrow('Flight information is temporarily unavailable.');expect(fetcher).toHaveBeenCalledTimes(1);
 });
});

it('redacts untrusted transport error details while preserving safe diagnostics',async()=>{
 const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
 try{
  const fetcher=vi.fn(async()=>{throw new TypeError('fixture-key private@example.test https://private.test')});
  await expect(new FlightAwareProvider('fixture-key',fetcher as typeof fetch).search('AA1392','2026-12-13')).rejects.toThrow('temporarily unavailable');
  const payload=JSON.parse(String(warn.mock.calls[0][0]));expect(payload).toMatchObject({event:'provider_transport_error',provider:'flightaware',name:'TypeError',message:'[redacted]'});expect(typeof payload.duration_ms).toBe('number');expect(JSON.stringify(payload)).not.toContain('fixture-key');expect(JSON.stringify(payload)).not.toContain('private@example.test');
 }finally{warn.mockRestore()}
});
