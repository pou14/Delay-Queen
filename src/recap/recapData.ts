import {withLiveSnapshot, type AirportInfo, type Flight} from '../model';
import {approvedAnalyticsFlights,summarizeAnalytics,validAnalytics,type AnalyticsSnapshot} from '../flightAnalytics';
import {departureTier, isDiaryDelayed} from '../punctuality';
import {compareFlightHistory} from '../flight-history-order';

import {displayAirlineLabel} from '../ui-text';
import {annualAchievements,type RecapUnlock} from './recapAchievements';
import {recapInsights} from './recapInsights';

export type Route = {flight: Flight; points: [number, number][]; tier: ReturnType<typeof departureTier>};
// Spherical interpolation, with longitudes unwrapped to avoid a line across the date line.
export function greatCircle(a: AirportInfo, b: AirportInfo): [number, number][] {
  const r = Math.PI / 180;
  const xyz = (p: AirportInfo) => [Math.cos(p.lat*r)*Math.cos(p.lon*r), Math.cos(p.lat*r)*Math.sin(p.lon*r), Math.sin(p.lat*r)];
  const x=xyz(a), y=xyz(b), angle=Math.acos(Math.max(-1,Math.min(1,x.reduce((s,n,i)=>s+n*y[i],0))));
  const points: [number,number][]=[];
  for(let i=0;i<=48;i++) {
    const t=i/48;
    let lon:number,lat:number;
    if (angle<1e-8 || Math.abs(Math.sin(angle))<1e-8) {lon=a.lon+((((b.lon-a.lon)+540)%360)-180)*t;lat=a.lat+(b.lat-a.lat)*t;}
    else {const v=x.map((n,j)=>n*Math.sin((1-t)*angle)/Math.sin(angle)+y[j]*Math.sin(t*angle)/Math.sin(angle));lon=Math.atan2(v[1],v[0])/r;lat=Math.atan2(v[2],Math.hypot(v[0],v[1]))/r;}
    if(points.length) {const prev=points[points.length-1][0];while(lon-prev>180)lon-=360;while(lon-prev< -180)lon+=360;}
    points.push([lon,lat]);
  }
  return points;
}
export function prepareRecap(flights:Flight[],year:string,airports:Record<string,AirportInfo>,unlocks:readonly RecapUnlock[]|null=null,scope:'private'|'export'='export',now=Date.now(),analytics?:AnalyticsSnapshot|null,privateFlights?:Flight[]) {
  // The caller supplies only the current user's diary, never friend or leaderboard data.
  // FlightAware live snapshots are also temporary overlays; API responses do not
  // expose their independent fields, so omit these records rather than guess.
  const resolved=scope==='private'?(privateFlights??flights.map(f=>withLiveSnapshot(f,now))).map(f=>({...f,notes:''})):approvedAnalyticsFlights(flights);
  const records=resolved.filter(f=>f.date.slice(0,4)===year).sort((a,b)=>compareFlightHistory(a,b,'oldest')||a.id.localeCompare(b.id));
  const summary=(validAnalytics(analytics,scope)?analytics.years[year]:undefined)??summarizeAnalytics(records,airports);
  const done=records.filter(f=>f.operational==='landed');
  const known=done.filter(f=>departureTier(f.departure_delay)!=='unknown');
  const routes:Route[]=done.flatMap(f=>{const a=airports[f.origin],b=airports[f.destination];return a&&b&&[a.lat,a.lon,b.lat,b.lon].every(Number.isFinite)?[{flight:f,points:greatCircle(a,b),tier:departureTier(f.departure_delay)}]:[]});
  const worst=known.filter(f=>isDiaryDelayed(f.departure_delay)).sort((a,b)=>(b.departure_delay??0)-(a.departure_delay??0)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id))[0];
  const ranking=summary.airlines.filter(a=>a.delayed>0).map(a=>({name:displayAirlineLabel(a.name),count:a.delayed}));
  const winner=ranking[0],s=summary.stats;
  const outcomes={ontime:s.onTime,minorDelay:s.minorDelayed,delayed:s.majorDelayed,cancelled:s.cancelled,unknown:s.done-s.delayed-s.onTime};
  const monthly=Array.from({length:12},(_,i)=>{const month=summary.months.find(m=>Number(m.month.slice(5,7))===i+1);return {month:i+1,known:month?.known??0,minutes:month?.known?month.minutes:null}});
  const mappedAirports:Record<string,AirportInfo>=Object.fromEntries([...new Set(routes.flatMap(r=>[r.flight.origin,r.flight.destination]))].map(code=>[code,airports[code]]));
  return {year,scope,insights:recapInsights(done,airports,resolved.filter(f=>f.date.slice(0,4)===String(Number(year)-1)),summary.months),monthCounts:Array.from({length:12},(_,i)=>summary.months.find(m=>Number(m.month.slice(5,7))===i+1)?.completed??0),achievements:annualAchievements(unlocks,year),records,done,known,routes,mappedAirports,worst,airline:winner??null,ranking,outcomes,monthly,stats:summary.stats,travel:summary.travel,flightaware:records.some(f=>f.provenance==='flightaware'||f.tracking?.source==='flightaware'),aerodatabox:records.some(f=>f.provenance==='aerodatabox'||f.tracking?.source==='aerodatabox'),estimated:done.some(f=>f.completion_estimated||f.departure_source==='approximate_historical'||f.retained_departure_is_estimated)};
}
export type RecapData=ReturnType<typeof prepareRecap>;
