import {auditText} from './ui-text';
import {uiText,displayPhrase} from './ui-text';
import {isPastUnconfirmed} from './localization';
import type {FlightSnapshot} from './model';
import {duration} from './duration';
import {calculateFlightTimes,type DepartureSource} from './smart-flight';
import {departureTier} from './punctuality';

export function validTimezone(zone?:string|null):boolean {
  if (!zone) return false;
  try { new Intl.DateTimeFormat('en-US',{timeZone:zone}).format(); return true; } catch { return false; }
}
export function formatFlightTime(value?:string|null,zone?:string|null):string {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  const local=validTimezone(zone);
  const text=new Intl.DateTimeFormat('zh-TW',{timeZone:local?zone!:'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
  return local?`${text} 當地`:`${text} UTC`;
}
export function operationalStatus(status?:string, actualArrival?:string|null,date?:string):string {
  if(isPastUnconfirmed({operational:status,date}))return '航班狀態待確認';
  switch(status){case 'scheduled':return '待出發';case 'departed':case 'in_flight':return '飛行中';case 'landed':return '已抵達';case 'cancelled':return '已取消';case 'diverted':return '已轉降';default:return '航班狀態待確認'}
}
export function timeDifference(scheduled?:string|null,observed?:string|null):string {
  if(!scheduled||!observed||!Number.isFinite(Date.parse(scheduled))||!Number.isFinite(Date.parse(observed)))return '尚無資料';
  const minutes=Math.round((Date.parse(observed)-Date.parse(scheduled))/60000);
  return minutes<0?`提早 ${duration(-minutes)}`:minutes>0?`延誤 ${duration(minutes)}`:'準時';
}
export function displayTime(value?:string|null,zone?:string|null,local?:string|null):string {
 if(value&&local&&/(?:Z|[+-]\d\d:\d\d)$/i.test(local)&&Number.isFinite(Date.parse(local))&&Math.abs(Date.parse(local)-Date.parse(value))<1000)return `${local.slice(0,16).replace('T',' ')} 當地`;
 return formatFlightTime(value,zone);
}
export function FlightTimes({snapshot,recordedDepartureDelay,recordedArrivalDelay,recordedDepartureSource,departureCleared=false}:{snapshot:FlightSnapshot;recordedDepartureDelay?:number|null;recordedArrivalDelay?:number|null;recordedDepartureSource?:DepartureSource;departureCleared?:boolean}) {
 const s=snapshot,approx=s.time_provenance==='approximate_historical',d=s.departure_movement,a=s.arrival_movement;
 const calculatedRaw=calculateFlightTimes(s,recordedDepartureSource==='estimated'?undefined:recordedDepartureDelay,recordedArrivalDelay);
 const calculated=recordedDepartureSource==='estimated'&&recordedDepartureDelay!=null&&(calculatedRaw.departureShift===null||Math.max(0,Math.round(calculatedRaw.departureShift))!==recordedDepartureDelay)?calculateFlightTimes(s,recordedDepartureDelay,recordedArrivalDelay):calculatedRaw;
 if(departureCleared)calculated.calculatedDeparture=null;
 const rows=[{label:'預定',dep:s.scheduled_departure,arr:s.scheduled_arrival,dl:d?.scheduled_local,al:a?.scheduled_local},{label:approx?'參考實際時間':'預估',dep:s.estimated_departure,arr:s.estimated_arrival,dl:d?.revised_local,al:a?.revised_local},{label:'推算',dep:calculated.calculatedDeparture,arr:calculated.calculatedArrival,dl:null,al:null},{label:'實際',dep:s.actual_departure,arr:s.actual_arrival},{label:'跑道時間',dep:d?.runway_utc,arr:a?.runway_utc,dl:d?.runway_local,al:a?.runway_local}].filter(r=>r.dep||r.arr);
 const summary=(scheduled:string|null|undefined,actual:string|null|undefined,revised:string|null|undefined,known:number|null)=>{const observed=actual||revised,isApprox=!actual&&approx;if(scheduled&&observed){const text=timeDifference(scheduled,observed);return {text:isApprox?text.replace('提早 ','提早約 ').replace('延誤 ','延誤約 ').replace('準時','約準時'):actual?text:`預估${text}`,tone:text.startsWith('提早')?'early':text.startsWith('延誤')?'delayed':'ontime'}}if(known!==null&&!approx)return {text:known?`延誤 ${duration(known)}`:'準時',tone:known?'delayed':'ontime'};return {text:'尚無資料',tone:'unknown'}};
 const dep=calculated.calculatedDeparture?{text:`推算${timeDifference(s.scheduled_departure,calculated.calculatedDeparture)}`,tone:departureTier(calculated.departureShift)}:summary(s.scheduled_departure,s.actual_departure,s.estimated_departure,s.departure_delay),arr=calculated.calculatedArrival?{text:`推算${timeDifference(s.scheduled_arrival,calculated.calculatedArrival)}`,tone:'unknown'}:summary(s.scheduled_arrival,s.actual_arrival,s.estimated_arrival,s.arrival_delay);
 const departureColor=departureTier(departureCleared?null:recordedDepartureDelay??calculated.departureShift);
 const providerDelay=(scheduled?:string|null,actual?:string|null,reported?:number|null)=>{if(reported!=null)return reported;if(!scheduled||!actual)return null;const a=Date.parse(actual),b=Date.parse(scheduled);return Number.isFinite(a)&&Number.isFinite(b)?Math.max(0,Math.round((a-b)/60000)):null};const sourceDep=providerDelay(s.scheduled_departure,s.actual_departure,s.departure_delay),sourceArr=providerDelay(s.scheduled_arrival,s.actual_arrival,s.arrival_delay);
 return <div className="flight-times">{((recordedDepartureDelay!=null&&sourceDep!=null&&recordedDepartureDelay!==sourceDep)||(recordedArrivalDelay!=null&&sourceArr!=null&&recordedArrivalDelay!==sourceArr))&&<p>{auditText("航班紀錄的延誤分鐘數與資料來源不同；下方時間為資料來源的資訊，不能用來確認紀錄的延誤。","Recorded delay minutes differ from the provider data. The times below are provider information and cannot confirm the recorded delay.")}</p>}<p className="flight-times-caption">{uiText("各時間標示當地或 UTC")}</p><table><thead><tr><th>{uiText("航班時間")}</th><th>{uiText("出發")}</th><th>{uiText("抵達")}</th></tr></thead><tbody>{rows.map(r=><tr key={r.label}><th scope="row" title={r.label==='跑道時間'?'實際或預估起飛及降落時間':undefined}>{uiText(r.label)}</th><td>{displayPhrase(displayTime(r.dep,s.origin_timezone,r.dl))}</td><td>{displayPhrase(displayTime(r.arr,s.destination_timezone,r.al))}</td></tr>)}</tbody></table>{approx&&<p>{uiText("歷史航班時間可能包含估算值。")}</p>}{(calculated.calculatedDeparture||calculated.calculatedArrival)&&<p>{auditText("推算時間依已知出發或抵達時間及預定飛行時間計算，非實際登機門時間；飛行途中可能追回或增加延誤。","Calculated times use known departure or arrival times and scheduled duration, not actual gate times. Delays may increase or decrease in flight.")}</p>}<div className="delay-summary"><div className={`delay-summary-${departureColor==='unknown'?dep.tone:departureColor}`}><span>{uiText("出發")}</span><strong>{displayPhrase(dep.text)}</strong></div><div className={`delay-summary-${arr.tone}`}><span>{uiText("抵達")}</span><strong>{displayPhrase(arr.text)}</strong></div></div></div>;
}
