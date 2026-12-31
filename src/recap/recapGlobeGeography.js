import * as THREE from 'three';
import {EARTH_RADIUS,globePoint} from './recapGlobe.js';
import land from './globe-land50.json';
import boundaries from './globe-borders50.json';

// Preserve full 1:50m geographic detail on the sphere, without a raster
// atlas. Subdivide long interior triangle edges to follow Earth's curvature.
// All coordinates in the source are split at the antimeridian.
const MAX_EDGE=3;
const LAND_HEIGHT=.075,COAST_HEIGHT=.12,BORDER_HEIGHT=.105;
const squaredDistance=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
export function sphericalTriangle(a,b,c,emit,maxEdge=MAX_EDGE){
 const ab=squaredDistance(a,b),bc=squaredDistance(b,c),ca=squaredDistance(c,a);
 if(Math.max(ab,bc,ca)<=maxEdge*maxEdge){emit(a,b,c);return}
 if(ab>=bc&&ab>=ca){const m=midpoint(a,b);sphericalTriangle(a,m,c,emit,maxEdge);sphericalTriangle(m,b,c,emit,maxEdge)}
 else if(bc>=ca){const m=midpoint(b,c);sphericalTriangle(a,b,m,emit,maxEdge);sphericalTriangle(a,m,c,emit,maxEdge)}
 else{const m=midpoint(c,a);sphericalTriangle(a,b,m,emit,maxEdge);sphericalTriangle(m,b,c,emit,maxEdge)}
}
function appendPoint(out,p,height){const v=globePoint(p[0],p[1],height);out.push(v.x,v.y,v.z)}
function appendLine(out,ring,height,coast=false){
 for(let i=1;i<ring.length;i++){
  const a=ring[i-1],b=ring[i];
  if(Math.abs(a[0]-b[0])>180)continue;
  // The data's date-line cut and polar closing edge aren't coastlines.
  if(coast&&((Math.abs(a[0])>=179.9999&&Math.abs(b[0])>=179.9999&&Math.sign(a[0])===Math.sign(b[0]))||(a[1]<-89.99&&b[1]<-89.99)))continue;
  const n=Math.max(1,Math.ceil(Math.sqrt(squaredDistance(a,b))/MAX_EDGE));
  for(let j=0;j<n;j++){
   for(const t of [j/n,(j+1)/n])appendPoint(out,[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],height);
  }
 }
}
let cached;
export function globeVectorBuffers(){
 if(cached)return cached;
 const triangles=[],coasts=[],borders=[];
 for(const shape of land){
  if(!shape.length||shape[0].length<4)continue;
  const rings=shape.map(r=>r.map(([x,y])=>new THREE.Vector2(x,y)));
  const contour=rings[0],holes=rings.slice(1);
  const faces=THREE.ShapeUtils.triangulateShape(contour,holes),points=[...contour,...holes.flat()].map(v=>[v.x,v.y]);
  for(const [a,b,c] of faces)sphericalTriangle(points[a],points[b],points[c],(x,y,z)=>{appendPoint(triangles,x,LAND_HEIGHT);appendPoint(triangles,y,LAND_HEIGHT);appendPoint(triangles,z,LAND_HEIGHT)});
  for(const ring of shape)appendLine(coasts,ring,COAST_HEIGHT,true);
 }
 for(const ring of boundaries)appendLine(borders,ring,BORDER_HEIGHT);
 cached={land:new Float32Array(triangles),coasts:new Float32Array(coasts),borders:new Float32Array(borders)};
 return cached;
}
// Use actual camera distance so pinch zoom restores close-up detail.
export function globeCoastOpacity(cameraDistance){
 const t=Math.max(0,Math.min(1,(cameraDistance/EARTH_RADIUS-1.35)/(2.6-1.35)));
 return .58*(1-t*t*(3-2*t));
}
// Improve distant depth precision between elevated land and the ocean.
export function globeNearPlane(cameraDistance){
 return Math.max(.05,(cameraDistance-EARTH_RADIUS)*.08);
}
export function createGlobeGeography(palette){
 const group=new THREE.Group(),buffers=globeVectorBuffers();
 function geometry(values){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(values,3));return g}
 const landMesh=new THREE.Mesh(geometry(buffers.land),new THREE.MeshBasicMaterial({color:palette.land,side:THREE.DoubleSide,toneMapped:false}));landMesh.renderOrder=-19;group.add(landMesh);
 // No country-border strokes: the flight paths are the visual priority.
 const coastLines=new THREE.LineSegments(geometry(buffers.coasts),new THREE.LineBasicMaterial({color:palette.coast,transparent:true,opacity:.58,toneMapped:false,depthWrite:false}));
 coastLines.renderOrder=-18;group.add(coastLines);
 return {group,coastLines};
}
