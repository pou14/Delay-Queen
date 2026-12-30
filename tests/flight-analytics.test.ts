import {describe,expect,it} from 'vitest';
import {approvedAnalyticsFlights,buildAnalytics,monthTotals,rankFlights,privateAnalytics,reusableExportAnalytics} from '../src/flightAnalytics';
import {prepareRecap} from '../src/recap/recapData';
import {annualReport} from '../src/Wrapped';
import {calculateMonthlyAchievements} from '../src/achievement-monthly';
import type {Flight,AirportInfo} from '../src/model';
const airports:Record<string,AirportInfo>={TPE:{city:'Taipei',country:'Taiwan',lat:25,lon:121},SFO:{city:'San Francisco',country:'US',lat:37,lon:-122}};
const row=(id:string,delay:number|null,extra:Partial<Flight>={}):Flight=>({id,number:'DQ1',date:'2026-05-01',origin:'TPE',destination:'SFO',airline:'AA',operational:'landed',departure_delay:delay,arrival_delay:0,notes:'private',...extra});
describe('single analytics definitions',()=>{
 it('shares the same all-time, annual, monthly and airline metrics across views',()=>{
  const flights=[row('a',15),row('b',30),row('c',0),row('d',null),row('e',99,{operational:'cancelled'}),row('f',100,{date:'2027-01-01',operational:'scheduled'}),row('g',60,{date:'2025-01-01'})];
  const snapshot=buildAnalytics(flights,airports,'private'),year=snapshot.years['2026'];
  expect(year.stats).toMatchObject({done:4,delayed:2,total:45,rate:67});
  expect(year.months).toEqual([{month:'2026-05',completed:4,known:3,delayed:2,minutes:45}]);
  expect(year.airlines[0]).toMatchObject({completed:4,known:3,delayed:2,minutes:45});
  expect(year.visits.map(x=>x.count)).toEqual([4,4]);
  expect(annualReport(flights,'2026',year).stats).toEqual(year.stats);
  expect(prepareRecap(flights,'2026',airports,null,'private',Date.now(),snapshot,flights).stats).toEqual(year.stats);
  expect(calculateMonthlyAchievements(flights,new Date('2026-06-01T00:00:00Z')).months.find(m=>m.month==='2026-05')).toMatchObject({completed:3,delayed:2,onTime:1});
  expect(snapshot.all.stats.total).toBe(105);
 });
 it('never treats unknown delays as zero or persists private provider values in the export projection',()=>{
  const f=row('restricted',99,{recap_export_fields:null});
  const approved=row('approved',999,{recap_export_fields:{airline:'AA',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:20,arrival_delay:0,provenance:'flightaware'}});
  expect(approvedAnalyticsFlights([f,approved])).toEqual([{id:'approved',number:'DQ1',date:'2026-05-01',notes:'',...approved.recap_export_fields}]);
  expect(rankFlights([row('x',NaN),row('y',0)],f=>f.airline)[0]).toMatchObject({known:1,minutes:0,completed:2});
  expect(monthTotals([row('x',null)])[0]).toMatchObject({known:0,completed:1,minutes:0});
 });
});

it('reuses the saved result across private and export views only when their inputs match',()=>{
 const flights=[row('a',20)],approved=flights.map(f=>({...f,notes:''})),saved=buildAnalytics(approved,airports,'export');
 expect(privateAnalytics(flights,approved,airports,saved).all).toBe(saved.all);
 expect(privateAnalytics([{...flights[0],departure_delay:50}],approved,airports,saved).all.stats.total).toBe(50);
 const changed={...airports,TPE:{...airports.TPE,lat:26}};
 expect(reusableExportAnalytics(saved,approved,changed)).toBeNull();
 expect(privateAnalytics(flights,approved,changed,saved).all.travel.distanceKm).not.toBe(saved.all.travel.distanceKm);
});
