import {describe,expect,it} from 'vitest';
import {isRecapUnlocked} from '../src/recap/recapSeason';
describe('annual recap permanent unlock in Taiwan time',()=>{
 it('unlocks at December 1 and stays unlocked at January 1',()=>{
  expect(isRecapUnlocked('2026',Date.parse('2026-11-30T15:59:59.999Z'))).toBe(false);
  expect(isRecapUnlocked('2026',Date.parse('2026-11-30T16:00:00.000Z'))).toBe(true);
  expect(isRecapUnlocked('2026',Date.parse('2026-12-31T15:59:59.999Z'))).toBe(true);
  expect(isRecapUnlocked('2026',Date.parse('2026-12-31T16:00:00.000Z'))).toBe(true);
  expect(isRecapUnlocked('2027',Date.parse('2026-12-31T16:00:00.000Z'))).toBe(false);
 });
 it('allows historical years, gates the current year, and never unlocks future years',()=>{
  for(const year of [2025,2026,2027,2030]){
   for(let month=0;month<12;month++){
    const now=Date.UTC(year,month,15);
    expect(isRecapUnlocked(String(year-1),now)).toBe(true);
    expect(isRecapUnlocked(String(year),now)).toBe(month===11);
    expect(isRecapUnlocked(String(year+1),now)).toBe(false);
   }
  }
 });
 it('rejects invalid years',()=>{
  expect(isRecapUnlocked('invalid')).toBe(false);
  expect(isRecapUnlocked('')).toBe(false);
 });
});
