import * as THREE from 'three';
import geography from './globe-geography50.json';
import {GLOBE_RADIUS,globeUnit} from './recapGlobe.js';

const R=GLOBE_RADIUS,rad=Math.PI/180;
const palette={ocean:'#e6d9ef',land:'#faf9f6',coast:'#bcb1c2',border:'#c9bfce'};
// Subdivide geographic triangles so even large continent interiors hug the
// sphere instead of forming chords below its surface. The source polygons
// are already split at the international date line.
const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const span=(a,b)=>Math.hypot((a[0]-b[0])*Math.cos((a[1]+b[1])*.5*rad),a[1]-b[1]);
const append=(out,p,height)=>{const v=globeUnit(p[0],p[1]);out.push(v[0]*(R+height),v[1]*(R+height),v[2]*(R+height))};
function emitTriangle(out,a,b,c){
 const ab=span(a,b),bc=span(b,c),ca=span(c,a),longest=Math.max(ab,bc,ca);
 // Keep all land chords safely outside the ocean sphere, even at overview distance.
 if(longest<=2.4){append(out,a,.24);append(out,b,.24);append(out,c,.24);return}
 // Split along the longest geographic edge; convergence follows from
 // halving that edge in the longitude/latitude coordinate chart.
 if(ab>=bc&&ab>=ca){const m=mid(a,b);emitTriangle(out,a,m,c);emitTriangle(out,m,b,c)}
 else if(bc>=ca){const m=mid(b,c);emitTriangle(out,a,b,m);emitTriangle(out,a,m,c)}
 else {const m=mid(c,a);emitTriangle(out,a,b,m);emitTriangle(out,m,b,c)}
}
function geometryFrom(vertices){
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));return geo;
}
function landMesh(){
 const vertices=[];
 for(const polygon of geography.land){
  const rings=polygon.map(r=>r.map(p=>new THREE.Vector2(p[0],p[1])));
  const outer=rings[0],holes=rings.slice(1);
  const faces=THREE.ShapeUtils.triangulateShape(outer,holes),points=[...outer,...holes.flat()].map(p=>[p.x,p.y]);
  for(const [a,b,c] of faces)emitTriangle(vertices,points[a],points[b],points[c]);
 }
 const mesh=new THREE.Mesh(geometryFrom(vertices),new THREE.MeshBasicMaterial({color:palette.land,side:THREE.DoubleSide,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
 return mesh;
}
function boundaryMesh(rings,color,height,opacity){
 const vertices=[];
 for(const ring of rings)for(let i=1;i<ring.length;i++){
  const a=ring[i-1],b=ring[i];
  // Do not stroke artificial dateline seams or the bottom polar closure.
  if((Math.abs(a[0])>=179.999&&Math.abs(b[0])>=179.999)||(a[1]<-89.9&&b[1]<-89.9))continue;
  const count=Math.max(1,Math.ceil(span(a,b)/1.4));
  for(let k=0;k<count;k++){
   const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
   append(vertices,at(k/count),height);append(vertices,at((k+1)/count),height);
  }
 }
 return new THREE.LineSegments(geometryFrom(vertices),new THREE.LineBasicMaterial({color,toneMapped:false,transparent:opacity<1,opacity,depthWrite:false}));
}
export function addGlobeGeography(scene){
 const ocean=new THREE.Mesh(new THREE.SphereGeometry(R,192,128),new THREE.MeshBasicMaterial({color:palette.ocean,toneMapped:false}));scene.add(ocean);
 scene.add(landMesh());
 scene.add(boundaryMesh(geography.land.flat(),palette.coast,.34,.98));
 scene.add(boundaryMesh(geography.borders,palette.border,.36,.94));
}
