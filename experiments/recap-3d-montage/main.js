import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Line2} from 'three/addons/lines/Line2.js';
import {LineGeometry} from 'three/addons/lines/LineGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import land from './land50.json';
import boundaries from './borders50.json';
import {statusColors} from '../../src/status-colors';
import {airports as baseAirports,flights,prepareItinerary,timelineFor,overviewFrame,routeGroups,clusterAirports,airportLabelLayout,denseFixture,montageState} from './itinerary.js';

// A standalone, fictional review study: no authenticated records or provider calls.
const DESIGN_W=720,DESIGN_H=1280;
const output=document.querySelector('#film'),seek=document.querySelector('#seek'),play=document.querySelector('#play'),record=document.querySelector('#record'),quality=document.querySelector('#quality'),status=document.querySelector('#status');
const isDense=new URLSearchParams(location.search).get('scenario')==='dense';
const fixture=isDense?denseFixture():{locations:baseAirports,records:flights};
const airports=fixture.locations;
const ctx=output.getContext('2d',{alpha:false}),routes=prepareItinerary(fixture.records,airports),timeline=timelineFor(routes),totalKm=routes.reduce((s,r)=>s+r.distance,0);
const networkFrame=overviewFrame(routes,{width:DESIGN_W,height:DESIGN_H,fov:39});
const MIN_LON=Math.floor(networkFrame.west-34),MAX_LON=Math.ceil(networkFrame.east+34),MIN_LAT=Math.max(-90,Math.floor(networkFrame.south-32)),MAX_LAT=Math.min(90,Math.ceil(networkFrame.north+32));
const longitudeCopies=Array.from({length:Math.ceil(MAX_LON/360)-Math.floor(MIN_LON/360)+3},(_,i)=>(Math.floor(MIN_LON/360)-1+i)*360);
const visitedCodes=new Set(routes.flatMap(r=>[r.from,r.to])),visitedCountries=new Set([...visitedCodes].map(code=>airports[code].country).filter(Boolean));
const groups=routeGroups(routes),pairCount=new Set(groups.map(g=>g.key)).size,visitCounts=new Map();for(const route of routes)for(const code of [route.from,route.to])visitCounts.set(code,(visitCounts.get(code)||0)+1);
if(isDense)document.querySelector('#fixture-description').textContent=`${routes.length} fictional flights · ${visitedCodes.size} airports · dense-map review · no personal data`;
seek.max=String(timeline.duration);
const clamp=THREE.MathUtils.clamp,lerp=THREE.MathUtils.lerp;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const palette={ontime:statusColors.onTime,minorDelay:statusColors.minorDelay,delayed:statusColors.delayed,unknown:statusColors.unknown};
let renderer,scene,camera,aircraft,aircraftShadow,shadowTexture,ktxLoader,lines=[],markers=new Map(),animation=0,recorder=null,disposed=false;
let elapsed=0,last=0,playing=true,renderW=720,renderH=1280;
const position=(lon,lat,y=0)=>new THREE.Vector3(lon,y,-lat);
const pathAt=(route,t)=>{const n=clamp(t,0,1)*(route.points.length-1),i=Math.min(route.points.length-2,Math.floor(n)),u=n-i,a=route.points[i],b=route.points[i+1];return position(lerp(a[0],b[0],u),lerp(a[1],b[1],u))};
const direction=(route,t)=>{const a=pathAt(route,Math.max(0,t-.006)),b=pathAt(route,Math.min(1,t+.006));return b.sub(a).setY(0).normalize()};
const angle=v=>Math.atan2(v.x,v.z);
function shortest(a,b){return ((b-a+Math.PI*3)%(Math.PI*2))-Math.PI}
function compressed(t){const x=clamp(t,0,1);return .60*x+.40*x*x*(3-2*x)}
// Draw the existing detailed Natural Earth polygons as actual vector meshes.
// No large raster atlas: the map stays crisp when the camera zooms in.
const mapPaint={ocean:'#e6d9ef',land:'#faf9f6',coast:'#c7becb',border:'#d5ced6'};
function intersects(lo,hi,south,north){
 return hi>=MIN_LON&&lo<=MAX_LON&&north>=MIN_LAT&&south<=MAX_LAT;
}
function vectorLand(){
 const vertices=[];
 for(const shape of land){
  if(!shape.length||shape[0].length<3)continue;
  const outer=shape[0],xs=outer.map(p=>p[0]),ys=outer.map(p=>p[1]);
  const lo=Math.min(...xs),hi=Math.max(...xs),south=Math.min(...ys),north=Math.max(...ys);
  const copies=longitudeCopies.filter(shift=>intersects(lo+shift,hi+shift,south,north));
  if(!copies.length)continue;
  const ringPoints=ring=>ring.map(p=>new THREE.Vector2(p[0],p[1]));
  const contour=ringPoints(outer),holes=shape.slice(1).map(ringPoints);
  const triangles=THREE.ShapeUtils.triangulateShape(contour,holes),points=[...contour,...holes.flat()];
  for(const shift of copies)for(const face of triangles)for(const index of face){
   const p=points[index];vertices.push(p.x+shift,0,-p.y);
  }
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:mapPaint.land,side:THREE.DoubleSide,toneMapped:false,depthTest:false,depthWrite:false}));
 mesh.renderOrder=-19;scene.add(mesh);
}
function vectorBoundaries(){
 for(const [source,color,opacity] of [[land,mapPaint.coast,.92],[boundaries,mapPaint.border,.74]]){
  const vertices=[];
  for(const shape of source)for(const ring of shape)for(const shift of longitudeCopies)for(let i=1;i<ring.length;i++){
   const a=ring[i-1],b=ring[i],ax=a[0]+shift,bx=b[0]+shift;
   if(Math.abs(ax-bx)>180||!intersects(Math.min(ax,bx),Math.max(ax,bx),Math.min(a[1],b[1]),Math.max(a[1],b[1])))continue;
   vertices.push(ax,.045,-a[1],bx,.045,-b[1]);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const mesh=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color,transparent:true,opacity,toneMapped:false,depthWrite:false}));
  mesh.renderOrder=-18;scene.add(mesh);
 }
}
function lineFor(group){
 const route=group.route,coords=[],n=route.points.length-1;
 const first=route.points[0],last=route.points.at(-1),dx=last[0]-first[0],dz=-(last[1]-first[1]),len=Math.hypot(dx,dz)||1,sign=route.from<route.to?1:-1,nx=-dz/len*sign,nz=dx/len*sign;
 const spacing=Math.min(.9,Math.max(.08,len*.045));
 route.points.forEach(([lon,lat],i)=>{const offset=group.lane*spacing*Math.sin(Math.PI*i/n);coords.push(lon+nx*offset,.10,-lat+nz*offset)});
 const geometry=new LineGeometry();geometry.setPositions(coords);geometry.instanceCount=0;
 const material=new LineMaterial({color:palette[route.tier],linewidth:3.1,transparent:true,opacity:.94,resolution:new THREE.Vector2(renderW,renderH),toneMapped:false});
 const line=new Line2(geometry,material);line.frustumCulled=false;line.computeLineDistances();scene.add(line);return line;
}
function airportMarker(code,lon,lat){
 const group=new THREE.Group(),make=(radius,color)=>{const disk=new THREE.Mesh(new THREE.CircleGeometry(radius,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95,depthTest:true}));disk.rotation.x=-Math.PI/2;group.add(disk);return disk};make(.34,'#fffafc');const dot=make(.17,'#a55f92');dot.position.y=.025;const ring=new THREE.Mesh(new THREE.RingGeometry(.36,.42,48),new THREE.MeshBasicMaterial({color:'#d783a6',transparent:true,opacity:.7,side:THREE.DoubleSide,depthTest:true}));ring.rotation.x=-Math.PI/2;ring.position.y=.04;group.add(ring);group.position.copy(position(lon,lat,.15));group.renderOrder=4;scene.add(group);return {code,lon,lat,group,ring};
}
async function init(){
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});renderer.setPixelRatio(1);renderer.setSize(renderW,renderH,false);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();playing=false;status.textContent='WebGL unavailable. Reload to retry.'});scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(39,DESIGN_W/DESIGN_H,.05,Math.max(700,networkFrame.altitude*2+200));scene.add(new THREE.HemisphereLight(0xffffff,0xc7b8ce,1.65));const key=new THREE.DirectionalLight(0xfff6f8,2.25);key.position.set(80,150,90);scene.add(key);const fill=new THREE.DirectionalLight(0xded8ff,1);fill.position.set(-80,50,-90);scene.add(fill);
 const ocean=new THREE.Mesh(new THREE.PlaneGeometry(Math.max(720,MAX_LON-MIN_LON+200),220),new THREE.MeshBasicMaterial({color:mapPaint.ocean,side:THREE.DoubleSide,toneMapped:false,depthTest:false,depthWrite:false}));ocean.rotation.x=-Math.PI/2;ocean.position.set(networkFrame.centerLon,-.04,-networkFrame.centerLat);ocean.renderOrder=-20;scene.add(ocean);
 vectorLand();vectorBoundaries();lines=groups.map(lineFor);
 for(const route of routes)for(const [code,p] of [[route.from,route.points[0]],[route.to,route.points.at(-1)]])if(!markers.has(code))markers.set(code,airportMarker(code,p[0],p[1]));
 ktxLoader=new KTX2Loader().setTranscoderPath('/recap-3d-demo/basis/').detectSupport(renderer);const gltf=await new GLTFLoader().setKTX2Loader(ktxLoader).setMeshoptDecoder(MeshoptDecoder).loadAsync('/recap-3d-demo/airliner.glb');const model=gltf.scene;model.traverse(o=>{if(/^gear_(main|nose)/.test(o.name)||o.name==='wheel_bays')o.visible=false;if(o.isMesh)o.frustumCulled=false});const bounds=new THREE.Box3().setFromObject(model);model.position.sub(bounds.getCenter(new THREE.Vector3()));aircraft=new THREE.Group();aircraft.add(model);aircraft.scale.setScalar(.074);scene.add(aircraft);
 const shadowCanvas=document.createElement('canvas');shadowCanvas.width=128;shadowCanvas.height=128;const sg=shadowCanvas.getContext('2d'),gradient=sg.createRadialGradient(64,64,5,64,64,62);gradient.addColorStop(0,'rgba(69,44,76,.24)');gradient.addColorStop(1,'rgba(69,44,76,0)');sg.fillStyle=gradient;sg.fillRect(0,0,128,128);shadowTexture=new THREE.CanvasTexture(shadowCanvas);aircraftShadow=new THREE.Mesh(new THREE.PlaneGeometry(3.5,4),new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false,toneMapped:false}));aircraftShadow.rotation.x=-Math.PI/2;scene.add(aircraftShadow);
 status.textContent=isDense?`Ready · ${routes.length} fictional flights`:'Ready · six fictional flights';render(0);animation=requestAnimationFrame(tick);
}
function resize(w){renderW=w;renderH=w*16/9;output.width=renderW;output.height=renderH;renderer.setSize(renderW,renderH,false);for(const line of lines)line.material.resolution.set(renderW,renderH)}
function rounded(c,x,y,w,h,r,fill){c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
function label(text,x,y,size,color='#fff',weight=600,max=650){ctx.font=`${weight} ${size}px system-ui, sans-serif`;ctx.fillStyle=color;ctx.textAlign='left';ctx.fillText(text,x,y,max)}
function markerLabels(activeIndex,overview,progress){
 if(overview){drawOverviewMarkers();return}
 const candidates=[...markers.values()].filter(m=>overview||routes.slice(0,activeIndex).some(r=>r.from===m.code||r.to===m.code)||routes[activeIndex].from===m.code||(progress>.55&&routes[activeIndex].to===m.code)).sort((a,b)=>Number(b.code===routes[activeIndex].from||b.code===routes[activeIndex].to)-Number(a.code===routes[activeIndex].from||a.code===routes[activeIndex].to)||(visitCounts.get(b.code)||0)-(visitCounts.get(a.code)||0)||a.code.localeCompare(b.code)),placed=[];const aircraftScreen=aircraft.position.clone().project(camera),planeX=(aircraftScreen.x*.5+.5)*DESIGN_W,planeY=(-aircraftScreen.y*.5+.5)*DESIGN_H;
 for(const marker of candidates){if(placed.length>=7)break;const v=marker.group.position.clone().project(camera),x=(v.x*.5+.5)*DESIGN_W,y=(-v.y*.5+.5)*DESIGN_H;if(v.z< -1||v.z>1||x< -25||x>DESIGN_W+25||y<0||y>DESIGN_H)continue;
  const offsets=[[15,-36],[-125,-36],[15,14],[-125,14],[15,-86],[-125,-86],[15,64],[-125,64],[170,-80],[-285,-80],[170,70],[-285,70],[130,-36],[-240,-36]];let chosen=null;
  for(const [dx,dy] of offsets){const lx=clamp(x+dx,18,DESIGN_W-125),ly=clamp(y+dy,overview?networkFrame.bandTop+8:125,overview?networkFrame.bandBottom-49:1010);const overlapsPlane=!overview&&lx<planeX+150&&lx+108>planeX-150&&ly<planeY+100&&ly+41>planeY-100;if(!overlapsPlane&&!placed.some(b=>lx<b.x+118&&lx+118>b.x&&ly<b.y+48&&ly+48>b.y)){chosen={x:lx,y:ly};break}}
  if(!chosen)continue;placed.push(chosen);ctx.strokeStyle='#a7769eaa';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(chosen.x+8,chosen.y+27);ctx.stroke();rounded(ctx,chosen.x,chosen.y,108,41,12,'#fffaf6f5');label(marker.code,chosen.x+13,chosen.y+27,20,'#4e3b51',800,85)}
}
function drawOverviewMarkers(){
 const top=networkFrame.bandTop,bottom=networkFrame.bandBottom,projected=[];
 for(const marker of markers.values()){
  const v=marker.group.position.clone().project(camera),x=(v.x*.5+.5)*DESIGN_W,y=(-v.y*.5+.5)*DESIGN_H;
  if(v.z>=-1&&v.z<=1&&x>=0&&x<=DESIGN_W&&y>=top&&y<=bottom)projected.push({code:marker.code,x,y,visits:visitCounts.get(marker.code)||0});
 }
 const clusters=clusterAirports(projected,projected.length>15?39:32);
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
  rounded(ctx,p.x,p.y,p.w,p.h,8,'#faf9f6f5');label(p.text,p.x+9,p.y+19,13,'#4e3b51',750,p.w-18);
 }
 ctx.restore();
}
function drawOverlay(time,segment,progress,completed,distance,overview,transferring=false){
 ctx.setTransform(renderW/DESIGN_W,0,0,renderH/DESIGN_H,0,0);let top=ctx.createLinearGradient(0,0,0,250);top.addColorStop(0,'#21172deb');top.addColorStop(.65,'#5d345eaa');top.addColorStop(1,'#5d345e00');ctx.fillStyle=top;ctx.fillRect(0,0,DESIGN_W,250);let bottom=ctx.createLinearGradient(0,940,0,1280);bottom.addColorStop(0,'#35233e00');bottom.addColorStop(.45,'#523556c9');bottom.addColorStop(1,'#21172df5');ctx.fillStyle=bottom;ctx.fillRect(0,940,DESIGN_W,340);
 label('DELAY QUEEN   /   ANNUAL ROUTES',36,52,19,'#f3d3e4',800);label('FICTIONAL FLIGHTS · 2025',36,80,16,'#f5e7f1d9',650);
 const route=segment?.route;if(transferring&&!overview&&route){label('NEXT RECORDED FLIGHT',36,150,31,'#fff',800);label('DEPARTING FROM '+route.from,38,185,20,'#f3dce9',700)}
 if(!transferring&&!overview&&route){const f=route.from+'  →  '+route.to;label(f,36,150,42,'#fff',800);label(route.number+'  ·  '+(route.tier==='ontime'?'ON TIME':route.tier==='minorDelay'?`MINOR DELAY · ${route.delay} MIN`:route.tier==='unknown'?'UNKNOWN STATUS':`DELAYED · ${route.delay} MIN`),38,185,20,palette[route.tier],800);const show=smooth(.66,.94,progress);ctx.save();ctx.globalAlpha=show;label(airports[route.to].city,38,219,18,'#f3e8f2',500);ctx.restore()}
 if(overview){label('YOUR YEAR IN ROUTES',36,150,31,'#fff',800);label(`${routes.length} FLIGHTS   ·   ${visitedCodes.size} AIRPORTS   ·   ${visitedCountries.size} COUNTRIES`,38,185,18,'#f0dce9',750);label(`${pairCount} ROUTES · REPEATED FLIGHTS COMBINED`,38,220,15,'#f0dce9',650);if(visitedCodes.size>8)label('NEARBY AIRPORTS GROUPED FOR CLARITY',38,248,14,'#f0dce9',600)}
 label(String(completed),36,1056,58,'#fff',800);ctx.font='800 58px system-ui, sans-serif';label(`/ ${routes.length}`,46+ctx.measureText(String(completed)).width,1054,24,'#e6bfd7',700);label('COMPLETED',37,1088,18,'#e8c9db',750);
 const d=Math.round(distance).toLocaleString('en-US');label(d+' KM',260,1054,37,'#fff',800);label('ESTIMATED DISTANCE',262,1088,18,'#e8c9db',750);
 const legend=[['ON TIME',palette.ontime],['MINOR',palette.minorDelay],['DELAYED',palette.delayed],['UNKNOWN',palette.unknown]].filter(([text])=>text!=='UNKNOWN'||routes.some(r=>r.tier==='unknown'));legend.forEach(([text,color],i)=>{const x=38+i*(legend.length===4?160:180);ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,1133,5,0,Math.PI*2);ctx.fill();label(text,x+12,1140,18,'#f5e8f0',700)});
 label('世界很大，登機門也很會換。',38,1190,21,'#f3dce9',650);label('ILLUSTRATIVE AIRPORT ROUTES · NATURAL EARTH / OURAIRPORTS',38,1238,14,'#e4cfdfdd',600,650);
}
function render(time){
 if(!renderer||!aircraft||disposed)return;const overview=smooth(timeline.overviewStart,timeline.duration-1.1,time),state=montageState(timeline,time);if(!state)return;const {index,segment,local,transferring,transferProgress,completed}=state,route=segment.route,progress=compressed(local),point=pathAt(route,progress),dir=direction(route,progress);let heading=angle(dir);
 if(index>0&&segment.connected&&local<.22){const prior=timeline.segments[index-1].route,previous=angle(direction(prior,1)),mix=smooth(0,.22,local);heading=previous+shortest(previous,heading)*mix}
 const forward=new THREE.Vector3(Math.sin(heading),0,Math.cos(heading)),right=new THREE.Vector3(Math.cos(heading),0,-Math.sin(heading));aircraft.position.copy(point).setY(.75+.25*Math.sin(Math.PI*progress));const basis=new THREE.Matrix4().makeBasis(right,new THREE.Vector3(0,1,0),forward);aircraft.quaternion.setFromRotationMatrix(basis);const ahead=direction(route,Math.min(.999,progress+.03));const curve=clamp(shortest(heading,angle(ahead)),-.15,.15);aircraft.rotateZ(-curve*.7);aircraft.visible=overview<.72&&!transferring;aircraftShadow.position.copy(point).setY(.07);aircraftShadow.visible=aircraft.visible;aircraftShadow.material.opacity=1-overview;
 for(let i=0;i<groups.length;i++){
  const group=groups[i],first=group.indices[0],shown=first<route.index?1:first===route.index?progress:0;
  const network=smooth(0,.65,overview),amount=Math.max(shown,network);
  lines[i].geometry.instanceCount=Math.floor(amount*(group.route.points.length-1));
  const finalWidth=groups.length>35?1.55:groups.length>15?2.1:3.0;
  lines[i].material.linewidth=lerp(3.3,finalWidth,overview)*(renderW/DESIGN_W);
  lines[i].material.opacity=lerp(.96,groups.length>35?.77:.94,overview);
 }
 const distance=time>=timeline.overviewStart?totalKm:routes.slice(0,completed).reduce((s,r)=>s+r.distance,0)+(transferring?0:route.distance*progress);
 for(const marker of markers.values()){const isActive=route.from===marker.code||route.to===marker.code,visited=routes.slice(0,route.index).some(r=>r.from===marker.code||r.to===marker.code)||route.from===marker.code||(progress>.55&&route.to===marker.code);marker.group.visible=overview<=.7&&(overview>.05||visited);const pulse=isActive?1+.18*Math.sin(Math.PI*progress):1;marker.ring.scale.setScalar(pulse);marker.ring.material.opacity=isActive?.85:.42}
 // Connected flights share the same airport and heading eases from the
 // preceding arrival. A real diary gap gets a camera-only reposition:
 // hide the aircraft and preserve all counters, rather than drawing a
 // flight that the user never recorded or flashing to the next country.
 let cameraAnchor=point.clone(),cameraHeading=heading,extraHeight=0;
 if(transferring&&index>0){
  const prior=timeline.segments[index-1].route,arrival=pathAt(prior,1),departure=pathAt(route,0);
  const u=smooth(0,1,transferProgress),oldHeading=angle(direction(prior,1));
  cameraAnchor=arrival.clone().lerp(departure,u);
  cameraHeading=oldHeading+shortest(oldHeading,angle(direction(route,0)))*u;
  extraHeight=Math.min(180,arrival.distanceTo(departure)*.65)*Math.sin(Math.PI*u);
 }
 const cameraForward=new THREE.Vector3(Math.sin(cameraHeading),0,Math.cos(cameraHeading)),cameraRight=new THREE.Vector3(Math.cos(cameraHeading),0,-Math.sin(cameraHeading));
 const cameraPos=cameraAnchor.clone().addScaledVector(cameraForward,-14-extraHeight*.28).addScaledVector(cameraRight,2.5).add(new THREE.Vector3(0,12+extraHeight,0));
 const look=cameraAnchor.clone().addScaledVector(cameraForward,2.3);const open=smooth(0,1.1,time);cameraPos.add(new THREE.Vector3(0,(1-open)*8,0));
 const networkCenter=position(networkFrame.centerLon,networkFrame.centerLat),networkPos=networkCenter.clone().setY(networkFrame.altitude);camera.position.copy(cameraPos).lerp(networkPos,overview);const focus=look.clone().lerp(networkCenter,overview);
 // North is negative Z on the geographic plane. At the end the camera is
 // directly overhead, with north at the top of the portrait canvas.
 const northUp=new THREE.Vector3(...networkFrame.up);camera.up.set(0,1,0).lerp(northUp,smooth(0,1,overview)).normalize();
 const sight=focus.clone().sub(camera.position).normalize();if(Math.abs(sight.dot(camera.up))>.995){camera.up.copy(northUp);if(Math.abs(sight.dot(camera.up))>.995)camera.up.set(1,0,0)}
 camera.lookAt(focus);camera.updateMatrixWorld();
 renderer.render(scene,camera);
 // V2's plum-to-rose backdrop is visible beyond the tilted world and under composited overlays.
 ctx.setTransform(1,0,0,1,0,0);const bg=ctx.createLinearGradient(0,0,renderW,renderH);bg.addColorStop(0,'#17132e');bg.addColorStop(.57,'#5d345e');bg.addColorStop(1,'#d982a4');ctx.fillStyle=bg;ctx.fillRect(0,0,renderW,renderH);// The final network is a horizontal geographic panel inside a vertical film.
 const scaleY=renderH/DESIGN_H,top=networkFrame.bandTop*overview*scaleY,bottom=(DESIGN_H-networkFrame.bandBottom)*overview*scaleY;ctx.save();ctx.beginPath();ctx.rect(0,top,renderW,renderH-top-bottom);ctx.clip();ctx.drawImage(renderer.domElement,0,0,renderW,renderH);ctx.restore();ctx.setTransform(renderW/DESIGN_W,0,0,renderH/DESIGN_H,0,0);
 if(!transferring)markerLabels(route.index,overview>.7,progress);drawOverlay(time,segment,progress,completed,distance,overview>.7,transferring);
}
function tick(now){if(disposed)return;if(!last)last=now;if(playing){elapsed=Math.min(timeline.duration,elapsed+(now-last)/1000);if(elapsed>=timeline.duration){playing=false;play.textContent='Replay'}}last=now;if(!recorder)render(elapsed);seek.value=String(elapsed);animation=requestAnimationFrame(tick)}
play.onclick=()=>{if(elapsed>=timeline.duration)elapsed=0;playing=!playing;play.textContent=playing?'Pause':'Play';last=0};seek.oninput=()=>{elapsed=Number(seek.value);render(elapsed)};
record.onclick=()=>{if(recorder)return;if(typeof MediaRecorder==='undefined'||!output.captureStream){status.textContent='Video recording is not supported here.';return}const mime=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));if(!mime){status.textContent='Video recording is not supported here.';return}playing=false;play.textContent='Play';record.disabled=true;quality.disabled=true;resize(Number(quality.value));render(0);const stream=output.captureStream(30),chunks=[];recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:renderW===1080?14000000:6500000});const active=recorder;active.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};active.onstop=()=>{stream.getTracks().forEach(t=>t.stop());if(disposed){recorder=null;return}const blob=new Blob(chunks,{type:mime.split(';')[0]}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Delay-Queen-Montage-${renderW}p.${mime.startsWith('video/mp4')?'mp4':'webm'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);recorder=null;record.disabled=false;quality.disabled=false;status.textContent='Video ready · saved locally';resize(720);render(elapsed)};let began=0;active.start(500);const frame=now=>{if(!began)began=now;const t=Math.min(timeline.duration,(now-began)/1000);elapsed=t;seek.value=String(t);render(t);status.textContent=`Recording ${Math.round(t/timeline.duration*100)}%`;if(t<timeline.duration&&active.state==='recording')requestAnimationFrame(frame);else if(active.state==='recording')active.stop()};requestAnimationFrame(frame)};
window.addEventListener('pagehide',()=>{disposed=true;cancelAnimationFrame(animation);if(recorder?.state==='recording')recorder.stop();scene?.traverse(x=>{x.geometry?.dispose();if(x.material)(Array.isArray(x.material)?x.material:[x.material]).forEach(m=>{for(const value of Object.values(m))if(value?.isTexture)value.dispose();m.dispose()})});shadowTexture?.dispose();ktxLoader?.dispose();renderer?.dispose()},{once:true});
init().catch(error=>{console.error(error);playing=false;status.textContent='3D renderer could not start. The existing recap is unchanged.'});
