// Globe experiment: all geometry, camera paths and textures are generated locally.
export const GLOBE_RADIUS=100;
const rad=Math.PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const globeUnit=(lon,lat)=>[Math.cos(lat*rad)*Math.cos(lon*rad),Math.sin(lat*rad),-Math.cos(lat*rad)*Math.sin(lon*rad)];
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const unit=a=>{const n=Math.hypot(...a);return n>1e-10?a.map(x=>x/n):[1,0,0]};
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const ease=x=>{const t=clamp(x,0,1);return t*t*(3-2*t)};
export function sphereMix(a,b,t){
 if(t<=0)return [...a];if(t>=1)return [...b];
 const cos=clamp(dot(a,b),-1,1),theta=Math.acos(cos);
 if(theta<1e-6)return unit(mix(a,b,t));
 let axis=b.map((v,i)=>v-a[i]*cos);
 if(Math.hypot(...axis)<1e-8){const seed=Math.abs(a[1])<.9?[0,1,0]:[1,0,0],d=dot(a,seed);axis=seed.map((v,i)=>v-d*a[i])}
 axis=unit(axis);return unit(a.map((v,i)=>v*Math.cos(theta*t)+axis[i]*Math.sin(theta*t)));
}
export function globeRoutePoint(route,t){
 const n=clamp(t,0,1)*(route.points.length-1),i=Math.min(route.points.length-2,Math.floor(n));
 return sphereMix(globeUnit(...route.points[i]),globeUnit(...route.points[i+1]),n-i);
}
// Choose a hemisphere with the greatest visible airport coverage; never imply
// that airports on the far side of the planet can be seen through the Earth.
export function globeOverview(routes){
 const airports=new Map();
 for(const r of routes){airports.set(r.from,globeUnit(...r.points[0]));airports.set(r.to,globeUnit(...r.points.at(-1)))}
 const values=[...airports.values()],sum=unit(values.reduce((s,p)=>s.map((v,i)=>v+p[i]),[0,0,0]));
 const candidates=[sum,...values];
 return candidates.reduce((best,c)=>{const score=p=>values.reduce((s,v)=>s+(dot(p,v)>.2?1:0)+Math.max(0,dot(p,v))*.01,0);return score(c)>score(best)?c:best},sum);
}
export function visibleOnGlobe(normal,camera,radius=GLOBE_RADIUS){
 return dot(normal,camera)>radius+.12;
}
export function globeCamera(timeline,state,time,overview,progress){
 const R=GLOBE_RADIUS,{segment,index,transferring,transferProgress}=state;
 const point=globeRoutePoint(segment.route,progress),close=R*(segment.route.distance>6000?1.78:1.28),cruise=R*(segment.route.distance>6000?2.65:1.62);
 const distance=close+(cruise-close)*Math.sin(Math.PI*progress)**2;
 const leg=(s,t)=>({normal:globeRoutePoint(s.route,t),distance:R*(s.route.distance>6000?1.78:1.28),wide:0});
 const wide={normal:overview,distance:R*5.65,wide:1};
 const blend=(a,b,t)=>({normal:sphereMix(a.normal,b.normal,t),distance:a.distance+(b.distance-a.distance)*t,wide:a.wide+(b.wide-a.wide)*t});
 let frame={normal:point,distance,wide:0};
 if(index===0&&time<segment.start)frame=blend(wide,leg(segment,0),ease(time/Math.max(.01,segment.start)));
 else if(transferring&&index>0)frame=blend(leg(timeline.segments[index-1],1),leg(segment,0),ease(transferProgress));
 else if(time>=timeline.overviewStart)frame=blend(leg(segment,1),wide,ease((time-timeline.overviewStart)/Math.max(.01,timeline.duration-.55-timeline.overviewStart)));
 const [x,y,z]=frame.normal,lat=Math.asin(clamp(y,-1,1))/rad,lon=Math.atan2(-z,x)/rad;
 // Slight southward camera offset reveals the fuselage and curved horizon,
 // while the camera looks toward the actual ground location.
 const tilt=8*(1-frame.wide),offset=globeUnit(lon,clamp(lat-tilt,-89.8,89.8));
 return {position:offset.map(v=>v*frame.distance),target:frame.normal.map(v=>v*R*(1-frame.wide)),up:[0,1,0]};
}
