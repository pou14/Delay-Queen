import {expect,it} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {FlightCard} from '../src/FlightCard';
const base={number:'DQ123',date:'2026-01-01',airline:'Example',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:27};
const render=(f:Parameters<typeof FlightCard>[0]['flight'])=>renderToStaticMarkup(createElement(FlightCard,{flight:f,airports:{}}));
it('combines delay and duration without confusing approximate and estimated data',()=>{
 expect(render({...base,departure_source:'approximate_historical'})).toContain('差不多啦 · 晚出發約 27 分鐘');
 expect(render({...base,departure_delay:240})).toContain('嚴重延誤 4 小時');
 expect(render({...base,departure_delay:45})).toContain('延誤 45 分鐘');
 expect(render({...base,departure_delay:0})).toContain('準時');
 expect(render({...base,date:'2099-01-01',operational:'scheduled',departure_delay:null,tracking:{snapshot:{estimated_departure_delay:30}}})).toContain('差不多啦 · 預估延誤 30 分鐘');
 const assumed=render({...base,departure_delay:null});
 expect(assumed).toContain('flight-tone-landed');
 expect(assumed).toContain('延誤待確認');
 expect(assumed).not.toContain('預估準時');
 expect(assumed).not.toContain('奇蹟！居然沒有抵累');
 const early=render({...base,departure_delay:0,tracking:{snapshot:{scheduled_arrival:'2026-01-01T12:00:00Z',actual_arrival:'2026-01-01T11:45:00Z'}}});expect(early).toContain('提早抵達 15 分鐘');expect(early).not.toContain('本次浪費生命');
});

it('shows a departure estimate for a manually completed flight with missing gate data',()=>{
 expect(render({...base,departure_delay:null,tracking:{snapshot:{estimated_departure_delay:35}}})).toContain('預估延誤 35 分鐘');
});
it('shows known departure delay even while airborne',()=>{
 const date=new Date().toLocaleDateString('en-CA');
 expect(render({...base,date,operational:'in_flight',departure_delay:35})).toContain('延誤 35 分鐘');
});

it('uses the same red card and joke for a shared 35-minute estimate',()=>{
 const html=render({...base,departure_delay:35,departure_source:'estimated'});
 expect(html).toContain('flight-tone-delayed');
 expect(html).toContain('預估延誤 35 分鐘');
 expect(html).toContain('早就知道那天晚點去機場');
});
