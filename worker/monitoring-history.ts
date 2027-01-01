const retention=30*86400000;
export async function recordMonitoringEvent(db:D1Database,id:string,now:number,manual:boolean,outcome:string){
 try{
  await db.prepare(`INSERT INTO monitoring_events SELECT ?,flight_id,?,?,?,next_check_at,monitoring_state,failures FROM tracking_jobs WHERE flight_id=?`).bind(crypto.randomUUID(),now,manual?'manual':'automatic',outcome,id).run();
 }catch{console.error('Monitoring history write unavailable.');}
}
export async function pruneMonitoringHistory(db:D1Database,now:number){
 try{await db.prepare('DELETE FROM monitoring_events WHERE attempted_at<?').bind(now-retention).run();}catch{console.error('Monitoring history cleanup unavailable.');}
}
// Keep the existing 100-record limit and individual timeline IDs. The group
// key is an internal diary ID, not the provider's temporary instance identifier.
export async function monitoringFlights(db:D1Database,now=Date.now(),sharing=false){
 const rows=(await db.prepare(`SELECT j.flight_id,j.owner_id,f.number,f.date,j.monitoring_state,j.next_check_at,j.failures,
 CASE WHEN ?=1 AND j.provider='flightaware' AND j.instance_expires_at>? AND j.instance_id<>'' THEN j.instance_id ELSE NULL END AS shared_instance
 FROM tracking_jobs j JOIN flights f ON f.id=j.flight_id
 WHERE f.development_seed IS NULL AND (j.next_check_at IS NOT NULL OR EXISTS (SELECT 1 FROM monitoring_events e WHERE e.flight_id=j.flight_id AND e.attempted_at>=?))
 ORDER BY COALESCE(j.last_attempt_at,0) DESC,j.flight_id LIMIT 100`).bind(sharing?1:0,now,now-retention).all<{flight_id:string;owner_id:string;number:string;date:string;monitoring_state:string;next_check_at:number|null;failures:number;shared_instance:string|null}>()).results;
 const representatives=new Map<string,string>();
 for(const row of rows)if(row.shared_instance){const prior=representatives.get(row.shared_instance);if(!prior||row.flight_id<prior)representatives.set(row.shared_instance,row.flight_id)}
 return rows.map(({shared_instance,...row})=>({...row,group_id:shared_instance?representatives.get(shared_instance)??row.flight_id:row.flight_id}));
}
export async function monitoringTimeline(db:D1Database,id:string,now=Date.now()){
 return (await db.prepare(`SELECT e.id,e.attempted_at,e.mode,e.outcome,e.next_check_at,e.state,e.failures FROM monitoring_events e JOIN flights f ON f.id=e.flight_id WHERE e.flight_id=? AND f.development_seed IS NULL AND e.attempted_at>=? ORDER BY e.attempted_at DESC,e.id DESC LIMIT 100`).bind(id,now-retention).all()).results;
}
