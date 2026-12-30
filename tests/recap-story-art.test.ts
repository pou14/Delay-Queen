import {describe,expect,it,vi} from 'vitest';
import {prepareRecap} from '../src/recap/recapData';
import {journeyArt,favoritesArt,recoveryArt,delayArt,luckArt} from '../src/recap/recapStoryArt';
import type {Flight,AirportInfo} from '../src/model';
const airports:Record<string,AirportInfo>={TPE:{city:'Taipei',country:'Taiwan',lat:25.08,lon:121.23},SFO:{city:'San Francisco',country:'USA',lat:37.62,lon:-122.38}};
const f=(id:string,departure:number,arrival:number):Flight=>({id,number:'DQ1',date:'2026-03-02',airline:'Example',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:departure,arrival_delay:arrival,notes:''});
const data=prepareRecap([f('1',120,0),f('2',30,10),f('3',0,60)],'2026',airports);
describe('visual recap stories',()=>{
 it('renders finite geometry in both languages and at settled/early animation frames',()=>{
  for(const art of [journeyArt,favoritesArt,recoveryArt,delayArt,luckArt])for(const en of [true,false])for(const time of [0,.5,7]){
   const calls:unknown[][]=[],c=new Proxy({globalAlpha:1},{get(target,key){return Reflect.has(target,key)?Reflect.get(target,key):(...args:unknown[])=>calls.push(args)}}) as unknown as CanvasRenderingContext2D;
   art(c,data,time,en);
   for(const args of calls)for(const arg of args)if(typeof arg==='number')expect(Number.isFinite(arg)).toBe(true);
   expect(calls.length).toBeGreaterThan(0);
  }
 });
 it('compares only improved flight delays and preserves the total reduction',()=>{
  const fillText=vi.fn(),c=new Proxy({fillText,globalAlpha:1},{get(target,key){return Reflect.has(target,key)?Reflect.get(target,key):()=>{}}}) as unknown as CanvasRenderingContext2D;
  recoveryArt(c,data,7,true);
  expect(data.insights.recovered).toBe(140);
  expect(fillText.mock.calls.map(x=>x[0])).toEqual(expect.arrayContaining(['150 min','10 min','2 FLIGHTS WITH REDUCED DELAY']));
 });
});
