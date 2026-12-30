import {exportableFlights, withLiveSnapshot, stats, travelStats, type AirportInfo, type Flight} from '../model';
import {departureTier, isDiaryDelayed} from '../punctuality';
import {airlineKey} from '../airlines';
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
function shareableFlight(f:Flight):Flight[]{
 if(f.recap_export_fields===null)return [];
 if(f.recap_export_fields)return [{id:f.id,number:f.number,date:f.date,notes:'',...f.recap_export_fields}];
 if(f.tracking?.source==='flightaware'&&f.tracking.snapshot)return [];
 return exportableFlights([f]).map(v=>({...v,notes:''}));
}
export function prepareRecap(flights:Flight[],year:string,airports:Record<string,AirportInfo>,unlocks:readonly RecapUnlock[]|null=null,scope:'private'|'export'='export',now=Date.now()) {
  // The caller supplies only the current user's diary, never friend or leaderboard data.
  // FlightAware live snapshots are also temporary overlays; API responses do not
  // expose their independent fields, so omit these records rather than guess.
  const resolved=scope==='private'?flights.map(f=>({...withLiveSnapshot(f,now),notes:''})):flights.flatMap(shareableFlight);
  const records=resolved.filter(f=>f.date.slice(0,4)===year).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const done=records.filter(f=>f.operational==='landed');
  const known=done.filter(f=>departureTier(f.departure_delay)!=='unknown');
  const routes:Route[]=done.flatMap(f=>{const a=airports[f.origin],b=airports[f.destination];return a&&b&&[a.lat,a.lon,b.lat,b.lon].every(Number.isFinite)?[{flight:f,points:greatCircle(a,b),tier:departureTier(f.departure_delay)}]:[]});
  const worst=known.filter(f=>isDiaryDelayed(f.departure_delay)).sort((a,b)=>(b.departure_delay??0)-(a.departure_delay??0)||a.date.localeCompare(b.date)||a.id.localeCompare(b.id))[0];
  const airlines=new Map<string,number>();
  for(const f of done.filter(f=>isDiaryDelayed(f.departure_delay)&&f.airline)){const key=airlineKey(f.airline,f.date);airlines.set(key,(airlines.get(key)??0)+1)}
  const ranking=[...airlines].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([key,count])=>({name:displayAirlineLabel(key),count}));
  const winner=ranking[0];
  const outcomes={ontime:0,minorDelay:0,delayed:0,cancelled:0,unknown:0};
  for(const f of done){const tier=departureTier(f.departure_delay);if(tier==='minor-delay')outcomes.minorDelay++;else outcomes[tier]++}
  outcomes.cancelled=records.filter(f=>f.operational==='cancelled').length;
  // A missing month is unknown, not a recorded zero.
  const monthly=Array.from({length:12},(_,i)=>{const entries=known.filter(f=>Number(f.date.slice(5,7))===i+1);return {month:i+1,known:entries.length,minutes:entries.length?entries.reduce((sum,f)=>sum+(f.departure_delay??0),0):null}});
  const mappedAirports:Record<string,AirportInfo>=Object.fromEntries([...new Set(routes.flatMap(r=>[r.flight.origin,r.flight.destination]))].map(code=>[code,airports[code]]));
  return {year,scope,insights:recapInsights(done,airports,resolved.filter(f=>f.date.slice(0,4)===String(Number(year)-1))),achievements:annualAchievements(unlocks,year),records,done,known,routes,mappedAirports,worst,airline:winner??null,ranking,outcomes,monthly,stats:stats(records),travel:travelStats(records,airports),flightaware:records.some(f=>f.provenance==='flightaware'||f.tracking?.source==='flightaware'),aerodatabox:records.some(f=>f.provenance==='aerodatabox'||f.tracking?.source==='aerodatabox'),estimated:done.some(f=>f.completion_estimated||f.departure_source==='approximate_historical'||f.retained_departure_is_estimated)};
}
export type RecapData=ReturnType<typeof prepareRecap>;
