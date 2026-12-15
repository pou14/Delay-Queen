import {airlineKey} from './airlines';
import {departureTier,isDiaryDelayed} from './punctuality';
import {completedDeparture,diaryDeparture,historicalCompletion,type DepartureSource} from './smart-flight';
import {resolveFlightField,type FieldOverride} from './flight-field-overrides';
export type Movement={scheduled_local:string|null;revised_local:string|null;runway_utc:string|null;runway_local:string|null;predicted_utc:string|null;predicted_local:string|null;quality:string[];revised_event:string};
export type FlightSnapshot={time_provenance?:string;departure_movement?:Movement;arrival_movement?:Movement;airline:string;origin:string;destination:string;operational:string;departure_delay:number|null;arrival_delay:number|null;scheduled_departure?:string|null;scheduled_arrival?:string|null;estimated_departure?:string|null;estimated_arrival?:string|null;actual_departure?:string|null;actual_arrival?:string|null;estimated_departure_delay?:number|null;estimated_arrival_delay?:number|null;origin_timezone?:string|null;destination_timezone?:string|null};
export type FlightField='airline'|'origin'|'destination'|'operational'|'departure_delay'|'arrival_delay'|'actual_departure'|'actual_arrival';
export type FlightOverrides=Partial<Record<FlightField,FieldOverride<string|number>>>;
export type Flight={independent_fields?:Pick<Flight,'airline'|'origin'|'destination'|'operational'|'departure_delay'|'arrival_delay'>;clear_actual_departure?:boolean;clear_actual_arrival?:boolean;field_overrides?:FlightOverrides;manual_actual_departure?:string|null;manual_actual_arrival?:string|null;departure_source?:DepartureSource;retained_departure_estimate?:number|null;retained_departure_is_estimated?:boolean;arrival_confirmed?:boolean;early_arrival_minutes?:number;completion_estimated?:boolean;id:string;number:string;date:string;airline:string;origin:string;destination:string;operational:string;departure_delay:number|null;arrival_delay:number|null;notes:string;development_seed?:string|null;provenance?:string;tracking?:{source:string;state:string;last_checked_at:number|null;next_check_at?:number|null;expires_at?:number|null;snapshot?:FlightSnapshot|null}};
/** Omit temporary historical overlays from retained reports and achievement state. */
export function independentFlight(f:Flight):Flight {
 if(f.tracking?.source!=='aerodatabox')return f;
 const independent=f.independent_fields;
 if(independent)return {...f,...independent,tracking:undefined,provenance:'manual',departure_source:undefined};
 // Older fixture responses contain independent fields already; actual server responses
 // identify resolved historical data and must fail closed without the independent copy.
 const o=f.field_overrides??{};
 const value=(key:'airline'|'origin'|'destination'|'operational'|'departure_delay'|'arrival_delay')=>resolveFlightField(f.provenance==='aerodatabox'?null:f[key],o[key]).value;
 return {...f,airline:String(value('airline')??''),origin:String(value('origin')??''),destination:String(value('destination')??''),operational:String(value('operational')??'unknown'),departure_delay:typeof value('departure_delay')==='number'?value('departure_delay') as number:null,arrival_delay:typeof value('arrival_delay')==='number'?value('arrival_delay') as number:null,tracking:undefined,provenance:'manual',departure_source:undefined};
}
export function exportableFlights(flights:Flight[]):Flight[] {return flights.filter(f=>f.tracking?.source!=='aerodatabox'||['landed','cancelled','diverted'].includes(independentFlight(f).operational)).map(independentFlight)}
/** Materialize the saved provider overlay without changing independent fields. */
function rawLiveSnapshot(f:Flight,now:number):Flight {
 void now;const p=f.tracking?.snapshot;
 if(f.field_overrides){
  const o=f.field_overrides;
  const text=(field:'airline'|'origin'|'destination'|'operational',fallback:string)=>{const result=resolveFlightField(p?.[field]??fallback,o[field]);return typeof result.value==='string'?result.value:field==='operational'?'unknown':''};
  const delay=(field:'departure_delay'|'arrival_delay')=>{const result=resolveFlightField(p?.[field]??f[field],o[field]);return typeof result.value==='number'?result.value:null};
  const source=resolveFlightField(p?.departure_delay??f.departure_delay,o.departure_delay).source;
  return {...f,airline:text('airline',f.airline),origin:text('origin',f.origin),destination:text('destination',f.destination),operational:text('operational',f.operational),departure_delay:delay('departure_delay'),arrival_delay:delay('arrival_delay'),departure_source:source==='manual'?'manual':source==='provider'&&p?.time_provenance==='approximate_historical'?'approximate_historical':undefined};
 }
 return p?{...f,airline:f.airline||p.airline,origin:f.origin||p.origin,destination:f.destination||p.destination,operational:p.operational,departure_delay:f.departure_delay??p.departure_delay,arrival_delay:f.arrival_delay??p.arrival_delay,departure_source:f.departure_delay!==null?'manual':p.time_provenance==='approximate_historical'?'approximate_historical':undefined}:f;
}
// Use this view for cards, statistics, sorting, achievements and rankings.
// Edit forms still use the original API response, not this derived copy.
export function withLiveSnapshot(f:Flight,now:number):Flight {
 const base=rawLiveSnapshot(f,now);
 const presumed=base.tracking?.source==='aerodatabox'&&historicalCompletion(base.tracking.snapshot,base.operational,now,!!base.field_overrides?.operational,base.field_overrides?.actual_arrival?.kind==='cleared');
 const raw=presumed?{...base,operational:'landed',completion_estimated:true}:base;
 if(!['landed','departed','in_flight'].includes(raw.operational))return raw;
 const delay=diaryDeparture(raw.departure_delay,raw.tracking?.snapshot,!!raw.field_overrides?.departure_delay,raw.departure_source,raw.retained_departure_estimate,raw.field_overrides?.actual_departure?.kind==='cleared',raw.retained_departure_is_estimated!==false,raw.field_overrides?.actual_arrival?.kind==='cleared');
 const effectiveDelay=completedDeparture(
   delay,raw.operational,!!raw.field_overrides?.departure_delay
 );
 return {...raw,departure_delay:effectiveDelay.minutes,departure_source:effectiveDelay.source};
}
export const completed=(f:Flight)=>f.operational==='landed';
export const punctuality=(f:Flight)=>f.operational==='cancelled'?'Cancelled':!completed(f)||f.departure_delay===null?'Unknown':departureTier(f.departure_delay)==='unknown'?'Unknown':isDiaryDelayed(f.departure_delay)?'Delayed':'On time';
export function stats(fs:Flight[]){const done=fs.filter(completed),known=done.filter(f=>departureTier(f.departure_delay)!=='unknown'),delayed=known.filter(f=>isDiaryDelayed(f.departure_delay)),minorDelayed=known.filter(f=>departureTier(f.departure_delay)==='minor-delay').length,mins=known.map(f=>f.departure_delay!).sort((a,b)=>a-b);return {done:done.length,delayed:delayed.length,minorDelayed,majorDelayed:delayed.length-minorDelayed,onTime:known.length-delayed.length,cancelled:fs.filter(f=>f.operational==='cancelled').length,rate:known.length?Math.round(delayed.length/known.length*100):null,total:mins.reduce((a,b)=>a+b,0),arrival:done.reduce((n,f)=>n+(f.arrival_delay??0),0),average:mins.length?Math.round(mins.reduce((a,b)=>a+b,0)/mins.length):null,median:mins.length?(mins[Math.floor((mins.length-1)/2)]+mins[Math.floor(mins.length/2)])/2:null,longest:mins.at(-1)??null};}
// Existing achievement requirements retain their original 30-minute cutoff.
const achievementPunctuality=(f:Flight)=>f.operational==='cancelled'?'Cancelled':!completed(f)||departureTier(f.departure_delay)==='unknown'?'Unknown':departureTier(f.departure_delay)==='delayed'?'Delayed':'On time';
export function achievements(fs:Flight[],airports:Record<string,AirportInfo>={}){const s=stats(fs),done=fs.filter(completed).sort((a,b)=>a.date.localeCompare(b.date));let ds=0,os=0,dm=0,om=0;for(const f of done){const p=achievementPunctuality(f);ds=p==='Delayed'?ds+1:0;os=p==='On time'?os+1:0;dm=Math.max(dm,ds);om=Math.max(om,os)}const delayed=done.filter(f=>achievementPunctuality(f)==='Delayed');const groups=new Map<string,number>();delayed.forEach(f=>{if(f.airline){const airline=airlineKey(f.airline,f.date);groups.set(airline,(groups.get(airline)??0)+1)}});return [['👑','Delay Queen',s.majorDelayed,10],['🏠','Airport Resident',s.total,1440],['💀','Vacation Cancelled',s.cancelled,1],['🔁','Déjà Vu',dm,3],['🍀','Finally Lucky',om,3],['🐌','Walking Might Be Faster',s.longest??0,300],['🌍','Internationally Unlucky',new Set(delayed.map(f=>airports[f.origin]?.country).filter(Boolean)).size,3],['🎰','Airport Roulette',new Set(delayed.map(f=>f.origin).filter(Boolean)).size,5],['🤝',"It’s Not You, It’s the Airline",Math.max(0,...groups.values()),5],['✈️','Frequent Flyer',s.done,25],['🏆','Professional Passenger',s.done,50],['🎬','Movie Marathon',s.total,360],['🥇','Personal Best',s.onTime+s.minorDelayed,1]] as [string,string,number,number][]}
export type AirportInfo={city:string;country:string;lat:number;lon:number};
export function streaks(fs:Flight[]){let delayed=0,onTime=0,longestDelayed=0,longestOnTime=0;for(const f of fs.filter(completed).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))){const p=punctuality(f);delayed=p==='Delayed'?delayed+1:0;onTime=p==='On time'?onTime+1:0;longestDelayed=Math.max(longestDelayed,delayed);longestOnTime=Math.max(longestOnTime,onTime)}return {currentDelay:delayed,longestDelayed,longestOnTime}}
export function travelStats(fs:Flight[],airports:Record<string,AirportInfo>){const done=fs.filter(completed),codes=new Set(done.flatMap(f=>[f.origin,f.destination]).filter(x=>!!airports[x]));let km=0,missing=0;for(const f of done){const a=airports[f.origin],b=airports[f.destination];if(!a||!b){missing++;continue}const r=Math.PI/180,dlat=(b.lat-a.lat)*r,dlon=(b.lon-a.lon)*r,h=Math.sin(dlat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dlon/2)**2;km+=6371*2*Math.asin(Math.sqrt(Math.min(1,h)))}return {airports:codes.size,cities:new Set([...codes].map(x=>airports[x].city).filter(Boolean)).size,countries:new Set([...codes].map(x=>airports[x].country).filter(Boolean)).size,distanceKm:Math.round(km),missingRoutes:missing}}
