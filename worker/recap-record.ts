import {withLiveSnapshot,type Flight,type FlightSnapshot,type RecapExportFields} from '../src/model';
import {effectiveFields,type Overrides} from './field-overrides';
import {flightRecapTiming} from '../src/recap/recapTiming';
import {departureSortTime} from '../src/flight-history-order';
// Never pass temporary live snapshots into the export projection.
export function recapExportFields(base:Record<string,unknown>,overrides:Overrides,source:string|undefined,historical:Record<string,unknown>|null,saved:Record<string,unknown>|null,allowFlightAware:boolean,allowAeroDataBox:boolean,now:number):RecapExportFields|null{
 if(source==='flightaware'&&!allowFlightAware&&!historical)return null;
 const provider=historical?(allowAeroDataBox?'aerodatabox':'manual'):allowFlightAware&&(saved||source==='flightaware')?'flightaware':'manual';
 const approved=historical?(allowAeroDataBox?historical:null):allowFlightAware?saved:null;
 const snapshot=approved?{...approved} as FlightSnapshot:null;
 if(snapshot)for(const field of ['actual_departure','actual_arrival'] as const){if(overrides[field]?.kind==='cleared')snapshot[field]=null}
 const effective=effectiveFields(base,snapshot,overrides);
 const resolved=withLiveSnapshot({...effective,id:String(base.id),number:String(base.number),date:String(base.date),airline:String(effective.airline??''),origin:String(effective.origin??''),destination:String(effective.destination??''),operational:String(effective.operational??'unknown'),departure_delay:typeof effective.departure_delay==='number'?effective.departure_delay:null,arrival_delay:typeof effective.arrival_delay==='number'?effective.arrival_delay:null,notes:'',field_overrides:overrides,provenance:provider,retained_departure_estimate:provider==='flightaware'&&typeof base.retained_departure_estimate==='number'?base.retained_departure_estimate:null,retained_departure_is_estimated:provider==='flightaware'&&base.retained_departure_is_estimated===true,...(snapshot?{tracking:{source:provider,state:'historical',last_checked_at:null,snapshot}}:{})} as Flight,now);
 if(historical&&!allowAeroDataBox&&!['landed','cancelled','diverted'].includes(resolved.operational))return null;
 return {departure_sort_time:departureSortTime(resolved),recap_timing:flightRecapTiming(resolved),airline:resolved.airline,origin:resolved.origin,destination:resolved.destination,operational:resolved.operational,departure_delay:resolved.departure_delay,arrival_delay:resolved.arrival_delay,provenance:provider,completion_estimated:resolved.completion_estimated,departure_source:resolved.departure_source,retained_departure_is_estimated:resolved.retained_departure_is_estimated};
}
