import * as THREE from 'three';
import {DecalGeometry} from 'three/addons/geometries/DecalGeometry.js';

// Paint the original airliner, preserving its windows, panel geometry and lights.
// All artwork is made locally, without another asset request.
function artwork(w,h,draw){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');draw(ctx,w,h);
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
function crownQ(c,x,y,size,ink='#fffafc',crown=ink){
 c.save();c.translate(x,y);c.scale(size,size);c.strokeStyle=ink;c.fillStyle=ink;c.lineWidth=.095;c.lineCap='round';c.lineJoin='round';
 c.beginPath();c.arc(0,.08,.32,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(.14,.25);c.lineTo(.34,.43);c.stroke();
 c.fillStyle=crown;c.beginPath();c.moveTo(-.29,-.38);c.lineTo(-.34,-.58);c.lineTo(-.12,-.48);c.lineTo(0,-.67);c.lineTo(.12,-.48);c.lineTo(.34,-.58);c.lineTo(.29,-.38);c.closePath();c.fill();c.restore();
}
// Project onto the painted upper skin, not a floating plane. The GLB's
// nose is +Z and up is +Y; use the actual fuselage bounds for sizing.
export function addUpperFuselageLogo(model,material){
 const body=model.getObjectByName('fuselage');
 if(!body)return [];
 model.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(body),size=bounds.getSize(new THREE.Vector3());
 if(!(size.x>0&&size.y>0&&size.z>0))return [];
 const center=bounds.getCenter(new THREE.Vector3());
 center.y=bounds.max.y-size.y*.20;
 center.z+=size.z*.12;
 const orientation=new THREE.Euler(-Math.PI/2,0,Math.PI);
 const dimensions=new THREE.Vector3(size.x*.96,size.x*1.20,size.y*.60);
 const inverse=model.matrixWorld.clone().invert(),decals=[];
 body.traverse(o=>{
  if(!o.isMesh||!o.geometry.getAttribute('position'))return;
  const materials=Array.isArray(o.material)?o.material:[o.material];
  if(!materials.every(m=>/^paint_white/.test(m.name)))return;
  const geometry=new DecalGeometry(o,center,orientation,dimensions);
  if(!geometry.getAttribute('position').count){geometry.dispose();return}
  geometry.applyMatrix4(inverse);
  const decal=new THREE.Mesh(geometry,material);decal.name='delay-queen-top-logo';
  decal.renderOrder=7;decal.frustumCulled=false;decals.push(decal);
 });
 for(const decal of decals)model.add(decal);
 return decals;
}
export function applyDelayQueenLivery(model){
 model.updateMatrixWorld(true);
 const finTexture=artwork(512,512,(c,w,h)=>{
  const g=c.createLinearGradient(0,h,w,0);g.addColorStop(0,'#d77ca7');g.addColorStop(1,'#a48acb');c.fillStyle=g;c.fillRect(0,0,w,h);
  crownQ(c,w*.51,h*.39, w*.36);
 });
 const touched=new Set();
 model.traverse(o=>{
  if(!o.isMesh)return;
  for(const m of Array.isArray(o.material)?o.material:[o.material]){
   if(touched.has(m))continue;touched.add(m);
   if(!m.isMeshStandardMaterial)continue;
   const name=m.name;
   if(/^paint_white/.test(name)){m.color.set('#fff8fc');m.roughness=.34;m.metalness=.07}
   else if(/^paint_belly/.test(name)){m.color.set('#ded6e8');m.roughness=.43;m.metalness=.08}
   else if(/^paint_stripe/.test(name)){m.color.set('#df91b5');m.map=null;m.roughness=.32;m.metalness=.06}
   else if(name==='paint_wing'){m.color.set('#e7e0ef');m.roughness=.42;m.metalness=.08}
   else if(name==='bare_metal'){m.color.set('#e6a2c3');m.roughness=.32;m.metalness=.24}
  }
 });
 const fin=model.getObjectByName('fin');
 if(fin){
  fin.traverse(o=>{
   if(!o.isMesh)return;
   const geo=o.geometry,positions=geo.getAttribute('position');if(!positions)return;
   let minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity;
   for(let i=0;i<positions.count;i++){minY=Math.min(minY,positions.getY(i));maxY=Math.max(maxY,positions.getY(i));minZ=Math.min(minZ,positions.getZ(i));maxZ=Math.max(maxZ,positions.getZ(i))}
   if(!(maxY>minY&&maxZ>minZ))return;
   const uv=[];
   for(let i=0;i<positions.count;i++){const u=(positions.getZ(i)-minZ)/(maxZ-minZ),v=(positions.getY(i)-minY)/(maxY-minY);uv.push(positions.getX(i)<0?1-u:u,v)}
   geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
   const paint=m=>{const copy=m.clone();copy.map=finTexture;copy.color.set('#ffffff');copy.roughnessMap=null;copy.metalnessMap=null;copy.normalMap=null;copy.aoMap=null;copy.metalness=.05;copy.roughness=.36;return copy};
   o.material=Array.isArray(o.material)?o.material.map(paint):paint(o.material);
  });
 }
 // Lavender wing tips blend into pearl paint, independently of model UVs.
 for(const name of ['wing_L','wing_R','aileron_L_mesh','aileron_R_mesh']){
  model.getObjectByName(name)?.traverse(o=>{
   if(!o.isMesh)return;
   const p=o.geometry.getAttribute('position');if(!p)return;
   const v=new THREE.Vector3(),white=new THREE.Color('#ffffff'),lavender=new THREE.Color('#b49cdd'),col=new THREE.Color(),rgb=[];
   for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);o.localToWorld(v);const mix=THREE.MathUtils.smoothstep(Math.abs(v.x),13.5,16.9);col.copy(white).lerp(lavender,mix);rgb.push(col.r,col.g,col.b)}
   o.geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
   const paint=m=>{const copy=m.clone();copy.vertexColors=true;return copy};o.material=Array.isArray(o.material)?o.material.map(paint):paint(o.material);
  });
 }
 // High-contrast crowned Q, enlarged across the upper fuselage. The
 // existing tail crown and lavender wing paint remain unchanged.
 const logo=artwork(512,640,(c,w,h)=>crownQ(c,w*.48,h*.58,w*1.04,'#75466f','#e5af58'));
 logo.anisotropy=4;
 const material=new THREE.MeshBasicMaterial({map:logo,transparent:true,alphaTest:.04,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
 if(!addUpperFuselageLogo(model,material).length){logo.dispose();material.dispose()}

}
