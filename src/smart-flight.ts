// Calculated times are display-only. Departure estimates may count in diary statistics,
// but never become actual timestamps or manual corrections.
export type TimingInput = {
 scheduled_departure?: string|null;
 scheduled_arrival?: string|null;
 estimated_departure?: string|null;
 estimated_arrival?: string|null;
 actual_departure?: string|null;
 actual_arrival?: string|null;
 departure_delay?: number|null;
 arrival_delay?: number|null;
 estimated_departure_delay?: number|null;
 estimated_arrival_delay?: number|null;
 time_provenance?: string;
 departure_movement?: {runway_utc?: string|null; quality?: string[]}|null;
 arrival_movement?: {runway_utc?: string|null; quality?: string[]}|null;
};
const minute=60_000;
export const arrivalGrace=120*minute;
const stamp=(s?:string|null):number|null=>{
 if(!s||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(s))return null;
 const t=Date.parse(s);return Number.isFinite(t)?t:null;
};
const numeric=(n?:number|null):number|null=>typeof n==='number'&&Number.isFinite(n)?n:null;
const valid=(s?:string|null)=>stamp(s)!==null?s!:null;
const difference=(a?:string|null,b?:string|null)=>{
 const x=stamp(a),y=stamp(b);return x===null||y===null?null:Math.round((x-y)/minute);
};
const shift=(s:string|null|undefined,n:number|null):string|null=>{
 const t=stamp(s);if(t===null||n===null)return null;
 const d=new Date(t+n*minute);return Number.isFinite(d.getTime())?d.toISOString():null;
};
export function calculateFlightTimes(s:TimingInput, recordedDepartureDelay?:number|null, recordedArrivalDelay?:number|null){
 // A known diary delay takes priority over provider estimates. Actual gate time
 // is otherwise preferred; runway time is only a rough reference, never gate time.
 const departureShift=numeric(recordedDepartureDelay)??difference(s.actual_departure,s.scheduled_departure)??numeric(s.departure_delay)??difference(s.estimated_departure,s.scheduled_departure)??numeric(s.estimated_departure_delay)??difference(s.departure_movement?.runway_utc,s.scheduled_departure);
 const arrivalShift=numeric(recordedArrivalDelay)??numeric(s.arrival_delay)??numeric(s.estimated_arrival_delay)??departureShift;
 const calculatedDeparture=!valid(s.actual_departure)&&!valid(s.estimated_departure)?shift(s.scheduled_departure,departureShift):null;
 const calculatedArrival=!valid(s.actual_arrival)&&!valid(s.estimated_arrival)?shift(s.scheduled_arrival,arrivalShift):null;
 return {departureShift,calculatedDeparture,calculatedArrival,expectedArrival:valid(s.actual_arrival)??valid(s.estimated_arrival)??calculatedArrival??valid(s.scheduled_arrival)};
}
export function monitoringArrival(s:TimingInput):string|null{return calculateFlightTimes(s).expectedArrival;}
// A date or ETA alone does not establish completion. These hints are not statuses
// persisted in the database and never qualify a flight for completed statistics.
export function completionHint(s:TimingInput,status?:string,now=Date.now()):string|null{
 if(['landed','cancelled','diverted'].includes(status??''))return null;
 const departure=stamp(s.actual_departure)??stamp(s.departure_movement?.runway_utc);
 if(departure===null||departure>now)return null;
 const landing=stamp(s.arrival_movement?.runway_utc),quality=s.arrival_movement?.quality??[];
 if(landing!==null&&landing>departure&&landing<=now&&quality.includes('Live')&&!quality.includes('Approximate'))return '有降落紀錄 · 待確認';
 const expected=stamp(calculateFlightTimes(s).expectedArrival);
 return expected!==null&&expected>departure&&now>=expected+arrivalGrace?'推定已完成 · 待確認':null;
}

export type DepartureSource = 'manual' | 'approximate_historical' | 'estimated';
export function diaryDeparture(
  recorded: number|null|undefined,
  snapshot?: TimingInput|null,
  overridePresent = false,
  recordedSource?: DepartureSource,
  retainedEstimate?: number|null,
  actualCleared = false,
  retainedIsEstimated = true
): {minutes:number|null; source?:DepartureSource} {
  const bounded = (n: number|null|undefined) => typeof n==='number' && Number.isFinite(n) && Math.abs(n)<=100000 ? Math.max(0,Math.round(n)) : null;
  if(overridePresent) return {minutes:bounded(recorded),source:recorded==null?undefined:'manual'};
  if(bounded(recorded)!==null) return {minutes:bounded(recorded),source:recordedSource ?? (snapshot?.time_provenance==='approximate_historical'?'approximate_historical':undefined)};
  const retained=bounded(retainedEstimate);
  if(snapshot){
    const actual=actualCleared?null:bounded(difference(snapshot.actual_departure,snapshot.scheduled_departure));
    if(actual!==null) return {minutes:actual};
    if(retained!==null&&!retainedIsEstimated)return {minutes:retained};
    const estimate=bounded(difference(snapshot.estimated_departure,snapshot.scheduled_departure)??numeric(snapshot.estimated_departure_delay)??difference(snapshot.departure_movement?.runway_utc,snapshot.scheduled_departure));
    if(estimate!==null) return {minutes:estimate,source:'estimated'};
  }
  return retained===null?{minutes:null}:{minutes:retained,source:retainedIsEstimated?'estimated':undefined};
}
