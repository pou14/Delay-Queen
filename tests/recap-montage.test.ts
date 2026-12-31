import {describe,it,expect} from 'vitest';
import {airports,chaseIndices,flights,greatCircle,mapBudget,prepareItinerary,timelineFor,overviewFrame,alignItineraryLongitudes,routeGroups,clusterAirports,airportLabelLayout,denseFixture,montageState,northUpCamera,regionalFrames,regionalCamera,flightProgress,anchoredAirportLabels} from '../experiments/recap-3d-montage/itinerary';
describe('fictional montage planning',()=>{
 it('keeps real endpoints and unwraps international date line paths',()=>{const p=greatCircle(airports.TPE,airports.SFO);expect(p[0][0]).toBeCloseTo(airports.TPE.lon);expect(p.at(-1)![0]).toBeCloseTo(airports.SFO.lon+360);for(let i=1;i<p.length;i++)expect(Math.abs(p[i][0]-p[i-1][0])).toBeLessThan(180)});
 it('keeps connected legs continuous and classifies all six records',()=>{const routes=prepareItinerary();expect(routes.map(x=>x.tier)).toEqual(['ontime','minorDelay','delayed','ontime','minorDelay','delayed']);for(let i=1;i<routes.length;i++){expect(routes[i].connected).toBe(true);expect(routes[i].points[0][0]).toBeCloseTo(routes[i-1].points.at(-1)![0]);expect(routes[i].points[0][1]).toBeCloseTo(routes[i-1].points.at(-1)![1])}expect(timelineFor(routes).duration).toBeGreaterThanOrEqual(14);expect(timelineFor(routes).duration).toBeLessThan(18)});
 it('marks disconnected records without creating a connecting route',()=>{const routes=prepareItinerary([flights[0],flights[2]]);expect(routes[1].connected).toBe(false);expect(routes).toHaveLength(2);expect(routes[1].points[0][1]).toBeCloseTo(airports.LAX.lat)});
 it('plays every flight in order, with a minimum readable flight duration',()=>{
  expect(chaseIndices(100)).toEqual(Array.from({length:100},(_,i)=>i));
  const {records,locations}=denseFixture(),routes=prepareItinerary(records,locations),plan=timelineFor(routes);
  expect(plan.segments.map(s=>s.route.index)).toEqual(Array.from({length:60},(_,i)=>i));
  expect(plan.segments.every(s=>s.duration>=.48)).toBe(true);
  for(let i=0;i<plan.segments.length;i++){const s=plan.segments[i];expect(montageState(plan,s.start+s.duration/2)?.completed).toBe(i);expect(montageState(plan,s.end)?.completed).toBe(i+1)}
 });
 it('repositions the camera during a real itinerary gap without advancing the counter',()=>{
  const routes=prepareItinerary([flights[0],flights[2]]),plan=timelineFor(routes),second=plan.segments[1];
  expect(second.transferDuration).toBeGreaterThan(0);expect(second.transitionStart).toBe(plan.segments[0].end);
  const during=montageState(plan,second.transitionStart+second.transferDuration/2);
  expect(during?.transferring).toBe(true);expect(during?.completed).toBe(1);expect(during?.local).toBe(0);
  expect(montageState(plan,second.start)?.transferring).toBe(false);expect(montageState(plan,second.end)?.completed).toBe(2);
 });
 it('fits the complete Pacific route geometry north-up inside a horizontal panel',()=>{
  const routes=prepareItinerary(),frame=overviewFrame(routes)!;
  expect(frame.up).toEqual([0,0,-1]);expect(frame.centerLon).toBeGreaterThan(180);expect(frame.centerLon).toBeLessThan(210);
  const points=routes.flatMap(r=>r.points);
  expect(frame.north).toBeGreaterThan(Math.max(...points.map(p=>p[1])));
  for(const [lon,lat] of points){const x=360+(lon-frame.centerLon)/frame.worldPerPixel,y=640-(lat-frame.centerLat)/frame.worldPerPixel;expect(x).toBeGreaterThan(0);expect(x).toBeLessThan(720);expect(y).toBeGreaterThan(frame.bandTop);expect(y).toBeLessThan(frame.bandBottom)}
  expect(frame.bandBottom-frame.bandTop).toBeLessThan(720);
 });
 it('zooms closer for regional routes and handles empty bounds',()=>{
  const full=overviewFrame(prepareItinerary())!,domestic=overviewFrame(prepareItinerary([flights[1],flights[2],flights[3]]))!;
  expect(domestic.altitude).toBeLessThan(full.altitude);expect(domestic.east-domestic.west).toBeLessThan(40);expect(overviewFrame([])).toBeNull();
 });
 it('aligns equivalent date-line longitude copies without inventing connections',()=>{
  const routes=prepareItinerary([flights[1],flights[0],flights[2]]),frame=overviewFrame(routes)!;
  expect(frame.east-frame.west).toBeLessThan(180);expect(routes[1].connected).toBe(false);
  const aligned=alignItineraryLongitudes([{from:'TPE',to:'SFO',points:[[121,25],[238,38]]},{from:'SFO',to:'DFW',points:[[-122,38],[-97,33]]}]);
  expect(aligned[1].connected).toBe(true);expect(aligned[1].points[0][0]).toBeCloseTo(238);
 });
 it('combines repeat flights by pair and status without dropping any records',()=>{
  const sample=prepareItinerary(Array.from({length:100},(_,i)=>({...flights[i%2?0:5],delay:[0,22,85,null][i%4]})));
  const groups=routeGroups(sample);
  expect(groups).toHaveLength(4);expect(groups.reduce((sum,g)=>sum+g.count,0)).toBe(100);
  expect(new Set(groups.map(g=>g.tier)).size).toBe(4);
  expect(overviewFrame(sample)!.east-overviewFrame(sample)!.west).toBeLessThan(150);
 });
 it('clusters nearby airport markers, preserves their total, and places nonoverlapping labels',()=>{
  const pts=Array.from({length:50},(_,i)=>({code:'X'+i,x:50+(i%10)*3,y:50+Math.floor(i/10)*3,visits:i}));
  const clusters=clusterAirports(pts);
  expect(clusters).toHaveLength(1);expect(clusters[0].count).toBe(50);
  const more=clusterAirports([...pts,{code:'FAR',x:300,y:200,visits:1}]);
  expect(more.reduce((s,g)=>s+g.count,0)).toBe(51);
  const labels=airportLabelLayout(more,{width:720,top:0,bottom:360});
  expect(labels.some(l=>l.text==='50 airports')).toBe(true);
  labels.forEach((a,i)=>labels.slice(i+1).forEach(b=>expect(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y).toBe(false)));
 });
 it('provides a dense review fixture with repeated routes and many nearby airports',()=>{
  const {records,locations}=denseFixture(),routes=prepareItinerary(records,locations),groups=routeGroups(routes);
  expect(routes).toHaveLength(60);expect(new Set(routes.flatMap(r=>[r.from,r.to])).size).toBeGreaterThan(20);
  expect(groups.reduce((s,g)=>s+g.count,0)).toBe(60);expect(routes.slice(1).every(r=>r.connected)).toBe(true);expect(timelineFor(routes).segments).toHaveLength(60);
 });
});

describe('north-up flight camera',()=>{
 it('holds geographic north at the top for every chase, transfer and pullback',()=>{
  const routes=prepareItinerary(),frame=overviewFrame(routes)!;
  for(const route of routes)for(const [lon,lat] of route.points.filter((_,i)=>i%8===0)){
   for(const mix of [0,.25,.5,.75,1])for(const extra of [0,20,180]){
    const pose=northUpCamera([lon,-lat],frame,mix,extra,8);
    expect(pose.up).toEqual([0,0,-1]);
    expect(pose.position[0]).toBe(pose.target[0]);
    expect(pose.position[1]).toBeGreaterThan(0);
    expect(pose.position[2]+1e-9).toBeGreaterThanOrEqual(pose.target[2]);
   }
  }
  expect(northUpCamera([0,0],frame,1)).toEqual({position:[frame.centerLon,frame.altitude,-frame.centerLat],target:[frame.centerLon,0,-frame.centerLat],up:[0,0,-1]});
 });
});

describe('north-up animated tracking camera',()=>{
 it('opens wide, follows every aircraft and zooms toward each destination before the final overview',()=>{
  const routes=prepareItinerary(),timeline=timelineFor(routes),network=overviewFrame(routes)!,frames=regionalFrames(routes);
  const first=regionalCamera(timeline,0,frames,network)!;
  expect(first.position).toEqual([network.centerLon,network.altitude,-network.centerLat]);
  for(const [i,s] of timeline.segments.entries()){
   const from=regionalCamera(timeline,s.start,frames,network)!;
   const mid=regionalCamera(timeline,s.start+s.duration*.5,frames,network)!;
   const nearEnd=regionalCamera(timeline,s.start+s.duration*(1-1e-8),frames,network)!;
   expect(Math.hypot(nearEnd.position[0]-from.position[0],nearEnd.position[2]-from.position[2])).toBeGreaterThan(.0001);
   expect(mid.position[1]+1e-9).toBeGreaterThanOrEqual(from.position[1]);
   expect(mid.position[1]+1e-9).toBeGreaterThanOrEqual(nearEnd.position[1]);
   for(let j=0;j<100;j++){
    const local=j/100,pose=regionalCamera(timeline,s.start+s.duration*local,frames,network)!;
    expect(pose.up).toEqual([0,0,-1]);expect(pose.position[0]).toBe(pose.target[0]);expect(pose.position[2]).toBeGreaterThan(pose.target[2]);
    expect(Math.atan2(pose.position[2]-pose.target[2],pose.position[1])*180/Math.PI).toBeCloseTo(24);
    const p=flightProgress(local),n=p*(s.route.points.length-1),k=Math.floor(n),u=n-k,a=s.route.points[k],b=s.route.points[Math.min(k+1,s.route.points.length-1)];
    const lon=a[0]+(b[0]-a[0])*u,lat=a[1]+(b[1]-a[1])*u,worldPerPixel=frames[i].worldPerPixel*Math.hypot(pose.position[1],pose.position[2]-pose.target[2])/frames[i].altitude;
    expect(Math.abs(lon-pose.position[0])/worldPerPixel).toBeLessThan(360);
    expect(Math.abs(lat+pose.target[2])/worldPerPixel).toBeLessThan(640);
   }
   if(i>0){const before=regionalCamera(timeline,s.transitionStart-1e-7,frames,network)!,after=regionalCamera(timeline,s.transitionStart,frames,network)!;after.position.forEach((v,j)=>expect(v).toBeCloseTo(before.position[j],6));expect(montageState(timeline,s.transitionStart)?.completed).toBe(i)}
  }
  expect(regionalCamera(timeline,timeline.duration,frames,network)?.position).toEqual(first.position);
 });
 it('pans disconnected flights continuously without a fictional leg',()=>{
  const routes=prepareItinerary([flights[1],flights[0],flights[3]]),timeline=timelineFor(routes),network=overviewFrame(routes)!,frames=regionalFrames(routes),s=timeline.segments[1];
  const a=regionalCamera(timeline,s.transitionStart,frames,network)!,b=regionalCamera(timeline,s.start,frames,network)!,mid=regionalCamera(timeline,s.transitionStart+s.transferDuration/2,frames,network)!;
  mid.position.forEach((v,i)=>expect(v).toBeCloseTo((a.position[i]+b.position[i])/2));
  expect(montageState(timeline,s.transitionStart+s.transferDuration/2)?.completed).toBe(1);
 });
 it('uses monotonic motion with exact endpoints and no jump at acceleration boundaries',()=>{
  expect(flightProgress(0)).toBe(0);expect(flightProgress(1)).toBe(1);
  for(let i=0;i<1000;i++)expect(flightProgress((i+1)/1000)).toBeGreaterThan(flightProgress(i/1000));
  for(const edge of [.18,.82])expect(flightProgress(edge-1e-8)).toBeCloseTo(flightProgress(edge+1e-8),6);
 });
});

 it('ends the map with a short 1.8-second overview rather than a long idle tail',()=>{const plan=timelineFor(prepareItinerary());expect(plan.duration-plan.overviewStart).toBeCloseTo(1.8);expect(montageState(plan,plan.duration)?.completed).toBe(plan.segments.length)});

describe('airport labels pinned to geographic locations',()=>{
 it('translates with the airport while preserving its exact label offset and compact dimensions',()=>{
  const a=anchoredAirportLabels([{code:'TPE',x:220,y:500}])[0],b=anchoredAirportLabels([{code:'TPE',x:287,y:460}])[0];
  expect(b.x-a.x).toBe(67);expect(b.y-a.y).toBe(-40);expect(b.x-b.pinX).toBe(a.x-a.pinX);expect(b.y-b.pinY).toBe(a.y-a.pinY);expect(b.w).toBe(a.w);
 });
 it('hides overlapping or clipped labels instead of relocating them',()=>{
  const points=[{code:'TPE',x:220,y:500,priority:1},{code:'SFO',x:225,y:500},{code:'LAX',x:698,y:500}];
  const labels=anchoredAirportLabels(points);expect(labels.map(p=>p.code)).toEqual(['TPE']);expect(labels[0].x).toBe(236);
 });
 it('eases from overhead to a gentle tilt and back without rotating north',()=>{
  const routes=prepareItinerary(),timeline=timelineFor(routes),network=overviewFrame(routes)!,frames=regionalFrames(routes);
  const angle=(t:number)=>{const p=regionalCamera(timeline,t,frames,network)!;return Math.atan2(p.position[2]-p.target[2],p.position[1])*180/Math.PI};
  expect(angle(0)).toBe(0);expect(angle(timeline.segments[0].start/2)).toBeCloseTo(12);expect(angle(timeline.segments[0].start)).toBeCloseTo(24);expect(angle(timeline.overviewStart+.625)).toBeCloseTo(12);expect(angle(timeline.duration)).toBe(0);
  const flat=regionalCamera(timeline,timeline.segments[0].start,frames,network,0)!;expect(flat.position[2]).toBe(flat.target[2]);
 });
});
