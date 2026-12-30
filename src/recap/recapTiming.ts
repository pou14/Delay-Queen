import type {Flight,RecapTiming} from '../model';
// Gate-to-gate travel time, not airborne time. Never mix actual and scheduled endpoints.
const stamp=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
function duration(a:unknown,b:unknown){const start=stamp(a),end=stamp(b);if(start===null||end===null)return null;const minutes=Math.round((end-start)/60000);return minutes>0&&minutes<=48*60?minutes:null}
export function flightRecapTiming(f:Flight):RecapTiming{
 if(f.recap_timing)return f.recap_timing;
 const s=f.tracking?.snapshot,o=f.field_overrides;
 const actual=(key:'actual_departure'|'actual_arrival')=>{
  if(o?.[key]?.kind==='cleared'||(key==='actual_departure'?f.clear_actual_departure:f.clear_actual_arrival))return null;
  const override=o?.[key];
  if(override?.kind==='manual')return override.value;
  return (key==='actual_departure'?f.manual_actual_departure:f.manual_actual_arrival)??s?.[key];
 };
 const actualMinutes=s?.time_provenance==='approximate_historical'||s?.time_provenance==='estimated'?null:duration(actual('actual_departure'),actual('actual_arrival'));
 const scheduled=duration(s?.scheduled_departure,s?.scheduled_arrival);
 let departureHour:number|null=null;
 const departure=stamp(s?.scheduled_departure);
 if(departure!==null&&s?.origin_timezone){try{const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:s.origin_timezone,hour:'2-digit',hourCycle:'h23'}).format(new Date(departure)));if(Number.isInteger(hour)&&hour>=0&&hour<24)departureHour=hour}catch{}}
 if(departureHour===null){const local=s?.departure_movement?.scheduled_local;const match=typeof local==='string'?local.match(/T(\d{2}):\d{2}/):null;if(match&&Number(match[1])<24)departureHour=Number(match[1])}
 return {minutes:actualMinutes??scheduled,estimated:actualMinutes===null&&scheduled!==null,departureHour};
}
