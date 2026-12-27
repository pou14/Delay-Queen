import type {FlightMatch} from './provider';
export async function historyTableExists(db:D1Database){return !!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='flightaware_history'").first()}
export const terminalHistory=(m:FlightMatch)=>['landed','cancelled','diverted'].includes(m.operational);
const fields=['number','date','airline','origin','destination','operational','departure_delay','arrival_delay','scheduled_departure','scheduled_arrival','estimated_departure','estimated_arrival','actual_departure','actual_arrival','origin_timezone','destination_timezone','departure_gate','departure_terminal','estimated_departure_delay','estimated_arrival_delay'] as const;
export function historyPayload(m:FlightMatch){return Object.fromEntries(fields.filter(k=>m[k]!==null&&m[k]!==undefined&&m[k]!=='').map(k=>[k,m[k]]))}
export function historyWrite(db:D1Database,id:string,m:FlightMatch,now:number,guard:string,args:unknown[]){
 return db.prepare(`INSERT INTO flightaware_history(flight_id,payload,received_at) SELECT ?,?,? WHERE EXISTS (${guard}) ON CONFLICT(flight_id) DO UPDATE SET payload=json_patch(flightaware_history.payload,excluded.payload),received_at=excluded.received_at WHERE excluded.received_at>=flightaware_history.received_at`).bind(id,JSON.stringify(historyPayload(m)),now,...args)
}
export async function readHistory(db:D1Database,id:string,owner:string){if(!await historyTableExists(db))return null;return db.prepare('SELECT h.payload AS snapshot FROM flightaware_history h JOIN flights f ON f.id=h.flight_id WHERE h.flight_id=? AND f.owner_id=?').bind(id,owner).first<{snapshot:string}>()}
