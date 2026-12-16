const retention=30*86400000;
export async function recordMonitoringEvent(db:D1Database,id:string,now:number,manual:boolean,outcome:string){
 try{
  await db.prepare(`INSERT INTO monitoring_events SELECT ?,flight_id,?,?,?,next_check_at,monitoring_state,failures FROM tracking_jobs WHERE flight_id=?`).bind(crypto.randomUUID(),now,manual?'manual':'automatic',outcome,id).run();
 }catch{console.error('Monitoring history write unavailable.');}
}
export async function pruneMonitoringHistory(db:D1Database,now:number){
 try{await db.prepare('DELETE FROM monitoring_events WHERE attempted_at<?').bind(now-retention).run();}catch{console.error('Monitoring history cleanup unavailable.');}
}
export async function monitoringFlights(db:D1Database,now=Date.now()){
 return (await db.prepare(`SELECT j.flight_id,f.number,f.date,j.monitoring_state,j.next_check_at,j.failures FROM tracking_jobs j JOIN flights f ON f.id=j.flight_id WHERE f.development_seed IS NULL AND (j.next_check_at IS NOT NULL OR EXISTS (SELECT 1 FROM monitoring_events e WHERE e.flight_id=j.flight_id AND e.attempted_at>=?)) ORDER BY COALESCE(j.last_attempt_at,0) DESC,j.flight_id LIMIT 100`).bind(now-retention).all()).results;
}
export async function monitoringTimeline(db:D1Database,id:string,now=Date.now()){
 return (await db.prepare(`SELECT e.id,e.attempted_at,e.mode,e.outcome,e.next_check_at,e.state,e.failures FROM monitoring_events e JOIN flights f ON f.id=e.flight_id WHERE e.flight_id=? AND f.development_seed IS NULL AND e.attempted_at>=? ORDER BY e.attempted_at DESC,e.id DESC LIMIT 100`).bind(id,now-retention).all()).results;
}
