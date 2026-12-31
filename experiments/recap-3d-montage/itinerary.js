import {departureTier} from '../../src/punctuality';
// Fictional route data. Coordinates are from the existing OurAirports dataset.
export const airports={
 TPE:{code:'TPE',city:'Taoyuan',country:'TW',lat:25.0777,lon:121.233002},
 SFO:{code:'SFO',city:'San Francisco',country:'US',lat:37.619806,lon:-122.374821},
 LAX:{code:'LAX',city:'Los Angeles',country:'US',lat:33.942501,lon:-118.407997},
 DFW:{code:'DFW',city:'Dallas–Fort Worth',country:'US',lat:32.896801,lon:-97.038002},
 IAH:{code:'IAH',city:'Houston',country:'US',lat:29.9844,lon:-95.3414}
};
export const flights=[
 {from:'TPE',to:'SFO',number:'DQ101',delay:0},
 {from:'SFO',to:'LAX',number:'DQ102',delay:22},
 {from:'LAX',to:'DFW',number:'DQ103',delay:76},
 {from:'DFW',to:'IAH',number:'DQ104',delay:0},
 {from:'IAH',to:'SFO',number:'DQ105',delay:18},
 {from:'SFO',to:'TPE',number:'DQ106',delay:52}
];
const rad=Math.PI/180;
export function tier(minutes){const value=departureTier(minutes);return value==='minor-delay'?'minorDelay':value}
export function km(a,b){const dlat=(b.lat-a.lat)*rad,dlon=(b.lon-a.lon)*rad,h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlon/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)))}
export function greatCircle(a,b,previousLon=a.lon,steps=128){
 const xyz=p=>[Math.cos(p.lat*rad)*Math.cos(p.lon*rad),Math.cos(p.lat*rad)*Math.sin(p.lon*rad),Math.sin(p.lat*rad)];const x=xyz(a),y=xyz(b);const angle=Math.acos(Math.max(-1,Math.min(1,x.reduce((s,v,i)=>s+v*y[i],0))));const sin=Math.sin(angle),points=[];
 for(let i=0;i<=steps;i++){const t=i/steps;let lat,lon;if(angle<1e-9){lat=a.lat;lon=a.lon}else if(Math.abs(sin)<1e-9){lat=a.lat+(b.lat-a.lat)*t;lon=a.lon+((((b.lon-a.lon)+540)%360)-180)*t}else{const v=x.map((n,j)=>n*Math.sin((1-t)*angle)/sin+y[j]*Math.sin(t*angle)/sin);lon=Math.atan2(v[1],v[0])/rad;lat=Math.atan2(v[2],Math.hypot(v[0],v[1]))/rad}const prev=points.length?points.at(-1)[0]:previousLon;while(lon-prev>180)lon-=360;while(lon-prev< -180)lon+=360;points.push([lon,lat])}return points;
}
export function mapBudget(n){if(n<=5)return 10;if(n<=15)return 16;if(n<=30)return 21;if(n<=60)return 26;return 30}
// Every recorded flight gets its own chronological segment, regardless of history size.
export function chaseIndices(n){return Array.from({length:n},(_,i)=>i)}
export function prepareItinerary(records=flights,locations=airports){let previous=null;return alignItineraryLongitudes(records.map((record,index)=>{const a=locations[record.from],b=locations[record.to];if(!a||!b)throw Error('Unknown fictional airport');const connected=index>0&&records[index-1].to===record.from;const anchor=previous===null?a.lon:previous;const points=greatCircle(a,b,anchor);previous=points.at(-1)[0];return {...record,index,connected,points,distance:km(a,b),tier:tier(record.delay)}}))}
export function flightDuration(flight){return flight.distance>6000?2.65:1.7}
export function timelineFor(routes){
 const weights=routes.map(flightDuration),totalWeight=weights.reduce((a,b)=>a+b,0);
 const flightBudget=Math.max(0,mapBudget(routes.length)-5.2);
 // Keep fast cuts for dense histories, but never squeeze a flight into an
 // unreadable single frame. Long hauls get a little more time.
 const minShort=routes.length>30?.48:.65,minLong=routes.length>30?.78:1.0;
 let t=1.1;
 const segments=routes.map((route,i)=>{
  const prior=routes[i-1];
  const connected=!!prior&&prior.to===route.from&&Math.abs(prior.points.at(-1)[0]-route.points[0][0])<1e-5;
  const gap=!!prior&&!connected;
  const from=prior?.points.at(-1),to=route.points[0];
  const separation=gap?Math.hypot(to[0]-from[0],to[1]-from[1]):0;
  // Even connected flights get a short camera-only regional reframe.
  const transferDuration=gap?Math.min(.85,.30+separation*.003):connected?Math.min(.45,routes.length>30?.22:.35):0;
  const transitionStart=t,start=t+transferDuration;
  const duration=Math.max(route.distance>6000?minLong:minShort,totalWeight?weights[i]/totalWeight*flightBudget:0);
  t=start+duration;
  return {transitionStart,transferDuration,start,duration,end:t,route,connected};
 });
 // A quick network reveal, then a brief readable hold instead of idle tail time.
 return {segments,overviewStart:t,duration:t+1.8};
}

// Time-to-record mapping is shared by playback and recording. During an
// unrecorded transfer, the previous flight has arrived but the next has not
// yet departed; no flight count, distance, or route is added.
export function montageState(timeline,time){
 const segments=timeline.segments;
 if(!segments.length)return null;
 let index=segments.findIndex(s=>time<s.end);
 if(index<0)index=segments.length-1;
 const segment=segments[index];
 const overview=time>=timeline.overviewStart;
 const transferring=segment.transferDuration>0&&time>=segment.transitionStart&&time<segment.start;
 const transferProgress=transferring?Math.max(0,Math.min(1,(time-segment.transitionStart)/segment.transferDuration)):0;
 const local=Math.max(0,Math.min(1,(time-segment.start)/segment.duration));
 return {index,segment,local,transferring,transferProgress,completed:overview?segments.length:index};
}

export function alignItineraryLongitudes(routes){
  // Place each unwrapped path in a common longitude neighborhood. The largest
  // unused gap supplies a Pacific- or Atlantic-centered seam when appropriate.
  // Keep each individual great-circle path continuous.
  const values=[];
  for(const route of routes)for(const [lon] of route.points)if(Number.isFinite(lon))values.push(((lon%360)+360)%360);
  if(!values.length)return routes;
  values.sort((a,b)=>a-b);
  let gap=-1,start=values[0];
  for(let i=0;i<values.length;i++){
    const next=i+1<values.length?values[i+1]:values[0]+360;
    if(next-values[i]>gap){gap=next-values[i];start=next%360}
  }
  let center=start+(360-gap)/2;
  const anchor=routes[0].points[0][0];
  center+=360*Math.round((anchor-center)/360);
  return routes.map((route,i)=>{
    let lo=Infinity,hi=-Infinity;
    for(const [lon] of route.points){lo=Math.min(lo,lon);hi=Math.max(hi,lon)}
    const shift=360*Math.round((center-(lo+hi)/2)/360);
    return {...route,points:route.points.map(([lon,lat])=>[lon+shift,lat])};
  }).map((route,i,all)=>({...route,connected:i>0&&all[i-1].to===route.from&&Math.abs(all[i-1].points.at(-1)[0]-route.points[0][0])<1e-5}));
}

export function overviewFrame(routes,{width=720,height=1280,fov=39}={}){
  // Longitudes are continuous (unwrapped) in the prepared itinerary.
  // Fit every sampled great-circle point, not just the airport endpoints.
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  const pairs=new Map();
  for(const route of routes){
    const key=[route.from,route.to].sort().join('|');
    if(!pairs.has(key))pairs.set(key,new Set());pairs.get(key).add(route.tier);
    for(const [lon,lat] of route.points){
      if(!Number.isFinite(lon)||!Number.isFinite(lat))continue;
      west=Math.min(west,lon);east=Math.max(east,lon);
      south=Math.min(south,lat);north=Math.max(north,lat);
    }
  }
  if(!Number.isFinite(west))return null;
  // Reserve room for the bounded status lanes, not every repeated flight.
  const overlap=Math.max(0,...[...pairs.values()].map(tiers=>tiers.size))*.65;
  const padding=Math.max(1.5,overlap+.6);
  west-=padding;east+=padding;south-=padding;north+=padding;
  const spanX=east-west,spanY=north-south;
  const tan=Math.tan(fov*Math.PI/360),aspect=width/height;
  // Keep room around the routes for markers and airport labels.
  const safeWidth=.76,safeHeight=.43;
  const altitude=Math.max(12,spanX/(2*tan*aspect*safeWidth),spanY/(2*tan*safeHeight));
  const worldPerPixel=2*altitude*tan/height;
  // A portrait video can contain a naturally horizontal map. Reserve the
  // rest of the frame for the branded backdrop, headline and statistics.
  const bandHeight=Math.min(height*.55,Math.max(height*.28,spanY/worldPerPixel+height*.13));
  return {west,east,south,north,centerLon:(west+east)/2,centerLat:(south+north)/2,altitude,worldPerPixel,bandTop:(height-bandHeight)/2,bandBottom:(height+bandHeight)/2,up:[0,0,-1]};
}

export function routeGroups(routes){
  const pairs=new Map(),order=['ontime','minorDelay','delayed','unknown'];
  for(const route of routes){
    const key=[route.from,route.to].sort().join('|');
    if(!pairs.has(key))pairs.set(key,new Map());
    const tiers=pairs.get(key);
    if(!tiers.has(route.tier))tiers.set(route.tier,{key,tier:route.tier,route,indices:[]});
    tiers.get(route.tier).indices.push(route.index);
  }
  return [...pairs.values()].flatMap(tiers=>{
    const lanes=[...tiers.values()].sort((a,b)=>order.indexOf(a.tier)-order.indexOf(b.tier)||a.tier.localeCompare(b.tier));
    return lanes.map((group,i)=>({...group,lane:i-(lanes.length-1)/2,count:group.indices.length}));
  });
}

export function clusterAirports(points,radius=36){
  const ordered=[...points].sort((a,b)=>(b.visits||0)-(a.visits||0)||a.code.localeCompare(b.code)),groups=[];
  for(const point of ordered){
    const group=groups.find(g=>Math.hypot(point.x-g.anchor.x,point.y-g.anchor.y)<=radius&&g.members.every(p=>Math.hypot(point.x-p.x,point.y-p.y)<=radius*1.6));
    if(group)group.members.push(point);else groups.push({anchor:point,members:[point]});
  }
  return groups.map(g=>({x:g.members.reduce((s,p)=>s+p.x,0)/g.members.length,y:g.members.reduce((s,p)=>s+p.y,0)/g.members.length,members:g.members,code:g.anchor.code,count:g.members.length,visits:g.members.reduce((s,p)=>s+(p.visits||0),0)}));
}

export function airportLabelLayout(groups,{width=720,top=0,bottom=1280,maxLabels=18}={}){
  const placed=[],sorted=[...groups].sort((a,b)=>(b.count>1)-(a.count>1)||b.visits-a.visits||a.code.localeCompare(b.code));
  for(const g of sorted){
    if(placed.length>=maxLabels)break;
    const text=g.count>1?`${g.count} airports`:g.code,w=g.count>1?112:58,h=28;
    for(const [dx,dy] of [[17,-h-8],[-w-17,-h-8],[17,10],[-w-17,10],[-w/2,-h-20],[-w/2,20]]){
      const x=g.x+dx,y=g.y+dy;
      if(x<12||x+w>width-12||y<top+8||y+h>bottom-8)continue;
      if(placed.some(p=>x<p.x+p.w+6&&x+w+6>p.x&&y<p.y+p.h+5&&y+h+5>p.y))continue;
      if(groups.some(p=>p!==g&&p.x>x-12&&p.x<x+w+12&&p.y>y-12&&p.y<y+h+12))continue;
      placed.push({x,y,w,h,text,group:g});break;
    }
  }
  return placed;
}

 // Fictional stress fixture; coordinates are approximate, not live data.
 export function denseFixture(){
  const extra=[
   ['OAK','Oakland','US',37.7213,-122.221],['SJC','San Jose','US',37.3639,-121.929],['SMF','Sacramento','US',38.6954,-121.591],
   ['BUR','Burbank','US',34.2007,-118.358],['LGB','Long Beach','US',33.8177,-118.152],['SNA','Orange County','US',33.6757,-117.868],['ONT','Ontario','US',34.056,-117.601],['SAN','San Diego','US',32.7336,-117.190],
   ['DAL','Dallas','US',32.8471,-96.8518],['HOU','Houston','US',29.6454,-95.2789],['AUS','Austin','US',30.1945,-97.6699],['SAT','San Antonio','US',29.5337,-98.4698],
   ['PHX','Phoenix','US',33.4343,-112.012],['LAS','Las Vegas','US',36.084,-115.1537],
   ['TSA','Taipei','TW',25.0697,121.552],['KHH','Kaohsiung','TW',22.5771,120.350],['NRT','Tokyo','JP',35.772,140.393],['HND','Tokyo','JP',35.5494,139.7798],['KIX','Osaka','JP',34.4347,135.244]
  ];
  const locations={...airports,...Object.fromEntries(extra.map(([code,city,country,lat,lon])=>[code,{code,city,country,lat,lon}]))};
  // A connected fictional journey, including repeat flights in the opposite
  // direction. Never teleport between airports just to manufacture a fixture.
  const walk=['TPE','SFO','OAK','SJC','SMF','LAX','BUR','LGB','SNA','ONT','SAN','PHX','LAS','DFW','DAL','AUS','SAT','HOU','IAH','SFO','TPE','TSA','KHH','KIX','HND','NRT','TPE'];
  const legs=walk.length-1;
  const records=Array.from({length:60},(_,i)=>{
   const round=Math.floor(i/legs),offset=i%legs,reverse=round%2===1;
   const from=reverse?walk[legs-offset]:walk[offset],to=reverse?walk[legs-offset-1]:walk[offset+1];
   return {from,to,number:'DQ'+(201+i),delay:[0,22,85,null,0,42][i%6]};
  });
  return {locations,records};
 }

// Fixed geographic bearing for chase, transfer and overview. World X is east,
// negative Z is north. Keep the camera due south of its focus (or directly
// overhead) so projected meridians cannot roll when an aircraft turns.
export function northUpCamera(anchor,frame,overview=0,extraHeight=0,openingHeight=0){
 const mix=Math.max(0,Math.min(1,overview)),blend=(a,b)=>a+(b-a)*mix;
 const [x,z]=anchor;
 const centerZ=-frame.centerLat,centerX=frame.centerLon;
 const focusX=blend(x,centerX);
 return {
  position:[focusX,blend(12+extraHeight+openingHeight,frame.altitude),blend(z+14+extraHeight*.28,centerZ)],
  target:[focusX,0,blend(z-2.3,centerZ)],
  up:[0,0,-1]
 };
}

/** Regional framing supplies the zoom range; the camera follows the
 * aircraft continuously rather than holding a static route-wide shot. */
export function regionalFrames(routes,options){
 return routes.map(route=>overviewFrame([route],options));
}
// Constant cruising speed with short acceleration/deceleration ramps.
// Both renderers and the camera sample exactly the same flight progress.
export function flightProgress(local){
 const x=Math.max(0,Math.min(1,local)),a=.18;
 if(x<a)return x*x/(2*a*(1-a));
 if(x>1-a)return 1-(1-x)*(1-x)/(2*a*(1-a));
 return (x-a/2)/(1-a);
}
function trackingFrame(route,frame,local){
 const p=flightProgress(local),points=route.points,n=p*(points.length-1),i=Math.min(points.length-2,Math.floor(n)),u=n-i;
 const a=points[i],b=points[i+1],lon=a[0]+(b[0]-a[0])*u,lat=a[1]+(b[1]-a[1])*u;
 // A long flight cruises wider; short hops keep a more intimate map.
 // Ease back in toward the destination before the next leg.
 const close=Math.min(frame.altitude,Math.max(12,Math.min(38,frame.altitude*.58)));
 const cruise=Math.max(close,Math.min(100,frame.altitude*.85));
 const altitude=close+(cruise-close)*Math.sin(Math.PI*p)**2;
 const clamp=(v,m)=>Math.max(-m,Math.min(m,v));
 // Keep the aircraft just off center towards the departure/arrival side,
 // so it visibly travels across the screen as the map pans underneath it.
 const centerLon=lon+clamp((frame.centerLon-lon)*.22,altitude*.045);
 const centerLat=lat+clamp((frame.centerLat-lat)*.22,altitude*.075);
 return {centerLon,centerLat,altitude};
}
export function regionalCamera(timeline,time,frames,network,maxTilt=24){
 const state=montageState(timeline,time);
 if(!state)return null;
 const ease=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)};
 const mix=(a,b,t)=>t<=0?a:t>=1?b:({
  centerLon:a.centerLon+(b.centerLon-a.centerLon)*t,
  centerLat:a.centerLat+(b.centerLat-a.centerLat)*t,
  altitude:a.altitude+(b.altitude-a.altitude)*t
 });
 const at=(i,local)=>trackingFrame(timeline.segments[i].route,frames[i],local);
 let frame=at(state.index,state.local);
 if(state.index===0&&time<state.segment.start)frame=mix(network,at(0,0),ease(time/state.segment.start));
 else if(state.transferring&&state.index>0)frame=mix(at(state.index-1,1),at(state.index,0),ease(state.transferProgress));
 else if(time>=timeline.overviewStart)frame=mix(at(state.index,1),network,ease((time-timeline.overviewStart)/Math.max(.01,timeline.duration-.55-timeline.overviewStart)));
 // Ease into a shallow oblique view from the south, keeping geographic
 // north at the top. The final network returns to an exact overhead view.
 const opening=ease(time/Math.max(.01,timeline.segments[0].start));
 const closing=1-ease((time-timeline.overviewStart)/Math.max(.01,timeline.duration-.55-timeline.overviewStart));
 const tilt=Math.max(0,Math.min(35,maxTilt))*Math.PI/180*opening*closing;
 const x=frame.centerLon,z=-frame.centerLat;
 return {position:[x,frame.altitude*Math.cos(tilt),z+frame.altitude*Math.sin(tilt)],target:[x,0,z],up:[0,0,-1]};
}

// A fixed offset from each projected airport pin. Never clamp a label to
// the viewport or search alternate offsets per frame: that makes it slide
// independently of its airport. Cull lower-priority overlaps instead.
export function anchoredAirportLabels(points,{left=12,right=708,top=250,bottom=940,scale=1}={}){
 const placed=[];
 const sorted=[...points].sort((a,b)=>(b.priority||0)-(a.priority||0)||(b.visits||0)-(a.visits||0)||a.code.localeCompare(b.code));
 for(const p of sorted){
  const w=(16+p.code.length*10)*scale,h=25*scale,x=p.x+16*scale,y=p.y-31*scale;
  if(x<left||x+w>right||y<top||y+h>bottom)continue;
  if(placed.some(b=>x<b.x+b.w+4*scale&&x+w+4*scale>b.x&&y<b.y+b.h+4*scale&&y+h+4*scale>b.y))continue;
  // Avoid covering a neighboring airport's dot.
  if(sorted.some(other=>other!==p&&other.x>x-4*scale&&other.x<x+w+4*scale&&other.y>y-4*scale&&other.y<y+h+4*scale))continue;
  placed.push({code:p.code,x,y,w,h,pinX:p.x,pinY:p.y});
 }
 return placed;
}
