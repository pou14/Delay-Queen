import {expect,it} from 'vitest';
import {achievements,stats,streaks,withLiveSnapshot,type Flight} from '../src/model';
import {annualReport} from '../src/Wrapped';
it('uses historical approximations only while active and never copies them into Wrapped or the permanent record',()=>{
 const f:Flight={id:'x',number:'DQ123',date:'2026-01-01',airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null,notes:'',tracking:{source:'aerodatabox',state:'historical',last_checked_at:100,expires_at:200,snapshot:{airline:'Temporary Airline',origin:'TPE',destination:'JFK',operational:'landed',departure_delay:240,arrival_delay:30,time_provenance:'approximate_historical'}}};
 const active=withLiveSnapshot(f,150),expired=withLiveSnapshot(f,200);
 expect(stats([active]).total).toBe(240);expect(streaks([active]).currentDelay).toBe(1);expect(achievements([active]).find(a=>a[1]==='Airport Resident')?.[2]).toBe(240);
 expect(stats([expired]).done).toBe(0);expect(streaks([expired]).currentDelay).toBe(0);expect(achievements([expired]).find(a=>a[1]==='Airport Resident')?.[2]).toBe(0);
 expect(annualReport([f],'2026').totalDelay).toBe(0);expect(f.departure_delay).toBeNull();expect(f.airline).toBe('');
 const manual={...f,departure_delay:20,notes:'independent'};expect(withLiveSnapshot(manual,200)).toMatchObject({departure_delay:20,notes:'independent'});
});
it('uses independent values after expiry and in retained reports for the audit totals',async()=>{
 const {independentFlight}=await import('../src/model');
 const base={id:'base',number:'DQ1',date:'2026-01-01',airline:'Manual',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:310,arrival_delay:0,notes:''} as Flight;
 const historical=(id:string,delay:number):Flight=>({...base,id,number:id,airline:'Temporary',departure_delay:delay,independent_fields:{airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null},field_overrides:{},provenance:'aerodatabox',tracking:{source:'aerodatabox',state:'historical',last_checked_at:1,expires_at:200,snapshot:{airline:'Temporary',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:delay,arrival_delay:0,time_provenance:'approximate_historical'}}});
 const flights=[base,historical('DQ109',27),historical('DQ110',240)];
 expect(stats(flights.map(f=>withLiveSnapshot(f,199))).total).toBe(577);
 expect(stats(flights.map(f=>withLiveSnapshot(f,200))).total).toBe(310);
 const independent=flights.map(independentFlight);expect(annualReport(independent,'2026').totalDelay).toBe(310);expect(achievements(independent).find(x=>x[1]==='Movie Marathon')?.[2]).toBe(310);
 const manual=historical('manual',27);manual.independent_fields={airline:'Mine',origin:'TPE',destination:'NRT',operational:'landed',departure_delay:52,arrival_delay:null};manual.field_overrides={departure_delay:{kind:'manual',value:52}};expect(independentFlight(manual)).toMatchObject({airline:'Mine',departure_delay:52,operational:'landed'});expect(withLiveSnapshot(manual,200).departure_delay).toBe(52);
});
