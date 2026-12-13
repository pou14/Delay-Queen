import type {FlightSnapshot} from './model';

export function validTimezone(zone?:string|null):boolean {
  if (!zone) return false;
  try { new Intl.DateTimeFormat('en-US',{timeZone:zone}).format(); return true; } catch { return false; }
}
export function formatFlightTime(value?:string|null,zone?:string|null):string {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  const local=validTimezone(zone);
  const text=new Intl.DateTimeFormat('zh-TW',{timeZone:local?zone!:'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
  return local?text:`${text} UTC`;
}
export function operationalStatus(status?:string, actualArrival?:string|null):string {
  switch(status){case 'scheduled':return '待出發';case 'departed':case 'in_flight':return '飛行中';case 'landed':return actualArrival?'已抵達':'已降落';case 'cancelled':return '已取消';case 'diverted':return '已轉降';default:return '航班狀態待確認'}
}
export function timeDifference(scheduled?:string|null,observed?:string|null):string {
  if(!scheduled||!observed||!Number.isFinite(Date.parse(scheduled))||!Number.isFinite(Date.parse(observed)))return '尚無資料';
  const minutes=Math.round((Date.parse(observed)-Date.parse(scheduled))/60000);
  return minutes<0?`提早 ${-minutes} 分鐘`:minutes>0?`延誤 ${minutes} 分鐘`:'準時';
}
function confirmedDelay(scheduled:string|null|undefined,actual:string|null|undefined,minutes:number|null):string {
  if (scheduled && actual) return timeDifference(scheduled,actual);
  return minutes === null || minutes === undefined ? '尚無資料' : minutes ? `延誤 ${minutes} 分鐘` : '準時';
}
export function FlightTimes({snapshot}:{snapshot:FlightSnapshot}) {
 const s=snapshot,local=validTimezone(s.origin_timezone)&&validTimezone(s.destination_timezone);
 const rows=[['預定',s.scheduled_departure,s.scheduled_arrival],['預估',s.estimated_departure,s.estimated_arrival],['實際',s.actual_departure,s.actual_arrival]];
 return <div className="flight-times"><p className="flight-times-caption">{local?'皆為當地機場時間':'未提供可靠時區的時間以 UTC 標示'}</p><table><thead><tr><th>航班時間</th><th>出發</th><th>抵達</th></tr></thead><tbody>{rows.map(([label,departure,arrival])=><tr key={label}><th scope="row">{label}</th><td>{formatFlightTime(departure,s.origin_timezone)}</td><td>{formatFlightTime(arrival,s.destination_timezone)}</td></tr>)}</tbody></table><div className="flight-delay-details"><p>預估：出發 {timeDifference(s.scheduled_departure,s.estimated_departure)} · 抵達 {timeDifference(s.scheduled_arrival,s.estimated_arrival)}</p><p>確認：出發 {confirmedDelay(s.scheduled_departure,s.actual_departure,s.departure_delay)} · 抵達 {confirmedDelay(s.scheduled_arrival,s.actual_arrival,s.arrival_delay)}</p></div></div>;
}
