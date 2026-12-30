import {completed,stats,streaks,travelStats,exportableFlights,type Flight,type AirportInfo} from './model';
import {isDiaryDelayed,knownDelayMinutes} from './punctuality';
import {airlineKey} from './airlines';
import {localizeCity} from './localization';

// Increment whenever an aggregate's semantics or output schema changes.
export const ANALYTICS_VERSION=4;
export type Rank={name:string;known:number;delayed:number;minutes:number;completed:number};
export function rankFlights(flights:readonly Flight[],key:(f:Flight)=>string):Rank[]{
 const groups=new Map<string,Rank>();
 for(const f of flights){
  if(!completed(f))continue;
  const name=key(f);if(!name)continue;
  const g=groups.get(name)??{name,known:0,delayed:0,minutes:0,completed:0};
  g.completed++;
  const minutes=knownDelayMinutes(f.departure_delay);if(minutes!==null){g.known++;g.minutes+=minutes;if(isDiaryDelayed(f.departure_delay))g.delayed++}
  groups.set(name,g);
 }
 return [...groups.values()].sort((a,b)=>b.delayed-a.delayed||a.name.localeCompare(b.name));
}
export type MonthTotals={month:string;completed:number;known:number;delayed:number;minutes:number};
export function monthTotals(flights:readonly Flight[]):MonthTotals[]{
 const groups=new Map<string,MonthTotals>();
 for(const f of flights){
  if(!completed(f)||!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(f.date))continue;
  const month=f.date.slice(0,7),g=groups.get(month)??{month,completed:0,known:0,delayed:0,minutes:0};
  g.completed++;
  const minutes=knownDelayMinutes(f.departure_delay);if(minutes!==null){g.known++;g.minutes+=minutes;if(isDiaryDelayed(f.departure_delay))g.delayed++}
  groups.set(month,g);
 }
 return [...groups.values()].sort((a,b)=>a.month.localeCompare(b.month));
}
export function airportVisits(flights:readonly Flight[],airports:Record<string,AirportInfo>){
 const groups=new Map<string,{code:string;count:number;first:string;last:string}>();
 for(const f of flights){
  if(!completed(f))continue;
  for(const code of new Set([f.origin,f.destination])){
   if(!airports[code])continue;
   const g=groups.get(code)??{code,count:0,first:f.date,last:f.date};g.count++;if(f.date<g.first)g.first=f.date;if(f.date>g.last)g.last=f.date;groups.set(code,g);
  }
 }
 return [...groups.values()].sort((a,b)=>a.code.localeCompare(b.code));
}
export function summarizeAnalytics(flights:Flight[],airports:Record<string,AirportInfo>={}){
 return {stats:stats(flights),streak:streaks(flights),travel:travelStats(flights,airports),months:monthTotals(flights),airlines:rankFlights(flights,f=>airlineKey(f.airline,f.date)),origins:rankFlights(flights,f=>f.origin),cities:rankFlights(flights,f=>localizeCity(airports[f.origin]?.city)),visits:airportVisits(flights,airports)};
}
export type AnalyticsPeriod=ReturnType<typeof summarizeAnalytics>;
export type AnalyticsSnapshot={version:number;scope:'private'|'export';airportKey:string;all:AnalyticsPeriod;years:Record<string,AnalyticsPeriod>};
export function buildAnalytics(flights:Flight[],airports:Record<string,AirportInfo>,scope:AnalyticsSnapshot['scope']):AnalyticsSnapshot{
 const years=new Map<string,Flight[]>();
 for(const f of flights){const y=f.date.slice(0,4);if(!/^\d{4}$/.test(y))continue;const group=years.get(y)??[];group.push(f);years.set(y,group)}
 return {version:ANALYTICS_VERSION,scope,airportKey:analyticsAirportKey(flights,airports),all:summarizeAnalytics(flights,airports),years:Object.fromEntries([...years].sort(([a],[b])=>a.localeCompare(b)).map(([year,rows])=>[year,summarizeAnalytics(rows,airports)]))};
}
// This is the only projection used by shareable annual PNGs and animated exports.
// Server-projected records are already resolved. Never re-derive them from live data.
export function approvedAnalyticsFlights(flights:readonly Flight[]):Flight[]{
 return flights.flatMap(f=>{
  if(f.recap_export_fields===null)return [];
  if(f.recap_export_fields)return [{id:f.id,number:f.number,date:f.date,notes:'',...f.recap_export_fields}];
  if(f.tracking?.source==='flightaware'&&f.tracking.snapshot)return [];
  return exportableFlights([f]).map(v=>({...v,notes:''}));
 });
}
export function validAnalytics(snapshot:AnalyticsSnapshot|null|undefined,scope:AnalyticsSnapshot['scope']):snapshot is AnalyticsSnapshot{return !!snapshot&&snapshot.version===ANALYTICS_VERSION&&snapshot.scope===scope&&typeof snapshot.airportKey==='string'&&!!snapshot.all&&!!snapshot.years}

// Stable keys use only fields that affect the common aggregates, not notes,
// provider payloads, display language, or transport-specific metadata.
export function analyticsAirportKey(flights:readonly Flight[],airports:Record<string,AirportInfo>){
 const codes=[...new Set(flights.flatMap(f=>[f.origin,f.destination]))].sort();
 return JSON.stringify(codes.map(code=>{const a=airports[code];return [code,a?[a.lat,a.lon,a.city,a.country]:null]}));
}
function metricInputs(flights:readonly Flight[]){
 return JSON.stringify([...flights].sort((a,b)=>a.id.localeCompare(b.id)).map(f=>[f.id,f.date,f.airline,f.origin,f.destination,f.operational,f.departure_delay,f.arrival_delay]));
}
export function reusableExportAnalytics(snapshot:AnalyticsSnapshot|null|undefined,flights:readonly Flight[],airports:Record<string,AirportInfo>){
 return validAnalytics(snapshot,'export')&&snapshot.airportKey===analyticsAirportKey(approvedAnalyticsFlights(flights),airports)?snapshot:null;
}
export function privateAnalytics(flights:Flight[],approved:Flight[],airports:Record<string,AirportInfo>,saved?:AnalyticsSnapshot|null):AnalyticsSnapshot{
 if(validAnalytics(saved,'export')&&saved.airportKey===analyticsAirportKey(flights,airports)&&metricInputs(flights)===metricInputs(approved))return {...saved,scope:'private'};
 return buildAnalytics(flights,airports,'private');
}
