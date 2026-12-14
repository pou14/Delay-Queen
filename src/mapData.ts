import {isPastUnconfirmed} from './localization';
import {punctuality,type Flight} from './model';
import {departureTier} from './punctuality';

export type MapStatus='All'|'Completed'|'Delayed'|'On time'|'Upcoming'|'Cancelled';
export type MapRoute={id:string;origin:string;destination:string;status:string;flights:Flight[];offset:number};
export function mapFlightStatus(f:Flight){return f.operational==='cancelled'?'Cancelled':f.operational==='scheduled'&&!isPastUnconfirmed(f)?'Upcoming':f.operational==='landed'&&departureTier(f.departure_delay)==='minor-delay'?'Minor delay':punctuality(f)}
export function selectMapFlights(flights:Flight[],hasRoute:(flight:Flight)=>boolean,status:MapStatus,year:string,limit:number|null){
 const matching=flights.filter(f=>hasRoute(f)&&(year==='all'||f.date.slice(0,4)===year)&&(status==='All'||(status==='Completed'?f.operational==='landed':status==='Upcoming'?f.operational==='scheduled'&&!isPastUnconfirmed(f):status==='Cancelled'?f.operational==='cancelled':f.operational==='landed'&&punctuality(f)===status))).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 return {matching:matching.length,displayed:limit===null?matching:matching.slice(0,limit)};
}
export function groupMapRoutes(flights:Flight[]):MapRoute[]{const groups=new Map<string,MapRoute>();for(const f of flights){const status=mapFlightStatus(f),id=JSON.stringify([f.origin,f.destination,status]);let group=groups.get(id);if(!group){group={id,origin:f.origin,destination:f.destination,status,flights:[],offset:0};groups.set(id,group)}group.flights.push(f)}const routes=[...groups.values()],pairs=new Map<string,MapRoute[]>();for(const route of routes){const key=JSON.stringify([route.origin,route.destination]),items=pairs.get(key)??[];items.push(route);pairs.set(key,items)}for(const items of pairs.values()){items.sort((a,b)=>a.status.localeCompare(b.status));items.forEach((route,i)=>{route.offset=(i-(items.length-1)/2)*4})}return routes}
export function mapYears(flights:Flight[]){return [...new Set(flights.map(f=>f.date.slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort((a,b)=>b.localeCompare(a))}
