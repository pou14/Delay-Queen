import {describe,it,expect} from 'vitest';
import {searchProvider} from '../src/provider-routing';
describe('search provider routing',()=>{
 const now=Date.parse('2026-12-16T12:00:00Z');
 it.each([['2026-12-08','flightaware'],['2026-12-07','aerodatabox'],['2025-12-16','aerodatabox'],['2025-12-15','flightaware'],['2026-12-17','flightaware']])('routes %s to %s',(date,provider)=>expect(searchProvider(date,now)).toBe(provider));
});
