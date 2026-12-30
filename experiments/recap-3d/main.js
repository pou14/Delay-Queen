import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import land from '../../src/recap/natural-earth-land.json';
import boundaries from './boundaries.json';
import {statusColors} from '../../src/status-colors';

// Standalone fictional visual study; no data from the user's diary is accessed.
const R=10, W=720, H=1280, DURATION=14;
const ORIGIN={code:'TPE',city:'Taoyuan',lat:25.0777,lon:121.233002};
const DEST={code:'SFO',city:'San Francisco',lat:37.619806,lon:-122.374821};
const output=document.querySelector('#film'), seek=document.querySelector('#seek');
const play=document.querySelector('#play'), record=document.querySelector('#record'), status=document.querySelector('#status');
const ctx=output.getContext('2d',{alpha:false});
let scene,renderer,camera,earth,plane,trail,overviewTrail,landTexture,ktxLoader,animation=0,recorder=null;
let elapsed=0,last=0,playing=true,disposed=false;
const lerp=THREE.MathUtils.lerp, clamp=THREE.MathUtils.clamp;
function ease(a,b,x){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
function normal(lat,lon){const a=THREE.MathUtils.degToRad(lat),b=THREE.MathUtils.degToRad(lon);return new THREE.Vector3(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b))}
const start=normal(ORIGIN.lat,ORIGIN.lon), end=normal(DEST.lat,DEST.lon), omega=Math.acos(clamp(start.dot(end),-1,1));
const mid=start.clone().multiplyScalar(Math.sin(omega/2)/Math.sin(omega)).add(end.clone().multiplyScalar(Math.sin(omega/2)/Math.sin(omega))).normalize();
function point(u,altitude=0){u=clamp(u,0,1);return start.clone().multiplyScalar(Math.sin((1-u)*omega)/Math.sin(omega)).add(end.clone().multiplyScalar(Math.sin(u*omega)/Math.sin(omega))).normalize().multiplyScalar(R+altitude)}
function createMapTexture(){
 const c=document.createElement('canvas');c.width=4096;c.height=2048;const g=c.getContext('2d');g.fillStyle='#c9e0e5';g.fillRect(0,0,c.width,c.height);
 const xy=([lon,lat])=>[(lon+180)/360*c.width,(90-lat)/180*c.height];
 g.fillStyle='#f7f6f1';g.strokeStyle='#aebebf';g.lineWidth=3.2;
 for(const ring of land){if(ring.length<3)continue;g.beginPath();ring.forEach((p,i)=>{const [x,y]=xy(p);if(i===0)g.moveTo(x,y);else g.lineTo(x,y)});g.closePath();g.fill();g.stroke()}
 g.strokeStyle='#aba5ad';g.globalAlpha=.78;g.lineWidth=2.2;
 for(const ring of boundaries){g.beginPath();ring.forEach((p,i)=>{const [x,y]=xy(p);if(i===0)g.moveTo(x,y);else g.lineTo(x,y)});g.stroke()}g.globalAlpha=1;
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return texture;
}
function marker(lat,lon){const m=new THREE.Mesh(new THREE.SphereGeometry(.025,16,12),new THREE.MeshStandardMaterial({color:'#ba648d',roughness:.5}));m.position.copy(normal(lat,lon).multiplyScalar(R+.05));scene.add(m);return m}
const markers=[];
async function init(){
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});renderer.setPixelRatio(1);renderer.setSize(W,H,false);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
 renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();playing=false;status.textContent='WebGL context lost. Reload to retry.'});
 scene=new THREE.Scene();scene.background=new THREE.Color('#ecf0ef');camera=new THREE.PerspectiveCamera(38,W/H,.015,130);camera.up.set(0,1,0);
 scene.add(new THREE.HemisphereLight(0xffffff,0xb5c4c8,1.15));const sun=new THREE.DirectionalLight(0xffffff,1.45);sun.position.set(-20,32,24);scene.add(sun);const fill=new THREE.DirectionalLight(0xe5e2f5,.45);fill.position.set(14,6,-15);scene.add(fill);
 landTexture=createMapTexture();earth=new THREE.Mesh(new THREE.SphereGeometry(R,128,96),new THREE.MeshStandardMaterial({map:landTexture,roughness:1,metalness:0}));scene.add(earth);
 const curvePoints=Array.from({length:129},(_,i)=>point(i/128,.045+Math.sin(Math.PI*i/128)*.08));const geometry=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePoints),128,.010,6,false);geometry.setDrawRange(0,0);trail=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:statusColors.delayed,emissive:statusColors.delayed,emissiveIntensity:.18,roughness:.45,transparent:true}));scene.add(trail);
 const wideGeometry=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePoints),128,.035,6,false);wideGeometry.setDrawRange(0,0);overviewTrail=new THREE.Mesh(wideGeometry,new THREE.MeshStandardMaterial({color:statusColors.delayed,emissive:statusColors.delayed,emissiveIntensity:.15,roughness:.55,transparent:true}));scene.add(overviewTrail);
 markers.push(marker(ORIGIN.lat,ORIGIN.lon),marker(DEST.lat,DEST.lon));
 ktxLoader=new KTX2Loader().setTranscoderPath('/recap-3d-demo/basis/').detectSupport(renderer);
 const gltf=await new GLTFLoader().setKTX2Loader(ktxLoader).setMeshoptDecoder(MeshoptDecoder).loadAsync('/recap-3d-demo/airliner.glb');plane=gltf.scene;
 plane.traverse(obj=>{if(/^gear_(main|nose)/.test(obj.name)||obj.name==='wheel_bays')obj.visible=false;if(obj.isMesh){obj.castShadow=false;obj.frustumCulled=false}});
 const bounds=new THREE.Box3().setFromObject(plane),center=bounds.getCenter(new THREE.Vector3());plane.position.sub(center);
 const anchor=new THREE.Group();anchor.add(plane);plane=anchor;plane.scale.setScalar(.0155);scene.add(plane);
 status.textContent='Ready · fictional route';render(0);animation=requestAnimationFrame(tick);
}
function projectLabel(position,code,city,alpha){
 if(alpha<=0)return;const p=position.clone().project(camera);if(p.z< -1||p.z>1)return;const direction=camera.position.clone().sub(position).normalize();if(position.clone().normalize().dot(direction)<-.05)return;
 const x=(p.x*.5+.5)*W,y=(-p.y*.5+.5)*H;if(x<25||x>W-25||y<160||y>H-170)return;
 let lx=clamp(x-38,20,W-180),ly=y-64;const projectedPlane=plane.position.clone().project(camera),px=(projectedPlane.x*.5+.5)*W,py=(-projectedPlane.y*.5+.5)*H;
 if(Math.abs(lx+80-px)<180&&Math.abs(ly+25-py)<150){lx=clamp(px+160,20,W-180);ly=clamp(py-190,120,H-230)}
 ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle='#ad8b9d';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(lx+25,ly+40);ctx.stroke();ctx.fillStyle='#fffef9ee';ctx.beginPath();ctx.roundRect(lx,ly,160,51,12);ctx.fill();ctx.fillStyle='#4b3c50';ctx.font='700 18px system-ui';ctx.fillText(code,lx+13,ly+22);ctx.fillStyle='#817783';ctx.font='500 13px system-ui';ctx.fillText(city,lx+64,ly+22,90);ctx.restore();
}
function render(time){
 if(!renderer||!plane||disposed)return;const progress=ease(1.35,10.7,time),up=point(progress).normalize();const before=point(Math.max(0,progress-.002)),after=point(Math.min(1,progress+.002));let forward=after.clone().sub(before).normalize();if(forward.lengthSq()<.5)forward=point(.999).sub(point(.997)).normalize();
 const right=new THREE.Vector3().crossVectors(up,forward).normalize();const correctedUp=new THREE.Vector3().crossVectors(forward,right).normalize();const basis=new THREE.Matrix4().makeBasis(right,correctedUp,forward);
 const flightAlt=.16+.08*Math.sin(Math.PI*progress);plane.position.copy(point(progress,flightAlt));plane.quaternion.setFromRotationMatrix(basis);
 // The bank is derived from the change in tangent, then bounded to avoid abrupt rolls.
 const future=point(Math.min(.9999,progress+.012)).sub(point(Math.max(0,progress-.002))).normalize();const bank=clamp(right.dot(future)*2.4,-.20,.20);plane.rotateZ(-bank);
 const pull=ease(10.5,13.5,time);trail.geometry.setDrawRange(0,Math.min(128,Math.floor(progress*128))*6*6);overviewTrail.geometry.setDrawRange(0,Math.min(128,Math.floor(progress*128))*6*6);markers[0].visible=time>1.0&&!(time>1.5&&progress<.12);markers[1].visible=progress>.7&&!(progress>.90&&pull<.5);markers[1].scale.setScalar(.75+.25*ease(.7,1,progress));
 const side=ease(4.2,5.6,time)*(1-ease(7.3,8.8,time));const rise=ease(7,9.7,time);
 const chase=plane.position.clone().addScaledVector(forward,-2.1).addScaledVector(up,.85+rise*.28).addScaledVector(right,.28);
 const profile=plane.position.clone().addScaledVector(forward,-.38).addScaledVector(up,.74).addScaledVector(right,2.35);
 const closePos=chase.lerp(profile,side), closeTarget=plane.position.clone().addScaledVector(forward,.02).addScaledVector(up,-.04);
 const opening=start.clone().multiplyScalar(58).addScaledVector(right,2);const enter=ease(.05,2.25,time);
 const overview=mid.clone().multiplyScalar(59).add(new THREE.Vector3(0,3,0));trail.material.opacity=1-pull;overviewTrail.material.opacity=pull;trail.visible=pull<1;overviewTrail.visible=pull>0;
 camera.position.copy(opening.lerp(closePos,enter).lerp(overview,pull));const target=new THREE.Vector3().lerp(closeTarget,enter).lerp(new THREE.Vector3(),pull);
 camera.up.set(0,1,0).lerp(up,enter*(1-pull*.95)).normalize();
 const viewQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(camera.position,target,camera.up));
 const aheadTarget=target.clone().addScaledVector(forward,.08*enter*(1-pull));const aheadQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(camera.position,aheadTarget,camera.up));camera.quaternion.copy(viewQ).slerp(aheadQ,.5);camera.updateMatrixWorld();
 renderer.render(scene,camera);ctx.drawImage(renderer.domElement,0,0,W,H);
 // Render graphic overlays in the same composed canvas recorded by MediaRecorder.
 ctx.textAlign='left';ctx.fillStyle='#574d5e';ctx.font='700 18px system-ui';ctx.fillText('DELAY QUEEN   /   FLIGHT STUDY',38,55);ctx.fillStyle='#766a78';ctx.font='600 14px system-ui';ctx.fillText('FICTIONAL ROUTE · TPE → SFO',38,80);
 const info=1-ease(11.2,12.5,time);ctx.globalAlpha=info;ctx.fillStyle='#4a4050';ctx.font='800 30px system-ui';ctx.fillText('TPE',38,H-188);ctx.globalAlpha=info*ease(.48,.85,progress);ctx.fillText('SFO',W-105,H-188);ctx.globalAlpha=info;ctx.strokeStyle='#bd9cae';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(115,H-198);ctx.lineTo(W-125,H-198);ctx.stroke();ctx.font='500 15px system-ui';ctx.fillStyle='#766b78';ctx.fillText('Taoyuan',38,H-164);ctx.textAlign='right';ctx.globalAlpha=info*ease(.48,.85,progress);ctx.fillText('San Francisco',W-38,H-164);ctx.globalAlpha=info;ctx.textAlign='left';ctx.font='600 16px system-ui';ctx.fillStyle='#a65b80';ctx.fillText('DQ 2025   ·   47 MIN DELAY',38,H-122);ctx.globalAlpha=1;
 const overviewInfo=ease(.74,1,pull);if(overviewInfo>0){ctx.save();ctx.globalAlpha=overviewInfo;ctx.fillStyle='#514555';ctx.font='800 34px system-ui';ctx.fillText('10,391 KM',38,H-175);ctx.font='600 15px system-ui';ctx.fillStyle='#867988';ctx.fillText('GREAT-CIRCLE DISTANCE · ILLUSTRATIVE',38,H-146);ctx.restore()}
 projectLabel(markers[0].position,'TPE','Taoyuan',ease(.9,1.7,time));projectLabel(markers[1].position,'SFO','San Francisco',ease(.70,.94,progress));
 ctx.fillStyle='#756a78';ctx.font='500 12px system-ui';ctx.fillText('Illustrative route and altitude · Natural Earth / OurAirports',38,H-54);
}
function tick(now){if(disposed)return;if(!last)last=now;if(playing){elapsed=Math.min(DURATION,elapsed+(now-last)/1000);if(elapsed>=DURATION){playing=false;play.textContent='Replay'}}last=now;render(elapsed);seek.value=String(elapsed);animation=requestAnimationFrame(tick)}
play.onclick=()=>{if(elapsed>=DURATION)elapsed=0;playing=!playing;play.textContent=playing?'Pause':'Play';last=0};seek.oninput=()=>{elapsed=Number(seek.value);render(elapsed)};
record.onclick=async()=>{
 if(recorder)return;const mime=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));if(!mime||!output.captureStream){status.textContent='Local video recording is unsupported in this browser.';return}
 playing=false;play.textContent='Play';record.disabled=true;const stream=output.captureStream(30),chunks=[];recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5500000});const active=recorder;
 active.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};active.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks,{type:mime.split(';')[0]});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`Delay-Queen-3D-Flight-Study.${mime.startsWith('video/mp4')?'mp4':'webm'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);recorder=null;record.disabled=false;status.textContent='Video ready · local recording'};
 let began=0;active.start(500);const frame=now=>{if(!began)began=now;const t=Math.min(DURATION,(now-began)/1000);elapsed=t;seek.value=String(t);render(t);status.textContent=`Recording ${Math.round(t/DURATION*100)}%`;if(t<DURATION&&active.state==='recording')requestAnimationFrame(frame);else if(active.state==='recording')active.stop()};requestAnimationFrame(frame);
};
window.addEventListener('pagehide',()=>{disposed=true;cancelAnimationFrame(animation);if(recorder?.state==='recording')recorder.stop();scene?.traverse(x=>{x.geometry?.dispose();if(x.material)(Array.isArray(x.material)?x.material:[x.material]).forEach(m=>m.dispose())});landTexture?.dispose();ktxLoader?.dispose();renderer?.dispose()},{once:true});
init().catch(error=>{console.error(error);playing=false;status.textContent='3D renderer could not start. This is a standalone demo; the existing recap is unchanged.'});
