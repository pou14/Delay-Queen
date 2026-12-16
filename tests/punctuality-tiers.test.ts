import {calculateAchievementProgress} from '../src/achievement-progress';
import {expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {departureTier,isDiaryDelayed} from '../src/punctuality';
import {FlightCard} from '../src/FlightCard';
import {stats,type Flight} from '../src/model';
import {matchesHistoryFilter,flightStatus} from '../src/localization';
import {groupMapRoutes,selectMapFlights} from '../src/mapData';
import {annualReport} from '../src/Wrapped';
import {outcomeColor} from '../src/outcomeChartModel';
import {statusColors} from '../src/status-colors';
const f=(minutes:number|null,id=String(minutes)):Flight=>({id,number:'DQ123',date:'2025-01-01',airline:'Test',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:minutes,arrival_delay:null,notes:''});
it.each([[0,'ontime','準時',false],[14,'ontime','準時',false],[15,'minor-delay','輕微延誤',true],[30,'minor-delay','輕微延誤',true],[31,'delayed','延誤',true],[null,'unknown','待確認',false]] as const)('uses one threshold for %s minutes',(minutes,tier,label,delayed)=>{
 const flight=f(minutes);
 expect(departureTier(minutes)).toBe(tier);expect(isDiaryDelayed(minutes)).toBe(delayed);
 expect(flightStatus(flight)).toBe(label);expect(matchesHistoryFilter(flight,'Delayed')).toBe(delayed);
 expect(matchesHistoryFilter(flight,'On time')).toBe(tier==='ontime');
 expect(stats([flight]).delayed).toBe(delayed?1:0);
 expect(annualReport([flight],'2025').chartOutcomes).toEqual([{name:label,value:1}]);
});
it('keeps aggregates combined, map groups and chart colors separate, unknowns excluded',()=>{
 const flights=[0,14,15,30,31,null].map(n=>f(n));
 expect(stats(flights)).toMatchObject({done:6,delayed:3,minorDelayed:2,majorDelayed:1,onTime:2,rate:60,total:90});
 expect(annualReport(flights,'2025')).toMatchObject({completed:6,delayed:3,totalDelay:90});
 expect(selectMapFlights(flights,()=>true,'Delayed','all',null).matching).toBe(3);
 expect(selectMapFlights(flights,()=>true,'On time','all',null).matching).toBe(2);
 expect(groupMapRoutes(flights).map(g=>g.status).sort()).toEqual(['Delayed','Minor delay','On time','Unknown']);
 expect(outcomeColor('輕微延誤')).toBe(statusColors.minorDelay);
 expect(calculateAchievementProgress(flights).find(a=>a.definition.id==='Delay Queen')?.progress).toBe(1);
});
it('renders the same orange label and distinct sweat-smile mascot for own and shared cards',()=>{
 for(const departure_source of [undefined,'estimated','approximate_historical'] as const){
  const html=renderToStaticMarkup(createElement(FlightCard,{flight:{...f(30),departure_source},airports:{}}));
  expect(html).toContain('flight-tone-minor-delay');expect(html).toContain('badge minor-delay');
  expect(html).toContain('差不多啦');expect(html).toContain('30 分鐘');expect(html).toContain('輕微延誤反應');
  if(departure_source==='estimated')expect(html).toContain('預估延誤');
 }
 const early=renderToStaticMarkup(createElement(FlightCard,{flight:{...f(15),early_arrival_minutes:30},airports:{}}));
 expect(early).toContain('flight-tone-minor-delay');
 const red=renderToStaticMarkup(createElement(FlightCard,{flight:f(31),airports:{}}));
 expect(red).toContain('延誤 31 分鐘');expect(red).toContain('早就知道那天晚點去機場');
});
