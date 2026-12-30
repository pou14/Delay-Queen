import {describe,expect,it,vi} from 'vitest';
import {renderRecapCard,recapLogoFrame,recapEntrance} from '../src/recap/recapRenderer';
import {prepareRecap,greatCircle} from '../src/recap/recapData';
import {caption} from '../src/recap/recapNarration';
import {chaseState} from '../src/recap/recapMap';
import {durationOf,makeTimeline,sceneAt,advanceCard} from '../src/recap/recapTimeline';
import {montagePlan} from '../src/recap/recapMontage';
import {stats,type Flight,type AirportInfo} from '../src/model';
const f=(id:string,extra:Partial<Flight>={}):Flight=>({id,number:'DQ1',date:'2025-01-01',airline:'Example',origin:'A',destination:'B',operational:'landed',departure_delay:20,arrival_delay:null,notes:'private',...extra});
const a:Record<string,AirportInfo>={A:{lat:35,lon:179,city:'A',country:'A'},B:{lat:40,lon:-179,city:'B',country:'B'}};
describe('annual recap',()=>{
 it('filters the selected year, preserves statistics and excludes cancellations and unknown routes from the footprint',()=>{const input=[f('a'),f('b',{departure_delay:null}),f('c',{operational:'cancelled'}),f('d',{operational:'scheduled'}),f('e',{origin:'missing'}),f('old',{date:'2024-01-01'})];const r=prepareRecap(input,'2025',a);expect(r.stats).toEqual(stats(input.slice(0,5)));expect(r.routes.map(x=>x.flight.id)).toEqual(['a','b']);expect(r.known).toHaveLength(2);expect(r.stats.rate).toBe(100);expect(r.travel.missingRoutes).toBe(1)});
 it('excludes restricted historical overlays before calculating any results',()=>{const restricted=f('restricted',{provenance:'aerodatabox',independent_fields:{airline:'',origin:'',destination:'',operational:'unknown',departure_delay:null,arrival_delay:null},tracking:{source:'aerodatabox',state:'historical',last_checked_at:1}});const r=prepareRecap([restricted,f('manual')],'2025',a);expect(r.done.map(x=>x.id)).toEqual(['manual']);expect(r.stats.total).toBe(20)});
 it('fails closed for live FlightAware overlays without independent fields',()=>{const live=f('live',{tracking:{source:'flightaware',state:'active',last_checked_at:1,snapshot:{airline:'Provider',origin:'A',destination:'B',operational:'landed',departure_delay:40,arrival_delay:null}}});expect(prepareRecap([live,f('saved')],'2025',a).done.map(x=>x.id)).toEqual(['saved'])});
 it('distinguishes tiers and resolves airline ties deterministically',()=>{const r=prepareRecap([f('1',{airline:'Z',departure_delay:0}),f('2',{airline:'B',departure_delay:15}),f('3',{airline:'A',departure_delay:31}),f('4',{departure_delay:null})],'2025',a);expect(r.routes.map(x=>x.tier)).toEqual(['ontime','minor-delay','delayed','unknown']);expect(r.airline?.count).toBe(1);expect(r.worst?.id).toBe('3')});
 it('unwraps the international date line and keeps every route for large histories',()=>{const points=greatCircle(a.A,a.B);expect(Math.max(...points.slice(1).map((p,i)=>Math.abs(p[0]-points[i][0])))).toBeLessThan(180);const r=prepareRecap(Array.from({length:1000},(_,i)=>f(String(i))),'2025',a);expect(r.routes).toHaveLength(1000);const plan=montagePlan(r);expect(plan.timeline.segments).toHaveLength(1000);expect(makeTimeline(r).find(s=>s.id==='map')?.duration).toBe(Math.ceil(plan.timeline.duration))});
 it('preserves outcome and monthly totals while selecting the new story cards',()=>{const r=prepareRecap([f('a',{departure_delay:0}),f('b',{departure_delay:15,date:'2025-02-01'}),f('c',{departure_delay:31,date:'2025-02-02'}),f('d',{departure_delay:null}),f('e',{operational:'cancelled'}),f('next',{operational:'scheduled'})],'2025',a);expect(r.outcomes).toEqual({ontime:1,minorDelay:1,delayed:1,cancelled:1,unknown:1});expect(r.monthly[0]).toMatchObject({known:1,minutes:0});expect(r.monthly[1]).toMatchObject({known:2,minutes:46});expect(r.monthly[2]).toMatchObject({known:0,minutes:null});expect(makeTimeline(r).map(x=>x.id)).toEqual(['intro','flights','map','journey','favorites','delay','worst','luck','award','final']);expect(r.insights.favorite?.count).toBe(4);expect(r.insights.busiest?.count).toBe(2);expect(r.insights.meanDelayed).toBe(23)});
 it('keeps the chase camera finite across the date line and stable at arrival',()=>{const route=prepareRecap([f('route')],'2025',a).routes[0];const states=[0,.25,.5,.75,1].map(t=>chaseState(route,t));for(const state of states)expect([...state.point,state.angle,state.bank].every(Number.isFinite)).toBe(true);expect(states[0].point[0]).toBeCloseTo(179);expect(states[4].point[0]).toBeCloseTo(181);expect(states[4].bank).toBeCloseTo(0)});
 it('handles empty and unknown data without inventing delays',()=>{const r=prepareRecap([f('x',{departure_delay:null})],'2025',a);expect(r.stats.rate).toBeNull();expect(r.worst).toBeUndefined();expect(makeTimeline(r).map(x=>x.id)).not.toContain('delay');const empty=prepareRecap([],'2020',a);expect(empty.stats.done).toBe(0);expect(makeTimeline(empty).map(x=>x.id)).toEqual(['intro','flights','final'])});
 it('keeps no-delay outcome captions accurate at every intensity',()=>{const r=prepareRecap([f('ok',{departure_delay:0})],'2025',a);for(const intensity of ['mild','sarcastic','savage'] as const){expect(caption(r,'outcomes',intensity,true)).toBe('Known departures were on time.');expect(caption(r,'monthly',intensity,false)).toBe('今年沒有記錄到延誤。')}});
 it('uses deterministic bilingual captions and contiguous seekable scenes',()=>{const r=prepareRecap([f('x')],'2025',a),timeline=makeTimeline(r);expect(caption(r,'intro','sarcastic',true)).toBe(caption(r,'intro','sarcastic',true));expect(caption(r,'intro','mild',true)).not.toBe(caption(r,'intro','sarcastic',true));expect(caption(r,'intro','sarcastic',false)).not.toBe(caption(r,'intro','sarcastic',true));for(let i=1;i<timeline.length;i++)expect(timeline[i].start).toBe(timeline[i-1].start+timeline[i-1].duration);expect(sceneAt(timeline,durationOf(timeline)).id).toBe('final')});
 it('uses only eligible mappable personal records for the approved 3D montage',()=>{const r=prepareRecap([f('late',{date:'2025-10-01',departure_delay:null}),f('early',{date:'2025-01-01'}),f('cancel',{operational:'cancelled'}),f('missing',{origin:'missing'}),f('old',{date:'2024-01-01'})],'2025',a);const p=montagePlan(r);expect(p.routes.map(x=>x.date)).toEqual(['2025-01-01','2025-10-01']);expect(p.routes.map(x=>x.tier)).toEqual(['minorDelay','unknown']);expect(Object.keys(p.locations).sort()).toEqual(['A','B']);expect(p.timeline.segments).toHaveLength(2);expect(JSON.stringify(p)).not.toContain('private')});
 it('holds a card at its final position rather than crossing into the next scene',()=>{
  const cards=makeTimeline(prepareRecap([f('x')],'2025',a)),first=cards[0];
  expect(advanceCard(first,0,1)).toEqual({position:1,finished:false});
  expect(advanceCard(first,first.duration-.1,1)).toEqual({position:first.duration,finished:true});
  expect(advanceCard(first,first.duration,100)).toEqual({position:first.duration,finished:true});
  expect(advanceCard(cards[1],0,0)).toEqual({position:0,finished:false});
 });
 it('uses only recorded earned unlocks in the selected Taiwan calendar year',()=>{
  const row=(achievement_id:string,level:number,unlocked_at:number,source:'earned'|'legacy'='earned')=>({achievement_id,level,unlocked_at,source});
  const before=Date.parse('2025-12-31T15:59:59Z'),after=Date.parse('2025-12-31T16:00:00Z');
  const r=prepareRecap([],'2026',a,[row('globe-trotter',1,before),row('globe-trotter',2,after),row('globe-trotter',3,after),row('globe-trotter',3,after),row('Personal Best',1,after,'legacy'),row('unknown',1,after)]);
  expect(r.achievements?.levels).toBe(2);expect(r.achievements?.items.map(x=>[x.id,x.level,x.levels])).toEqual([['globe-trotter',3,[2,3]]]);
  expect(makeTimeline(r).map(s=>s.id)).toEqual(['intro','flights','achievements','final']);
  expect(prepareRecap([],'2026',a).achievements).toBeNull();
  expect(prepareRecap([],'2026',a,[]).achievements?.levels).toBe(0);
 });
});

describe('consistent annual recap branding',()=>{
 it('draws the logo once with the scene entrance opacity and fixed original bounds',()=>{
  const drawImage=vi.fn(),noop=()=>{},gradient={addColorStop:noop};
  const c=new Proxy({drawImage,globalAlpha:1,measureText:(s:string)=>({width:s.length*16}),createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},{get(target,key){return Reflect.has(target,key)?Reflect.get(target,key):noop}});
  const canvas={width:720,height:1280,getContext:()=>c} as unknown as HTMLCanvasElement;
  const logo={complete:true,naturalWidth:120} as HTMLImageElement;
  const data=prepareRecap([f('logo')],'2025',a,[{achievement_id:'globe-trotter',level:1,source:'earned',unlocked_at:Date.parse('2025-06-01T00:00:00Z')}]);
  const cards=makeTimeline(data);
  expect(cards.map(card=>card.id)).toContain('achievements');
  expect(cards.map(card=>card.id)).toContain('map');
  for(const card of cards){
   for(const local of [0,.175,.35,.75,1.5,card.duration]){
    drawImage.mockClear();
    const montage=card.id==='map'?{canvas:{},render:noop,resize:noop,dispose:noop} as unknown as import('../src/recap/recap3d.js').MontageRenderer:null;
    renderRecapCard(canvas,data,card,local,true,'savage',logo,false,montage);
    const frame=recapLogoFrame(local,!!montage);
    const calls=drawImage.mock.calls.filter(args=>args[0]===logo);
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBeCloseTo(frame.x);expect(calls[0][2]).toBeCloseTo(frame.y);
    expect(calls[0][3]).toBeCloseTo(frame.size);expect(calls[0][4]).toBeCloseTo(frame.size);
    expect(c.globalAlpha).toBeCloseTo(frame.opacity);
   }
  }
 });
});

describe('recap logo motion',()=>{
 it('shares the card fade exactly and never changes logo geometry',()=>{
  for(const mapped3d of [false,true]){
   const duration=mapped3d?.35:1.5;
   for(const time of [0,duration/4,duration/2,duration,10]){
    const frame=recapLogoFrame(time,mapped3d);
    expect(frame).toEqual({x:862,y:96,size:120,opacity:recapEntrance(time,mapped3d)});
   }
   expect(recapLogoFrame(0,mapped3d).opacity).toBe(0);
   expect(recapLogoFrame(duration/2,mapped3d).opacity).toBeCloseTo(.5);
   expect(recapLogoFrame(duration,mapped3d).opacity).toBe(1);
  }
 });
});
