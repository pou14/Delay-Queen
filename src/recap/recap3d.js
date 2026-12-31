import * as THREE from 'three';
import {applyDelayQueenLivery} from './recapLivery.js';
import {globeViewport} from './recapGlobeViewport.js';
import {EARTH_RADIUS,globePoint,northAt,globeVisible,overviewGlobeFit,sphericalCamera,orbitFromCamera,orbitGlobe,globeOrbitCamera} from './recapGlobe.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Line2} from 'three/addons/lines/Line2.js';
import {LineGeometry} from 'three/addons/lines/LineGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import {createGlobeGeography,globeCoastOpacity,globeNearPlane} from './recapGlobeGeography.js';
import {statusColors} from '../status-colors';
import {overviewFrame,routeGroups,clusterAirports,airportLabelLayout,montageState,regionalFrames,regionalCamera,flightProgress,anchoredAirportLabels} from './recapItinerary.js';

// Shared, deterministic renderer for playback and local recording.
export async function createMontageRenderer({routes,locations:airports,timeline,width=720,year,english=true,fictional=false}){
 if(!routes.length)throw Error('No mappable flights');
 const output=document.createElement('canvas'),ctx=output.getContext('2d',{alpha:false});
 let DESIGN_W=720,DESIGN_H=1280,layout=globeViewport(width,width*16/9);
 output.width=width;output.height=width*16/9;
 const tr=(zh,en)=>english?en:zh;
 const totalKm=routes.reduce((sum,r)=>sum+r.distance,0);
let networkFrame,regionFrames,globeFit,overviewBounds;
function frameGlobe(){
 const frameOptions={width:DESIGN_W,height:DESIGN_H,fov:39};
 networkFrame=overviewFrame(routes,frameOptions);regionFrames=regionalFrames(routes,frameOptions);
 globeFit=overviewGlobeFit(routes,networkFrame,DESIGN_W,DESIGN_H,39);
 overviewBounds=globeFit.local?networkFrame:{bandTop:DESIGN_H/2-355,bandBottom:DESIGN_H/2+355};
}
frameGlobe();
const visitedCodes=new Set(routes.flatMap(r=>[r.from,r.to])),visitedCountries=new Set([...visitedCodes].map(code=>airports[code].country).filter(Boolean));
const groups=routeGroups(routes),pairCount=new Set(groups.map(g=>g.key)).size,visitCounts=new Map();for(const route of routes)for(const code of [route.from,route.to])visitCounts.set(code,(visitCounts.get(code)||0)+1);
const clamp=THREE.MathUtils.clamp,lerp=THREE.MathUtils.lerp;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const palette={ontime:statusColors.onTime,minorDelay:statusColors.minorDelay,delayed:statusColors.delayed,unknown:statusColors.unknown};
let aircraftSpan=1;
let renderer,scene,camera,geography,aircraft,aircraftShadow,shadowTexture,ktxLoader,lines=[],markers=new Map(),disposed=false,lost=false;
let renderW=width,renderH=width*16/9,currentCaption='',orbit=null;
function moveGlobe(dx,dy,zoom){
 if(disposed||lost)return;
 if(!orbit){const pose=regionalCamera(timeline,timeline.duration,regionFrames,networkFrame);const settled=sphericalCamera(pose,globeFit,globeFit.local?0:1);orbit=orbitFromCamera(settled.position)}
 orbit=orbitGlobe(orbit,dx,dy,zoom);
}
function resetGlobe(){orbit=null}
const position=globePoint;
const pathAt=(route,t)=>{const n=clamp(t,0,1)*(route.points.length-1),i=Math.min(route.points.length-2,Math.floor(n)),u=n-i,a=route.points[i],b=route.points[i+1];return position(lerp(a[0],b[0],u),lerp(a[1],b[1],u))};
const direction=(route,t)=>{const up=pathAt(route,t).normalize(),a=pathAt(route,Math.max(0,t-.006)),b=pathAt(route,Math.min(1,t+.006)),v=b.sub(a);v.addScaledVector(up,-v.dot(up));return v.lengthSq()>1e-10?v.normalize():northAt(up)};
const mapPaint={ocean:'#e6d9ef',land:'#faf9f6',coast:'#c7becb',border:'#d5ced6'};
function createGlobe(){
 // Full-resolution worldwide 1:50m vector geography on a true sphere.
 // Geometry remains crisp on close zooms and in 1080p exports.
 const geometry=new THREE.SphereGeometry(EARTH_RADIUS,256,128);
 const globe=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:mapPaint.ocean,toneMapped:false}));globe.renderOrder=-20;scene.add(globe);
 geography=createGlobeGeography(mapPaint);scene.add(geography.group);
 const rim=new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS*1.012,128,64),new THREE.MeshBasicMaterial({color:'#e5c9ed',side:THREE.BackSide,transparent:true,opacity:.45,depthWrite:false,toneMapped:false}));rim.renderOrder=-17;scene.add(rim);
}
function lineFor(group){
 const route=group.route,coords=[],n=route.points.length-1;
 const first=route.points[0],last=route.points.at(-1),dx=last[0]-first[0],dz=-(last[1]-first[1]),len=Math.hypot(dx,dz)||1,sign=route.from<route.to?1:-1,nx=-dz/len*sign,nz=dx/len*sign;
 const spacing=Math.min(.9,Math.max(.08,len*.045));
 route.points.forEach(([lon,lat],i)=>{const offset=group.lane*spacing*Math.sin(Math.PI*i/n);coords.push(...position(lon+nx*offset,clamp(lat-nz*offset,-90,90),.16).toArray())});
 const geometry=new LineGeometry();geometry.setPositions(coords);geometry.instanceCount=0;
 const material=new LineMaterial({color:palette[route.tier],linewidth:3.1,transparent:true,opacity:.94,resolution:new THREE.Vector2(renderW,renderH),toneMapped:false,depthWrite:false});
 const line=new Line2(geometry,material);line.frustumCulled=false;line.computeLineDistances();scene.add(line);return line;
}
function airportMarker(code,lon,lat){
 const group=new THREE.Group(),make=(radius,color)=>{const disk=new THREE.Mesh(new THREE.CircleGeometry(radius,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95,depthTest:true}));disk.rotation.x=-Math.PI/2;group.add(disk);return disk};make(.34,'#fffafc');const dot=make(.17,'#a55f92');dot.position.y=.025;const ring=new THREE.Mesh(new THREE.RingGeometry(.36,.42,48),new THREE.MeshBasicMaterial({color:'#d783a6',transparent:true,opacity:.7,side:THREE.DoubleSide,depthTest:true}));ring.rotation.x=-Math.PI/2;ring.position.y=.04;group.add(ring);group.position.copy(position(lon,lat,.15));group.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),group.position.clone().normalize());group.renderOrder=4;scene.add(group);return {code,lon,lat,group,ring};
}
async function init(){
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});renderer.setPixelRatio(1);renderer.setSize(renderW,renderH,false);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(39,DESIGN_W/DESIGN_H,.05,Math.max(1500,networkFrame.altitude*2+200));scene.add(new THREE.HemisphereLight(0xffffff,0xc7b8ce,1.65));const key=new THREE.DirectionalLight(0xfff6f8,2.25);key.position.set(80,150,90);scene.add(key);const fill=new THREE.DirectionalLight(0xded8ff,1);fill.position.set(-80,50,-90);scene.add(fill);
 createGlobe();lines=groups.map(lineFor);
 for(const route of routes)for(const [code,p] of [[route.from,route.points[0]],[route.to,route.points.at(-1)]])if(!markers.has(code))markers.set(code,airportMarker(code,p[0],p[1]));
 ktxLoader=new KTX2Loader().setTranscoderPath('/recap-3d-demo/basis/').detectSupport(renderer);const gltf=await new GLTFLoader().setKTX2Loader(ktxLoader).setMeshoptDecoder(MeshoptDecoder).loadAsync('/recap-3d-demo/airliner.glb');const model=gltf.scene;model.traverse(o=>{if(/^gear_(main|nose)/.test(o.name)||o.name==='wheel_bays')o.visible=false;if(o.isMesh)o.frustumCulled=false});applyDelayQueenLivery(model);const bounds=new THREE.Box3().setFromObject(model);model.position.sub(bounds.getCenter(new THREE.Vector3()));const modelSize=bounds.getSize(new THREE.Vector3());aircraftSpan=Math.max(modelSize.x,modelSize.z,.001);aircraft=new THREE.Group();aircraft.add(model);aircraft.scale.setScalar(.074);scene.add(aircraft);
 const shadowCanvas=document.createElement('canvas');shadowCanvas.width=128;shadowCanvas.height=128;const sg=shadowCanvas.getContext('2d'),gradient=sg.createRadialGradient(64,64,5,64,64,62);gradient.addColorStop(0,'rgba(69,44,76,.24)');gradient.addColorStop(1,'rgba(69,44,76,0)');sg.fillStyle=gradient;sg.fillRect(0,0,128,128);shadowTexture=new THREE.CanvasTexture(shadowCanvas);aircraftShadow=new THREE.Mesh(new THREE.PlaneGeometry(3.5,4),new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,toneMapped:false}));aircraftShadow.rotation.x=-Math.PI/2;scene.add(aircraftShadow);
 render(0);
}
function resize(w,h=w*16/9,clearance=0){
 w=Math.max(1,Math.round(w));h=Math.max(1,Math.round(h));
 const next=globeViewport(w,h,clearance);
 if(w===renderW&&h===renderH&&next.top===layout.top)return;
 const changed=w!==renderW||h!==renderH;
 layout=next;DESIGN_W=layout.width;DESIGN_H=layout.height;
 if(!changed)return;
 renderW=w;renderH=h;output.width=w;output.height=h;
 frameGlobe();camera.aspect=w/h;camera.far=Math.max(1500,networkFrame.altitude*2+200);camera.updateProjectionMatrix();
 renderer.setSize(w,h,false);for(const line of lines)line.material.resolution.set(w,h);
}
function rounded(c,x,y,w,h,r,fill){c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
function label(text,x,y,size,color='#fff',weight=600,max=650){ctx.font=`${weight} ${size}px system-ui, sans-serif`;ctx.fillStyle=color;ctx.textAlign='left';ctx.fillText(text,x,y,max)}
// Fixed screen-space boarding badges: no projected-label chasing during flights.
function airportBadge(code,cx,y){
 ctx.save();ctx.font='800 32px ui-monospace, monospace';ctx.textAlign='center';ctx.textBaseline='middle';
 const w=Math.ceil(ctx.measureText(code).width)+24,h=44;
 rounded(ctx,cx-w/2,y,w,h,10,'#fffafcf5');ctx.strokeStyle='#e99aba';ctx.lineWidth=2;ctx.stroke();
 ctx.fillStyle='#53384f';ctx.fillText(code,cx,y+h/2);ctx.restore();
}
function routeBadges(route){
 airportBadge(route.from,99,198);label('→',169,230,28,'#f9d0e2',800);airportBadge(route.to,275,198);
}
// Fixed, high-contrast metadata strip for playback and exported video.
function flightDetails(route){
 ctx.save();
 const x=52,y=256,w=616,h=66;
 const panel=ctx.createLinearGradient(x,y,x,y+h);
 panel.addColorStop(0,'#765d79');panel.addColorStop(1,'#66516d');
 rounded(ctx,x,y,w,h,12,panel);ctx.strokeStyle='#f1d9e54d';ctx.lineWidth=1;ctx.stroke();
 const status=route.tier==='ontime'?tr('準時','ON TIME'):route.tier==='unknown'?tr('狀態未知','UNKNOWN'):tr(`+${route.delay} 分`,`+${route.delay} MIN`);
 const fields=[
  [x+14,196,tr('日期','DATE'),route.date||'—'],
  [x+238,154,tr('航班','FLIGHT'),route.number||'—'],
  [x+420,162,tr('延誤','DELAY'),status]
 ];
 for(const [left,max,name,value] of fields){
  label(name,left,y+20,14,'#e9d6e5',700,max);
  label(String(value),left,y+49,26,'#fffafc',800,max);
 }
 ctx.strokeStyle='#ffffff26';ctx.lineWidth=1;
 for(const divider of [x+224,x+406]){
  ctx.beginPath();ctx.moveTo(divider,y+12);ctx.lineTo(divider,y+h-12);ctx.stroke();
 }
 ctx.beginPath();ctx.arc(x+w-16,y+16,4.5,0,Math.PI*2);ctx.fillStyle=palette[route.tier];ctx.fill();
 ctx.restore();
}
// Labels stay attached to their projected geographic pin as the camera
// pans, zooms and tilts. Their offset and size never change with the view.
function drawAnchoredMarkers(route,overview,top,bottom){
 const points=[];
 for(const m of markers.values()){
  if(!m.group.visible||!globeVisible(m.group.position,camera.position))continue;
  const v=m.group.position.clone().project(camera),x=(v.x*.5+.5)*DESIGN_W,y=(-v.y*.5+.5)*DESIGN_H;
  if(v.z< -1||v.z>1||x<0||x>DESIGN_W||y<top||y>bottom)continue;
  points.push({code:m.code,x,y,priority:m.code===route.from||m.code===route.to?1:0,visits:visitCounts.get(m.code)||0});
 }
 ctx.save();ctx.beginPath();ctx.rect(0,top,DESIGN_W,bottom-top);ctx.clip();
 ctx.globalAlpha=1-smooth(.86,.999,overview);
 for(const p of anchoredAirportLabels(points,{left:10,right:DESIGN_W-10,top:Math.max(top,layout.top+334),bottom:Math.min(bottom,DESIGN_H-280)})){
  ctx.strokeStyle='#c77a9fb0';ctx.lineWidth=1.25;ctx.beginPath();ctx.moveTo(p.pinX,p.pinY);ctx.lineTo(p.x,p.y+p.h);ctx.stroke();
  rounded(ctx,p.x,p.y,p.w,p.h,7,'#fffafcf5');ctx.strokeStyle='#e99aba';ctx.lineWidth=1.5;ctx.stroke();
  ctx.font='800 15px ui-monospace, monospace';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#53384f';ctx.fillText(p.code,p.x+p.w/2,p.y+p.h/2,p.w-12);
 }
 ctx.restore();
}
function drawOverviewMarkers(override,exploring=false){
 const top=exploring?layout.top+334:overviewBounds.bandTop,bottom=exploring?DESIGN_H-305:overviewBounds.bandBottom,projected=override??[];
 if(!override)for(const marker of markers.values()){
  if(!globeVisible(marker.group.position,camera.position))continue;
  const v=marker.group.position.clone().project(camera),x=(v.x*.5+.5)*DESIGN_W,y=(-v.y*.5+.5)*DESIGN_H;
  if(v.z>=-1&&v.z<=1&&x>=0&&x<=DESIGN_W&&y>=top&&y<=bottom)projected.push({code:marker.code,x,y,visits:visitCounts.get(marker.code)||0});
 }
 const clusters=clusterAirports(projected,override?23:projected.length>15?39:32);
 ctx.save();ctx.beginPath();ctx.rect(0,top,DESIGN_W,bottom-top);ctx.clip();
 // Counted clusters preserve every airport while preventing overlapping pins.
 for(const group of clusters){
  const r=group.count>1?Math.min(18,12+Math.log2(group.count)*1.6):5.5;
  ctx.beginPath();ctx.arc(group.x,group.y,r+2,0,Math.PI*2);ctx.fillStyle='#faf9f6';ctx.fill();
  ctx.beginPath();ctx.arc(group.x,group.y,r,0,Math.PI*2);ctx.fillStyle=group.count>1?'#765380':'#ad779d';ctx.fill();
  if(group.count>1){ctx.font='800 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(String(group.count),group.x,group.y);ctx.textBaseline='alphabetic'}
 }
 for(const p of airportLabelLayout(clusters,{width:DESIGN_W,top,bottom,maxLabels:projected.length>20?12:18})){
  ctx.strokeStyle='#9d819e99';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(p.group.x,p.group.y);ctx.lineTo(p.x+p.w/2,p.y+p.h/2);ctx.stroke();
  const text=!english&&p.group.count>1?`${p.group.count} 座機場`:p.text;ctx.save();ctx.font='750 13px system-ui, sans-serif';
  const w=Math.min(p.w,Math.ceil(ctx.measureText(text).width)+16),x=p.x+(p.w-w)/2;
  rounded(ctx,x,p.y,w,p.h,8,'#faf9f6f5');ctx.strokeStyle='#e99aba';ctx.lineWidth=1.5;ctx.stroke();label(text,x+8,p.y+19,13,'#4e3b51',750,w-16);ctx.restore();
 }
 ctx.restore();
}
function drawOverlay(time,segment,progress,completed,distance,overview,transferring=false){
 ctx.setTransform(layout.scale,0,0,layout.scale,0,0);
 const top=ctx.createLinearGradient(0,0,0,layout.top+342);top.addColorStop(0,'#21172deb');top.addColorStop(.65,'#5d345eaa');top.addColorStop(1,'#5d345e00');ctx.fillStyle=top;ctx.fillRect(0,0,DESIGN_W,layout.top+342);
 const bottom=ctx.createLinearGradient(0,DESIGN_H-340,0,DESIGN_H);bottom.addColorStop(0,'#35233e00');bottom.addColorStop(.45,'#523556c9');bottom.addColorStop(1,'#21172df5');ctx.fillStyle=bottom;ctx.fillRect(0,DESIGN_H-340,DESIGN_W,340);
 ctx.save();ctx.translate(layout.x,layout.top);
 label('DELAY QUEEN  /  '+year,52,142/1.5,28/1.5,'#efc5dc',700);label(fictional?'FICTIONAL FLIGHTS':tr('這一年的飛行足跡','YOUR YEAR IN ROUTES'),52,238/1.5,32/1.5,'#d9ccd9',700);ctx.strokeStyle='#ffffff55';ctx.lineWidth=2/1.5;ctx.beginPath();ctx.moveTo(52,275/1.5);ctx.lineTo(668,275/1.5);ctx.stroke();
 const route=segment?.route;
 if(!overview&&route){
  routeBadges(route);flightDetails(route);
 }
 if(overview){label(tr(`${routes.length} 班航班 · ${visitedCodes.size} 座機場 · ${visitedCountries.size} 個國家／地區`,`${routes.length} FLIGHTS · ${visitedCodes.size} AIRPORTS · ${visitedCountries.size} COUNTRIES/REGIONS`),52,220,18,'#f0dce9',750);label(tr(`${pairCount} 條航線 · 重複航班已合併`,`${pairCount} ROUTES · REPEATED FLIGHTS COMBINED`),52,255,15,'#f0dce9',650);if(visitedCodes.size>8)label(tr('鄰近機場合併顯示','NEARBY AIRPORTS GROUPED FOR CLARITY'),52,283,14,'#f0dce9',600)}
 ctx.restore();ctx.save();ctx.translate(layout.x,layout.bottom);
 label(String(completed),36,1056,58,'#fff',800);ctx.font='800 58px system-ui, sans-serif';label(`/ ${routes.length}`,46+ctx.measureText(String(completed)).width,1054,24,'#e6bfd7',700);label(tr('已完成地圖航班','MAPPED FLIGHTS'),37,1088,18,'#e8c9db',750);
 const d=Math.round(distance).toLocaleString('en-US');label(d+' KM',260,1054,37,'#fff',800);label(tr('估算飛行距離','ESTIMATED DISTANCE'),262,1088,18,'#e8c9db',750);
 const legend=[['ON TIME',palette.ontime],['MINOR',palette.minorDelay],['DELAYED',palette.delayed],['UNKNOWN',palette.unknown]].filter(([text])=>text!=='UNKNOWN'||routes.some(r=>r.tier==='unknown'));legend.forEach(([text,color],i)=>{const x=38+i*(legend.length===4?160:180);ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,1133,5,0,Math.PI*2);ctx.fill();label(english?text:({'ON TIME':'準時','MINOR':'輕微延誤','DELAYED':'延誤','UNKNOWN':'未知'}[text]),x+12,1140,18,'#f5e8f0',700)});
 label(currentCaption||(fictional?tr('世界很大，登機門也很會換。','Big world. Bigger gate changes.') :''),38,1190,21,'#f3dce9',650);label(tr('示意航線，非實際航跡 · Natural Earth / OurAirports','ILLUSTRATIVE AIRPORT ROUTES · NATURAL EARTH / OURAIRPORTS'),38,1238,14,'#e4cfdfdd',600,650);
 ctx.restore();
}
// A geographically global diary cannot fit on a single visible hemisphere.
// Render two opposing orthographic globes in the final summary rather than
// silently dropping the routes on the back of Earth.
function drawTwoHemispheres(bg){
 const diameter=316,cy=DESIGN_H/2,half=EARTH_RADIUS*1.08,aspect=renderW/renderH;
 const side=Math.min(renderW,renderH),halfX=half*renderW/side,halfY=half*renderH/side;
 const view=new THREE.OrthographicCamera(-halfX,halfX,halfY,-halfY,.05,EARTH_RADIUS*6);
 const projected=[],visibility=[...markers.values()].map(m=>m.group.visible);
  const coastVisible=geography.coastLines.visible;
  geography.coastLines.visible=false;
 const centers=[globeFit.center,globeFit.center.clone().negate()];
 const scale=renderW/DESIGN_W;
 ctx.fillStyle=bg;ctx.fillRect(0,0,renderW,renderH);
 for(const m of markers.values())m.group.visible=false;
 centers.forEach((normal,index)=>{
  const cx=layout.x+(index?540:180);
  view.position.copy(normal).multiplyScalar(EARTH_RADIUS*3);view.up.copy(northAt(normal));view.lookAt(0,0,0);view.updateMatrixWorld();
  renderer.render(scene,view);
  ctx.drawImage(renderer.domElement,(renderW-side)/2,(renderH-side)/2,side,side,(cx-diameter/2)*scale,(cy-diameter/2)*scale,diameter*scale,diameter*scale);
  for(const m of markers.values()){
   const side=m.group.position.clone().normalize().dot(globeFit.center);
   if((side>=0?0:1)!==index)continue;
   const p=m.group.position.clone().project(view);
   projected.push({code:m.code,x:cx+p.x*diameter/2*renderW/side,y:cy-p.y*diameter/2*renderH/side,visits:visitCounts.get(m.code)||0});
  }
 });
 [...markers.values()].forEach((m,i)=>m.group.visible=visibility[i]);
  geography.coastLines.visible=coastVisible;
 return projected;
}
function render(time){
 if(lost)throw Error('WebGL context lost');if(!renderer||!aircraft||disposed)return;const overview=smooth(timeline.overviewStart,timeline.duration-.55,time),state=montageState(timeline,time);if(!state)return;const {index,segment,local,transferring,completed}=state,route=segment.route,progress=flightProgress(local),point=pathAt(route,progress),up=point.clone().normalize();
 const forward=direction(route,progress);
 if(index>0&&segment.connected&&local<.22){
  const prior=direction(timeline.segments[index-1].route,1),mix=smooth(0,.22,local);
  const blend=prior.lerp(forward,mix);blend.addScaledVector(up,-blend.dot(up));if(blend.lengthSq()>1e-8)forward.copy(blend.normalize());
 }
 const right=new THREE.Vector3().crossVectors(up,forward).normalize();
 const basis=new THREE.Matrix4().makeBasis(right,up,forward);aircraft.quaternion.setFromRotationMatrix(basis);
 const ahead=direction(route,Math.min(.999,progress+.03));const bank=clamp(new THREE.Vector3().crossVectors(forward,ahead).dot(up),-.15,.15);aircraft.rotateZ(-bank*.7);
 aircraft.visible=overview<.72&&!transferring&&time>=segment.start;
 aircraftShadow.position.copy(point).addScaledVector(up,.08);aircraftShadow.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),up);aircraftShadow.visible=aircraft.visible;aircraftShadow.material.opacity=1-overview;
 for(let i=0;i<groups.length;i++){
  const group=groups[i],first=group.indices[0],shown=first<route.index?1:first===route.index?progress:0;
  const network=smooth(0,.65,overview),amount=Math.max(shown,network);
  lines[i].geometry.instanceCount=Math.floor(amount*(group.route.points.length-1));
  const finalWidth=groups.length>35?1.55:groups.length>15?2.1:3.0;
  lines[i].material.linewidth=lerp(3.3,finalWidth,overview)*layout.scale;
  lines[i].material.opacity=lerp(.96,groups.length>35?.77:.94,overview);
 }
 const distance=time>=timeline.overviewStart?totalKm:routes.slice(0,completed).reduce((s,r)=>s+r.distance,0)+(transferring?0:route.distance*progress);
 for(const marker of markers.values()){const isActive=route.from===marker.code||route.to===marker.code,visited=routes.slice(0,route.index).some(r=>r.from===marker.code||r.to===marker.code)||route.from===marker.code||(progress>.55&&route.to===marker.code);marker.group.visible=overview<.999&&(overview>.05||visited);const pulse=isActive?1+.18*Math.sin(Math.PI*progress):1;marker.ring.scale.setScalar(pulse);marker.ring.material.opacity=isActive?.85:.42}
 // North-up tracking on the sphere; pull back to a curved Earth at the
 // opening and on broad annual itineraries. A local history stays readable.
 const pose=regionalCamera(timeline,time,regionFrames,networkFrame);
 const opening=1-smooth(0,timeline.segments[0].start,time);
 const wide=Math.max(opening,globeFit.local?0:overview);
 const exploring=!!orbit&&time>=timeline.duration-1e-5;
 const view=exploring?globeOrbitCamera(orbit):sphericalCamera(pose,globeFit,wide);
 camera.position.copy(view.position);camera.up.copy(view.up);camera.lookAt(view.target);camera.updateMatrixWorld();
 const radialDistance=camera.position.length();
  const near=globeNearPlane(radialDistance);
  if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix()}
  const coastOpacity=globeCoastOpacity(radialDistance);
  geography.coastLines.material.opacity=coastOpacity;
  geography.coastLines.visible=coastOpacity>0;
  const cameraDistance=camera.position.distanceTo(point);
 const worldPerPixel=2*cameraDistance*Math.tan(39*Math.PI/360)/DESIGN_H;
 aircraft.scale.setScalar(92*worldPerPixel/aircraftSpan);
 aircraft.position.copy(point).addScaledVector(up,.28+aircraft.scale.x*6+.18*Math.sin(Math.PI*progress));
 aircraftShadow.scale.setScalar(92*worldPerPixel/3.5);
 for(const marker of markers.values()){
  const scale=2*camera.position.distanceTo(marker.group.position)*Math.tan(39*Math.PI/360)/DESIGN_H;
  marker.group.scale.setScalar(Math.max(.15,scale*13/.42));
 }
 renderer.render(scene,camera);
 ctx.setTransform(1,0,0,1,0,0);
 const bg=ctx.createLinearGradient(0,0,0,renderH);bg.addColorStop(0,'#17132e');bg.addColorStop(.57,'#5d345e');bg.addColorStop(1,'#d982a4');ctx.fillStyle=bg;ctx.fillRect(0,0,renderW,renderH);
 ctx.drawImage(renderer.domElement,0,0,renderW,renderH);
 let dualPoints;
 if(!exploring&&globeFit.dual&&overview>.72){ctx.save();ctx.globalAlpha=smooth(.72,.999,overview);dualPoints=drawTwoHemispheres(bg);ctx.restore()}
 ctx.setTransform(renderW/DESIGN_W,0,0,renderH/DESIGN_H,0,0);
 if(overview>=.999)drawOverviewMarkers(dualPoints,exploring);else if(!(globeFit.dual&&overview>.72))drawAnchoredMarkers(route,overview,overviewBounds.bandTop*overview,DESIGN_H-(DESIGN_H-overviewBounds.bandBottom)*overview);
 drawOverlay(time,segment,progress,completed,distance,overview>.7,transferring);
}

 function dispose(){
  if(disposed)return;disposed=true;
  const textures=new Set(),materials=new Set(),geometries=new Set();
  scene?.traverse(x=>{if(x.geometry)geometries.add(x.geometry);if(x.material)for(const m of Array.isArray(x.material)?x.material:[x.material]){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value)}});
  for(const g of geometries)g.dispose();for(const t of textures)t.dispose();for(const m of materials)m.dispose();
  shadowTexture?.dispose();ktxLoader?.dispose();renderer?.dispose();renderer?.forceContextLoss();output.width=output.height=0;
 }
 try{await init()}catch(error){dispose();throw error}
 return {canvas:output,render(time,caption=''){currentCaption=caption;render(time)},resize,dispose,moveGlobe,resetGlobe};
}
