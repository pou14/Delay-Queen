/// <reference types="@cloudflare/workers-types" />
// Used inside the provider reservation INSERT so both limits are atomic across providers.
export const manualRateGuard = `
 AND (?=0 OR (
  (SELECT COUNT(*) FROM api_reservations WHERE owner_id=? AND request_kind IN ('search','refresh') AND attempted_at>? AND attempted_at<=?) + (SELECT COUNT(*) FROM aerodatabox_reservations WHERE owner_id=? AND attempted_at>? AND attempted_at<=?) < 3
  AND (SELECT COUNT(*) FROM api_reservations WHERE owner_id=? AND request_kind IN ('search','refresh') AND attempted_at>? AND attempted_at<=?) + (SELECT COUNT(*) FROM aerodatabox_reservations WHERE owner_id=? AND attempted_at>? AND attempted_at<=?) < 10
 ))`;
export function manualRateBindings(user:string,now:number,enabled:boolean){return [enabled?1:0,user,now-60000,now,user,now-60000,now,user,now-600000,now,user,now-600000,now] as const}
export class ManualRateLimitError extends Error { constructor(public retryAfter:number){super('不要催啦，催了也不會比較快飛！航班查詢太頻繁，請稍後再試；您也可以手動輸入。')} }
export async function manualRetryAfter(db:D1Database,user:string,now:number){
 const rows=await db.prepare("SELECT attempted_at FROM api_reservations WHERE owner_id=? AND request_kind IN ('search','refresh') AND attempted_at>? AND attempted_at<=? UNION ALL SELECT attempted_at FROM aerodatabox_reservations WHERE owner_id=? AND attempted_at>? AND attempted_at<=? ORDER BY attempted_at").bind(user,now-600000,now,user,now-600000,now).all<{attempted_at:number}>();
 const times=rows.results.map(row=>row.attempted_at),minute=times.filter(t=>t>now-60000),waits:number[]=[];
 if(minute.length>=3)waits.push(minute[minute.length-3]+60000-now);
 if(times.length>=10)waits.push(times[times.length-10]+600000-now);
 return waits.length?Math.max(1,Math.ceil(Math.max(...waits)/1000)):0;
}
