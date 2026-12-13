import {describe,it,expect} from 'vitest';
import {quotaWarning} from '../worker/provider-warning';
describe('quota warning threshold',()=>{
 it('warns at 80% and prominently at 90% of the most restrictive budget',()=>{
  expect(quotaWarning(Math.max(.79,.2))).toBe(0);
  expect(quotaWarning(Math.max(.8,.1))).toBe(80);
  expect(quotaWarning(Math.max(.1,.9))).toBe(90);
  expect(quotaWarning(1)).toBe(90);
 });
});
