import {ANALYTICS_VERSION,approvedAnalyticsFlights,buildAnalytics,validAnalytics,type AnalyticsSnapshot} from '../src/flightAnalytics';
import type {Flight,AirportInfo} from '../src/model';

// Owner-specific, bounded, replaceable cache. Only explicit server-approved
// projections are accepted. Neither private/live snapshots nor notes are stored.
export async function savedAnalytics(db:D1Database,owner:string,flights:Flight[],airports:Record<string,AirportInfo>,persist=true):Promise<AnalyticsSnapshot>{
 const approved=approvedAnalyticsFlights(flights.filter(f=>f.recap_export_fields!==undefined));
 const calculate=()=>buildAnalytics(approved,airports,'export');
 if(!persist||flights.some(f=>!!f.development_seed))return calculate();
 const codes=[...new Set(approved.flatMap(f=>[f.origin,f.destination]))].sort();
 const input=JSON.stringify([ANALYTICS_VERSION,[...approved].sort((a,b)=>a.id.localeCompare(b.id)),codes.map(code=>[code,airports[code]??null])]);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
 const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 try{
  const row=await db.prepare('SELECT payload FROM flight_analytics_cache WHERE owner_id=? AND input_hash=?').bind(owner,hash).first<{payload:string}>();
  if(row){try{const value=JSON.parse(row.payload) as AnalyticsSnapshot;if(validAnalytics(value,'export'))return value}catch{}}
 }catch{return calculate()} // Older schema or unavailable cache must not break the diary.
 const result=calculate();
 try{await db.prepare('INSERT INTO flight_analytics_cache (owner_id,input_hash,payload,calculated_at) VALUES (?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET input_hash=excluded.input_hash,payload=excluded.payload,calculated_at=excluded.calculated_at WHERE flight_analytics_cache.input_hash<>excluded.input_hash OR flight_analytics_cache.payload<>excluded.payload').bind(owner,hash,JSON.stringify(result),Date.now()).run()}catch{}
 return result;
}
