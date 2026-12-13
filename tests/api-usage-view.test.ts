import {describe,it,expect} from 'vitest';
import {providerPresentation,aggregateMembers} from '../src/ApiUsage';
describe('administrator usage presentation',()=>{
 const base={configured:true,enabled:true,killed:false,authorized:true,remaining:50,ratio:.2};
 it('uses the backend effective ratio for normal, 80%, 90% and exhaustion',()=>{
  expect(providerPresentation(base)).toMatchObject({usable:true,tone:'normal',percent:20});
  expect(providerPresentation({...base,ratio:.8}).tone).toBe('warning');
  expect(providerPresentation({...base,ratio:.9}).tone).toBe('high');
  expect(providerPresentation({...base,remaining:0,ratio:.99}).tone).toBe('exhausted');
 });
 it('does not present an unverified, disabled, killed or unauthorized allowance as usable',()=>{
  for(const patch of [{configured:false},{enabled:false},{killed:true},{authorized:false}])expect(providerPresentation({...base,...patch})).toMatchObject({usable:false,tone:'neutral'});
  expect(providerPresentation({...base,configured:false,remaining:0,ratio:null})).toMatchObject({exhausted:false,percent:null});
 });
});

it('keeps manual, automatic and unclassified historical reservations distinct per owner',()=>{
 const rows=aggregateMembers([{owner_id:'a',label:'A',requests:3,manual_requests:1,automatic_requests:1}],[{owner_id:'a',label:'A',requests:2,units:4},{owner_id:'b',label:'B',requests:1,units:2}]);
 expect(rows.get('a')).toEqual({name:'A',manual:1,automatic:1,other:1,historical:2,units:4});
 expect(rows.get('b')).toEqual({name:'B',manual:0,automatic:0,other:0,historical:1,units:2});
});
