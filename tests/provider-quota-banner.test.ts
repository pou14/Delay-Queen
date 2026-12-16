import {describe,it,expect} from 'vitest';
import {bannerWarning,quotaWarning} from '../worker/provider-warning';

describe('Add Flight quota warnings',()=>{
 it.each([
  [0,800,0],
  [.7499,201,0],
  [.75,200,75],
  [.8999,81,75],
  [.9,80,90],
  [.9499,41,90],
  [.95,40,95],
  [.999,1,95],
  [1,0,100],
  [1.1,0,100],
  [.85,0,100],
 ])('ratio %s, remaining %s gives level %s',
  (ratio,remaining,expected)=>{
   expect(bannerWarning(ratio,remaining)).toBe(expected);
  }
 );

 it('hides unverified usage',()=>{
  expect(bannerWarning(null,0)).toBe(0);
  expect(bannerWarning(undefined,0)).toBe(0);
  expect(bannerWarning(NaN,0)).toBe(0);
  expect(bannerWarning(Infinity,0)).toBe(0);
  expect(bannerWarning(-1,0)).toBe(0);
 });

 it('supports estimates without exact remaining counts',()=>{
  expect(bannerWarning(.8,null)).toBe(75);
  expect(bannerWarning(.92,null)).toBe(90);
  expect(bannerWarning(.97,null)).toBe(95);
 });

 it('preserves existing admin warning thresholds',()=>{
  expect(quotaWarning(.75)).toBe(0);
  expect(quotaWarning(.8)).toBe(80);
  expect(quotaWarning(.9)).toBe(90);
 });
});
