import type {Flight} from './model';
export type HistorySort='newest'|'oldest'|'delay';

// Require an explicit offset so browser timezone cannot change flight order.
function timestamp(value:unknown):number|null{
 if(typeof value!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value))return null;
 const ms=Date.parse(value);return Number.isFinite(ms)?ms:null;
}

// Prefer recorded actual departure, then the provider's estimated or scheduled
// departure. Cancelled flights use their scheduled time rather than a stale ETA.
export function departureSortTime(f:Flight):number|null{
 const snapshot=f.tracking?.snapshot,override=f.field_overrides?.actual_departure;
 if(f.operational==='cancelled')return timestamp(snapshot?.scheduled_departure)??(!snapshot&&typeof f.departure_sort_time==='number'&&Number.isFinite(f.departure_sort_time)?f.departure_sort_time:null);
 const actual=override?.kind==='cleared'||f.clear_actual_departure?null:
  timestamp(override?.value)??timestamp(f.manual_actual_departure)??timestamp(snapshot?.actual_departure);
 return actual??timestamp(snapshot?.estimated_departure)??timestamp(snapshot?.scheduled_departure)??(!snapshot&&typeof f.departure_sort_time==='number'&&Number.isFinite(f.departure_sort_time)?f.departure_sort_time:null);
}

// Preserve the diary's local departure-date grouping. Within a date compare
// absolute departure instants (including timezone offsets); missing times
// follow known times in either direction, and equal times keep input order.
export function compareFlightHistory(a:Flight,b:Flight,sort:HistorySort='newest'):number{
 if(sort==='delay'){
  const delay=(b.departure_delay??-1)-(a.departure_delay??-1);
  if(delay)return delay;
 }
 const direction=sort==='oldest'?1:-1;
 const date=a.date.localeCompare(b.date)*direction;
 if(date)return date;
 const x=departureSortTime(a),y=departureSortTime(b);
 if(x===null)return y===null?0:1;
 if(y===null)return -1;
 return (x-y)*direction;
}
