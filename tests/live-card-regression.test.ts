import {describe,it,expect} from 'vitest';
import {withLiveSnapshot,type Flight} from '../src/model';
import {effectiveFields} from '../worker/field-overrides';
const snapshot={airline:'F9',origin:'DFW',destination:'PHX',operational:'scheduled',departure_delay:null,arrival_delay:null,scheduled_departure:'2026-12-24T11:11:00Z',scheduled_arrival:'2026-12-24T13:52:00Z'};
const flight:Flight={id:'test',number:'F93283',date:'2026-12-24',airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null,notes:'',tracking:{source:'flightaware',state:'active',last_checked_at:0,snapshot},field_overrides:{airline:{kind:'legacy',value:''},origin:{kind:'legacy',value:''},destination:{kind:'legacy',value:null},operational:{kind:'legacy',value:'unknown'}}};
describe('confirmed live flight display',()=>{
 it('fills legacy placeholders from a confirmed snapshot on server and client',()=>{
  const expected={airline:'F9',origin:'DFW',destination:'PHX',operational:'scheduled'};
  expect(effectiveFields(flight,snapshot,flight.field_overrides!)).toMatchObject(expected);
  expect(withLiveSnapshot(flight,Date.parse('2026-12-22T12:00:00Z'))).toMatchObject(expected);
 });
 it('preserves deliberate corrections and clears',()=>{
  const overrides={...flight.field_overrides,origin:{kind:'manual' as const,value:'DAL'},destination:{kind:'cleared' as const,value:null}};
  expect(effectiveFields(flight,snapshot,overrides)).toMatchObject({origin:'DAL',destination:''});
  expect(withLiveSnapshot({...flight,field_overrides:overrides},0)).toMatchObject({origin:'DAL',destination:''});
 });
});
