import * as THREE from 'three';

// Scale in the original map's degree-like world units, so existing zoom
// ranges and line/aircraft sizes remain meaningful on the curved surface.
export const EARTH_RADIUS=180/Math.PI;
const RAD=Math.PI/180;
export function globePoint(lon,lat,height=0){
 const a=lon*RAD,b=lat*RAD,r=EARTH_RADIUS+height;
 return new THREE.Vector3(r*Math.cos(b)*Math.cos(a),r*Math.sin(b),-r*Math.cos(b)*Math.sin(a));
}
export function northAt(normal){
 const north=new THREE.Vector3(0,1,0).addScaledVector(normal,-normal.y);
 return north.lengthSq()>1e-12?north.normalize():new THREE.Vector3(normal.y>0?-1:1,0,0);
}
export function globeVisible(point,cameraPosition){
 const normal=point.clone().normalize();
 return normal.dot(cameraPosition)>EARTH_RADIUS;
}
export function overviewGlobeFit(routes,frame,width=720,height=1280,fov=39){
 const points=routes.flatMap(route=>route.points.map(([lon,lat])=>globePoint(lon,lat).normalize()));
 const center=globePoint(frame.centerLon,frame.centerLat).normalize();
 const mean=points.reduce((v,p)=>v.add(p),new THREE.Vector3());
 const candidates=[center,...(mean.lengthSq()>1e-10?[mean.normalize()]:[])];
 const score=v=>points.reduce((min,p)=>Math.min(min,v.dot(p)),1);
 let best=candidates.reduce((a,b)=>score(a)>=score(b)?a:b);
 // Improve the worst covered point rather than weighting repeated routes.
 for(let i=0;i<24;i++){
  const far=points.reduce((a,b)=>best.dot(a)<=best.dot(b)?a:b,points[0]??best);
  const next=best.clone().lerp(far,.12).normalize();
  if(score(next)>score(best))best=next;
 }
 const tan=Math.tan(fov*RAD/2)*width/height;
 const distance=EARTH_RADIUS*Math.sqrt(1+1/(tan*.88)**2);
 const minDot=score(best);
 return {center:best,distance,dual:minDot<EARTH_RADIUS/distance+.025,local:score(center)>Math.cos(18*RAD)};
}
// Convert the north-up regional camera into a spherical camera. Opening and
// broad annual views pull back to show the whole globe, with no flat morph.
export function sphericalCamera(pose,fit,wide=0){
 const amount=Math.max(0,Math.min(1,wide));
 const from=globePoint(pose.target[0],-pose.target[2]).normalize();
 const turn=new THREE.Quaternion().setFromUnitVectors(from,fit.center);
 const normal=from.clone().applyQuaternion(new THREE.Quaternion().slerp(turn,amount)).normalize();
 const north=northAt(normal);
 const vertical=pose.position[1],south=pose.position[2]-pose.target[2];
 const altitude=Math.hypot(vertical,south),tilt=Math.atan2(south,vertical)*(1-amount);
 const radius=THREE.MathUtils.lerp(EARTH_RADIUS,0,amount);
 const distance=THREE.MathUtils.lerp(altitude,fit.distance,amount);
 const target=normal.clone().multiplyScalar(radius);
 const position=target.clone().addScaledVector(normal,distance*Math.cos(tilt)).addScaledVector(north,-distance*Math.sin(tilt));
 return {position,target,up:north};
}

// Interactive camera is a separate, playback-only state. The animation and
// file export never consult it unless a viewer explicitly moves the globe.
const limit=(value,min,max)=>Math.max(min,Math.min(max,value));
export function orbitFromCamera(position){
 const n=position.clone().normalize();
 return {lon:Math.atan2(-n.z,n.x)/RAD,lat:Math.asin(limit(n.y,-1,1))/RAD,altitude:Math.max(3,position.length()-EARTH_RADIUS)};
}
export function orbitGlobe(state,dx=0,dy=0,zoom=1){
 if(![dx,dy,zoom].every(Number.isFinite)||zoom<=0)return state;
 const sensitivity=2*state.altitude*Math.tan(39*RAD/2)/1280;
 const latitude=limit(state.lat+dy*sensitivity,-89.5,89.5);
 const longitude=state.lon-dx*sensitivity/Math.max(.25,Math.cos(state.lat*RAD));
 return {lon:((longitude+180)%360+360)%360-180,lat:latitude,altitude:limit(state.altitude/zoom,3,400)};
}
export function globeOrbitCamera(state){
 const position=globePoint(state.lon,state.lat,state.altitude);
 return {position,target:new THREE.Vector3(),up:northAt(position.clone().normalize())};
}
