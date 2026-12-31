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
 // A compact top-facing wordmark stays visible in the north-up camera.
 // Its size is deliberately small relative to the original fuselage.
 const wordmark=artwork(512,128,(c,w,h)=>{
  c.fillStyle='#a1699f';c.textAlign='center';c.textBaseline='middle';c.font='bold 69px system-ui, sans-serif';c.fillText('DELAY QUEEN',w/2,h/2,w-16);
 });
 const mark=new THREE.Mesh(new THREE.PlaneGeometry(6.1,1.1),new THREE.MeshBasicMaterial({map:wordmark,transparent:true,depthWrite:false,toneMapped:false}));
 mark.position.set(0,5.98,7.2);mark.rotation.x=-Math.PI/2;mark.rotateZ(Math.PI/2);mark.renderOrder=7;model.add(mark);
}
