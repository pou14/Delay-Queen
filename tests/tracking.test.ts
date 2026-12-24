import {describe,expect,it,vi} from 'vitest';
import {FlightAwareProvider,normalizeResponse,localDate} from '../worker/provider';
import {liveAllowed,nextCheck,monitoringStart,gateArrivalFollowup} from '../worker/tracking';
const fixture={num_pages:1,flights:[{fa_flight_id:'BR52-1',origin:{code_iata:'TPE',timezone:'Asia/Taipei'},destination:{code_iata:'SFO',timezone:'America/Los_Angeles'},scheduled_out:'2025-01-15T16:30:00Z',scheduled_in:'2025-01-16T05:00:00Z',estimated_out:'2025-01-15T17:00:00Z',actual_out:'2025-01-15T16:50:00Z',actual_in:'2025-01-16T04:55:00Z',operator_iata:'BR',cancelled:false,diverted:false}]};
describe('FlightAware parsing',()=>{it('matches local departure dates and separates actual and estimated delays',()=>{const x=normalizeResponse(fixture,'BR52','2025-01-16')[0];expect(x.operational).toBe('landed');expect(x.departure_delay).toBe(20);expect(x.arrival_delay).toBe(0);expect(x.estimated_departure_delay).toBe(30);expect(localDate('2025-01-15T16:30:00Z','Asia/Taipei')).toBe('2025-01-16');expect(normalizeResponse(fixture,'BR52','2025-01-15')).toEqual([])});it('keeps missing actual times unknown and handles cancellation',()=>{const f=structuredClone(fixture);Object.assign(f.flights[0],{cancelled:true,actual_out:null,actual_in:null});const x=normalizeResponse(f,'BR52','2025-01-16')[0];expect(x.operational).toBe('cancelled');expect(x.departure_delay).toBeNull()});it('makes a one-page request and handles outages',async()=>{const fetcher=vi.fn(async()=>new Response(JSON.stringify(fixture),{status:200}));const p=new FlightAwareProvider('test-key',fetcher as typeof fetch);expect((await p.search('BR52','2025-01-16'))).toHaveLength(1);const url=String(fetcher.mock.calls[0]?.[0]);expect(url).toContain('max_pages=1');const broken=new FlightAwareProvider('x',vi.fn(async()=>new Response('',{status:429})) as typeof fetch);await expect(broken.search('BR52','2025-01-16')).rejects.toThrow('rate limit')});it('reports upstream status without exposing response bodies',async()=>{const broken=new FlightAwareProvider('test-key',vi.fn(async()=>new Response('private provider detail',{status:400})) as typeof fetch);await expect(broken.search('AA1392','2026-12-13')).rejects.toThrow(/^Flight information is temporarily unavailable \(HTTP 400\)\.$/)});it('rejects oversized and malformed responses',()=>{expect(()=>normalizeResponse({num_pages:2,flights:[]},'AA1','2025-01-01')).toThrow();expect(()=>normalizeResponse({},'AA1','2025-01-01')).toThrow()})});
it('keeps live access off unless every explicit licensee gate is present',()=>{const env={FLIGHT_PROVIDER:'flightaware',FLIGHTAWARE_ENABLED:'true',FLIGHTAWARE_LICENSE_CONFIRMED:'true',FLIGHTAWARE_API_KEY:'x',FLIGHTAWARE_LICENSEE_EMAIL:'a@example.test',ADMIN_GOOGLE_EMAIL:'a@example.test'} as Parameters<typeof liveAllowed>[0];expect(liveAllowed(env,{role:'admin',email:'a@example.test'})).toBe(true);expect(liveAllowed({...env,FLIGHTAWARE_ENABLED:'false'},{role:'admin',email:'a@example.test'})).toBe(false);expect(liveAllowed(env,{role:'member',email:'a@example.test'})).toBe(false);expect(liveAllowed(env,{role:'admin',email:'b@example.test'})).toBe(false)});
it('schedules bounded retries and stops for terminal flights',()=>{const n=Date.parse('2025-01-01T00:00:00Z');expect(nextCheck(n,null,null,'cancelled')).toBeNull();expect(nextCheck(n,null,null,'landed')).toBeNull();expect(nextCheck(n,null,null,'landed',0,'2025-01-01T00:00:00Z')).toBeNull();expect(nextCheck(n,null,null,'unknown',1)).toBe(n+15*60_000);expect(nextCheck(n,'2025-01-03T00:00:00Z',null,'scheduled')).toBe(n+24*60*60_000)});

it('monitors estimated delays and in-flight arrivals within a finite window',()=>{const h=3600000,start=Date.parse('2026-06-01T12:00:00Z'),sched=new Date(start).toISOString(),arrival=new Date(start+10*h).toISOString(),late=new Date(start+4*h).toISOString();expect(nextCheck(start-30*h,sched,arrival,'scheduled')).toBe(start-24*h);expect(nextCheck(start-h,sched,arrival,'scheduled',0,null,late)).toBe(start+h);expect(nextCheck(start+2*h,sched,arrival,'in_flight')).toBe(start+5*h);expect(nextCheck(start+10*h,sched,arrival,'landed')).toBeNull();expect(nextCheck(start+22*h,sched,arrival,'landed')).toBeNull();expect(nextCheck(start+48*h,sched,arrival,'unknown',5)).toBeNull();expect(nextCheck(start,null,null,'cancelled')).toBeNull();});
it.each([[2,5],[12,8]])('estimates normal monitoring for a %i-hour flight as %i checks',(duration,count)=>{
 const h=3600000,start=Date.parse('2026-06-01T12:00:00Z'),departure=new Date(start).toISOString(),arrival=new Date(start+duration*h).toISOString();let at=start-24*h,checks=0;
 while(at!==null&&checks<30){checks++;const done=at>=start+duration*h;at=nextCheck(at,departure,arrival,done?'landed':at>=start?'in_flight':'scheduled',0,done?arrival:null)}
 expect(checks).toBe(count);
});

it('waits until three days before original departure, including failed checks',()=>{
 const h=3600000,start=Date.parse('2027-01-15T12:00:00Z'),scheduled=new Date(start).toISOString();
 expect(monitoringStart('2027-01-15',scheduled)).toBe(start-72*h);
 expect(monitoringStart('2027-01-15')).toBe(Date.parse('2027-01-12T00:00:00Z'));
 expect(nextCheck(start-100*h,scheduled,null,'unknown')).toBe(start-72*h);
 expect(nextCheck(start-100*h,scheduled,null,'unknown',2)).toBe(start-72*h);
 expect(nextCheck(start-48*h,null,null,'unknown')).toBe(start-42*h);
});
it('checks overdue departures every thirty minutes and preserves arrival cutoff',()=>{
 const h=3600000,start=Date.parse('2027-01-15T12:00:00Z'),scheduled=new Date(start).toISOString(),arrival=new Date(start+8*h).toISOString(),late=new Date(start+5*h).toISOString();
 expect(nextCheck(start+h,scheduled,arrival,'scheduled',0,null,late)).toBe(start+1.5*h);
 expect(nextCheck(start+h,scheduled,arrival,'unknown')).toBe(start+1.5*h);
 expect(nextCheck(start+h,scheduled,arrival,'in_flight')).toBe(start+4*h);
 expect(nextCheck(start+10*h,scheduled,arrival,'unknown')).toBeNull();
});

it('allows only one bounded gate arrival follow-up',()=>{
 const now=Date.parse('2025-01-16T02:00:00Z');
 const match={...normalizeResponse(fixture,'BR52','2025-01-16')[0],operational:'landed',actual_arrival:null,arrival_delay:null,scheduled_departure:new Date(now-3600000).toISOString(),scheduled_arrival:new Date(now).toISOString(),estimated_arrival:new Date(now).toISOString()};
 expect(gateArrivalFollowup(now,match)).toBe(now+3600000);
 expect(gateArrivalFollowup(now,match,true)).toBeNull();
 expect(gateArrivalFollowup(now,{...match,actual_arrival:new Date(now).toISOString()})).toBeNull();
 expect(gateArrivalFollowup(now+3*3600000,match)).toBeNull();
});
