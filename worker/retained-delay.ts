import {diaryDeparture,type TimingInput} from '../src/smart-flight';
export async function estimateTableExists(db:D1Database){
 return !!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='flightaware_departure_estimates'").first();
}
// Only callers with explicit shared/history approval may retain this scalar.
export function retainEstimate(db:D1Database,id:string,snapshot:TimingInput,guard:string,bindings:unknown[]){
 const estimate=diaryDeparture(snapshot.departure_delay,snapshot);
 if(estimate.minutes===null)return [] as D1PreparedStatement[];
 return [db.prepare(`INSERT INTO flightaware_departure_estimates (flight_id,minutes,estimated) SELECT ?,?,? WHERE EXISTS (${guard}) ON CONFLICT(flight_id) DO UPDATE SET minutes=excluded.minutes,estimated=excluded.estimated WHERE flightaware_departure_estimates.estimated=1 OR excluded.estimated=0`).bind(id,estimate.minutes,estimate.source==='estimated'?1:0,...bindings)];
}
