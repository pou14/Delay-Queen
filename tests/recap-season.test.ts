import {describe,expect,it} from 'vitest';
import {isRecapUnlocked,latestAvailableRecapYear,currentReportYear,reportYears} from '../src/recap/recapSeason';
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

it('promotes only the current year during Taiwan December',()=>{
 const records=[{date:'2025-01-01',operational:'landed'},{date:'2026-01-01',operational:'landed'},{date:'2027-01-01',operational:'scheduled'}];
 expect(latestAvailableRecapYear(records,Date.parse('2026-11-30T15:59:59Z'))).toBeNull();
 expect(latestAvailableRecapYear(records,Date.parse('2026-11-30T16:00:00Z'))).toBe('2026');
 expect(latestAvailableRecapYear(records,Date.parse('2026-12-31T16:00:00Z'))).toBeNull();
 expect(latestAvailableRecapYear(records,Date.parse('2027-12-15T00:00:00Z'))).toBeNull();
 expect(isRecapUnlocked('2026',Date.parse('2027-01-15T00:00:00Z'))).toBe(true);
});

it('defaults to the current Taiwan year even with a future booking',()=>{const now=Date.parse('2026-12-30T12:00:00Z');expect(currentReportYear(now)).toBe('2026');expect(reportYears([{date:'2027-01-10'},{date:'2025-05-10'}],now)).toEqual(['2027','2026','2025']);expect(currentReportYear(Date.parse('2026-12-31T16:00:00Z'))).toBe('2027')});
