import * as THREE from 'three';

// Paint the original airliner, preserving its windows, panel geometry and lights.
// All artwork is made locally, without another asset request.
function artwork(w,h,draw){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');draw(ctx,w,h);
 const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;return texture;
}
function crownQ(c,x,y,size){
 c.save();c.translate(x,y);c.scale(size,size);c.strokeStyle='#fffafc';c.fillStyle='#fffafc';c.lineWidth=.095;c.lineCap='round';c.lineJoin='round';
 c.beginPath();c.arc(0,.08,.32,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(.14,.25);c.lineTo(.34,.43);c.stroke();
 c.beginPath();c.moveTo(-.29,-.38);c.lineTo(-.34,-.58);c.lineTo(-.12,-.48);c.lineTo(0,-.67);c.lineTo(.12,-.48);c.lineTo(.34,-.58);c.lineTo(.29,-.38);c.closePath();c.fill();c.restore();
}
export async function applyDelayQueenLivery(model){
 // Use the app's existing logo, not a tiny approximation on the aircraft.
 let logo=null;try{logo=await new THREE.ImageLoader().loadAsync('/branding/logo-mark.png')}catch{/* original crown artwork is the offline/error fallback */}
 model.updateMatrixWorld(true);
 const finTexture=artwork(512,512,(c,w,h)=>{
  const g=c.createLinearGradient(0,h,w,0);g.addColorStop(0,'#d77ca7');g.addColorStop(1,'#a48acb');c.fillStyle=g;c.fillRect(0,0,w,h);
  if(logo){c.fillStyle='#fffafc';c.beginPath();c.arc(w*.51,h*.39,w*.255,0,Math.PI*2);c.fill();c.drawImage(logo,w*.29,h*.17,w*.44,h*.44)}
  else crownQ(c,w*.51,h*.39,w*.36);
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
 // Project artwork onto the real upper surfaces rather than floating a
 // tiny flat wordmark at a guessed height. Raycast each grid vertex onto
 // the original model, clipping triangles that fall outside the airframe.
 function topDecal(target,texture,cx,cz,dx,dz,alongZ=false){
  if(!target){texture.dispose();return}
  const nx=alongZ?8:16,nz=alongZ?32:16,vertices=[],uvs=[],hits=[];
  const ray=new THREE.Raycaster(),origin=new THREE.Vector3(),down=new THREE.Vector3(0,-1,0);
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
   const u=i/nx,v=j/nz;
   origin.set(cx+(u-.5)*dx,30,cz+(v-.5)*dz);
   ray.set(origin,down);const hit=ray.intersectObject(target,true)[0];
   hits.push(hit?{p:model.worldToLocal(hit.point.clone().add(new THREE.Vector3(0,.065,0))),u:alongZ?v:u,v:alongZ?1-u:v}:null);
  }
  const emit=(a,b,c)=>{if(!a||!b||!c)return;for(const q of [a,b,c]){vertices.push(q.p.x,q.p.y,q.p.z);uvs.push(q.u,q.v)}};
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   const k=j*(nx+1)+i,a=hits[k],b=hits[k+1],c=hits[k+nx+1],d=hits[k+nx+2];emit(a,c,b);emit(b,c,d);
  }
  if(!vertices.length){texture.dispose();return}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  const material=new THREE.MeshBasicMaterial({map:texture,alphaTest:.12,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,toneMapped:false});
  const mesh=new THREE.Mesh(geometry,material);mesh.renderOrder=8;model.add(mesh);
 }
 const wordmark=artwork(1024,192,(c,w,h)=>{
  c.fillStyle='#6c3d69';c.textAlign='center';c.textBaseline='middle';c.font='900 132px system-ui, sans-serif';c.fillText('DELAY QUEEN',w/2,h/2,w-24);
 });
 topDecal(model.getObjectByName('fuselage'),wordmark,0,5.8,2.7,14.3,true);
 const wingLogo=artwork(512,512,(c,w,h)=>{
  c.fillStyle='#fffafc';c.beginPath();c.arc(w/2,h/2,w*.46,0,Math.PI*2);c.fill();
  if(logo)c.drawImage(logo,w*.08,h*.08,w*.84,h*.84);
  else {c.fillStyle='#a1699f';c.beginPath();c.arc(w/2,h/2,w*.42,0,Math.PI*2);c.fill();crownQ(c,w/2,h*.54,w*.52)}
 });
 // On the broad upper wing, the actual icon remains readable even when
 // the vertical fin is nearly edge-on to the globe's overhead camera.
 topDecal(model.getObjectByName('wing_L'),wingLogo,7.2,-.7,4.7,4.7);
}
