import {travelStats,type Flight,type AirportInfo} from '../model';
import {isDiaryDelayed,knownDelayMinutes} from '../punctuality';
import {airlineKey} from '../airlines';
import {displayAirlineLabel} from '../ui-text';
import {flightRecapTiming} from './recapTiming';
import {rankFlights,monthTotals,type MonthTotals} from '../flightAnalytics';
type Group={name:string;count:number;known:number;delayed:number;minutes:number};
const valid=(n:number|null):n is number=>n!==null&&Number.isFinite(n)&&n>=0;
const ordered=(items:Group[],value:(g:Group)=>number)=>items.sort((a,b)=>value(b)-value(a)||b.known-a.known||a.name.localeCompare(b.name));
function groups(flights:Flight[],key:(f:Flight)=>string):Group[]{return rankFlights(flights,key).map(g=>({name:g.name,count:g.completed,known:g.known,delayed:g.delayed,minutes:g.minutes}))}
export function recapInsights(done:Flight[],airports:Record<string,AirportInfo>,previous:Flight[],monthly:MonthTotals[]=monthTotals(done)){
 const times=done.map(f=>({flight:f,...flightRecapTiming(f)}));
 const timed=times.filter(t=>t.minutes!==null),estimated=timed.filter(t=>t.estimated).length;
 const distances=done.filter(f=>[airports[f.origin]?.lat,airports[f.origin]?.lon,airports[f.destination]?.lat,airports[f.destination]?.lon].every(Number.isFinite)).map(f=>({flight:f,km:travelStats([f],airports).distanceKm})).sort((a,b)=>b.km-a.km||a.flight.id.localeCompare(b.flight.id));
 const route=(f:Flight)=>f.origin&&f.destination?[f.origin,f.destination].sort().join(' ↔ '):'';
 const favorite=ordered(groups(done,route),g=>g.count)[0]??null;
 const months=ordered(monthly.map(g=>({name:g.month.slice(5,7),count:g.completed,known:g.known,delayed:g.delayed,minutes:g.minutes})),g=>g.count);
 const busiest=months[0]??null;
 const busiestMonths=busiest?months.filter(g=>g.count===busiest.count).map(g=>Number(g.name)).sort((a,b)=>a-b):[];
 const worstRoute=ordered(groups(done,route).filter(g=>g.delayed>0),g=>g.minutes)[0]??null;
 const punctualAirline=ordered(groups(done,f=>f.airline?airlineKey(f.airline,f.date):'').filter(g=>g.known>=2),g=>1-g.delayed/g.known)[0]??null;
 const paired=done.filter(f=>valid(f.departure_delay)&&valid(f.arrival_delay));
 const recovered=paired.reduce((sum,f)=>sum+Math.max(0,f.departure_delay!-f.arrival_delay!),0);
 const rescued=paired.filter(f=>isDiaryDelayed(f.departure_delay)&&!isDiaryDelayed(f.arrival_delay)).length;
 const known=done.filter(f=>knownDelayMinutes(f.departure_delay)!==null),delayed=known.filter(f=>isDiaryDelayed(f.departure_delay));
 const byId=new Map(times.map(t=>[t.flight.id,t.departureHour]));
 const timeGroup=(f:Flight)=>{const h=byId.get(f.id);return h==null?'':h<6?'0':h<12?'1':h<18?'2':'3'};
 const weekday=(f:Flight)=>{const d=new Date(f.date+'T00:00:00Z');return Number.isFinite(d.getTime())?String(d.getUTCDay()):''};
 const riskiest=(key:(f:Flight)=>string)=>ordered(groups(done,key).filter(g=>g.known>=2&&g.delayed>0),g=>g.delayed/g.known)[0]??null;
 const prior=previous.filter(f=>f.operational==='landed'&&knownDelayMinutes(f.departure_delay)!==null);
 const priorRate=prior.length?Math.round(prior.filter(f=>isDiaryDelayed(f.departure_delay)).length/prior.length*100):null;
 return {travelMinutes:timed.reduce((sum,t)=>sum+(t.minutes??0),0),timed:timed.length,estimated,longest:distances[0]??null,shortest:distances.at(-1)??null,favorite,busiest,busiestMonths,worstRoute,punctualAirline:punctualAirline?{...punctualAirline,name:displayAirlineLabel(punctualAirline.name)}:null,paired:paired.length,recovered,rescued,meanDelayed:delayed.length?Math.round(delayed.reduce((sum,f)=>sum+f.departure_delay!,0)/delayed.length):null,riskiestTime:riskiest(timeGroup),riskiestDay:riskiest(weekday),priorRate,priorKnown:prior.length};
}
