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
