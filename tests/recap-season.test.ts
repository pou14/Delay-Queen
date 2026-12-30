import {describe,expect,it} from 'vitest';
import {isRecapSeason} from '../src/recap/recapSeason';
describe('December recap availability in Taiwan time',()=>{
 it('opens exactly at December 1 and closes exactly at January 1',()=>{
  expect(isRecapSeason(Date.parse('2026-11-30T15:59:59.999Z'))).toBe(false);
  expect(isRecapSeason(Date.parse('2026-11-30T16:00:00.000Z'))).toBe(true);
  expect(isRecapSeason(Date.parse('2026-12-31T15:59:59.999Z'))).toBe(true);
  expect(isRecapSeason(Date.parse('2026-12-31T16:00:00.000Z'))).toBe(false);
 });
 it('applies every year and is unavailable in all other months',()=>{
  for(const year of [2025,2026,2027,2030]){
   for(let month=0;month<12;month++)expect(isRecapSeason(Date.UTC(year,month,15))).toBe(month===11);
  }
 });
});
