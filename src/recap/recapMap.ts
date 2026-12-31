import type {RecapData, Route} from './recapData';
import {statusColors} from '../status-colors';
import land from './natural-earth-land.json';
import {montagePlan} from './recapMontage';
import {overviewFrame,regionalFrames,regionalCamera,montageState,flightProgress,anchoredAirportLabels} from '../../experiments/recap-3d-montage/itinerary.js';

type Point=[number,number];
const W=1080;
const clamp=(n:number,a=0,b=1)=>Math.max(a,Math.min(b,n));
const smooth=(n:number)=>{const x=clamp(n);return x*x*(3-2*x)};
const color={ontime:statusColors.onTime,'minor-delay':statusColors.minorDelay,delayed:statusColors.delayed,unknown:statusColors.unknown};
function text(c:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,fill='#fff',weight=600,max=900){c.font=`${weight} ${size}px system-ui, sans-serif`;c.textAlign='left';c.fillStyle=fill;c.fillText(s,x,y,max)}
function routePoint(route:Route,t:number):Point {const n=clamp(t)*(route.points.length-1),i=Math.min(route.points.length-2,Math.floor(n)),p=n-i,a=route.points[i],b=route.points[i+1];return [a[0]+(b[0]-a[0])*p,a[1]+(b[1]-a[1])*p]}
function heading(a:Point,b:Point){return Math.atan2((b[0]-a[0])*Math.cos((a[1]+b[1])*Math.PI/360),b[1]-a[1])}
function wrap(x:number){return ((x+540)%360)-180}
/** The camera is centered on a point on the real great-circle path. */
export function chaseState(route:Route,progress:number){const point=routePoint(route,progress),before=routePoint(route,Math.max(0,progress-.012)),after=routePoint(route,Math.min(1,progress+.012));const angle=heading(before,after);const ahead=progress>=.999?angle:heading(point,routePoint(route,Math.min(1,progress+.05)));const bank=clamp(wrap((ahead-angle)*180/Math.PI)/45,-1,1);return {point,angle,bank}}
function plane(c:CanvasRenderingContext2D,x:number,y:number,bank:number,bearing:number){
 c.save();c.translate(x,y);c.rotate(bearing+bank*.14);c.shadowColor='#0008';c.shadowBlur=28;c.shadowOffsetY=16;
 // Swept wings, body, and tail are drawn as a single rear-facing aircraft.
 const wing=c.createLinearGradient(0,-80,0,110);wing.addColorStop(0,'#eef5ff');wing.addColorStop(.65,'#e4d7ef');wing.addColorStop(1,'#b49cdd');c.fillStyle=wing;c.strokeStyle='#e5f3f7';c.lineWidth=3;
 c.beginPath();c.moveTo(-18,-54);c.lineTo(-210,50);c.lineTo(-208,77);c.lineTo(-27,39);c.lineTo(-42,108);c.lineTo(-93,142);c.lineTo(-90,158);c.lineTo(-13,146);c.lineTo(0,164);c.lineTo(13,146);c.lineTo(90,158);c.lineTo(93,142);c.lineTo(42,108);c.lineTo(27,39);c.lineTo(208,77);c.lineTo(210,50);c.lineTo(18,-54);c.closePath();c.fill();c.stroke();
 c.shadowBlur=0;c.shadowOffsetY=0;const body=c.createLinearGradient(-25,0,25,0);body.addColorStop(0,'#d8c8e1');body.addColorStop(.4,'#fff');body.addColorStop(1,'#e6d3e1');c.fillStyle=body;c.beginPath();c.moveTo(0,-156);c.bezierCurveTo(-22,-150,-27,-75,-22,-8);c.lineTo(-14,111);c.lineTo(0,155);c.lineTo(14,111);c.lineTo(22,-8);c.bezierCurveTo(27,-75,22,-150,0,-156);c.fill();
 c.fillStyle='#67547b';c.beginPath();c.moveTo(-12,-100);c.lineTo(0,-125);c.lineTo(12,-100);c.closePath();c.fill();c.fillStyle='#d68cae';c.fillRect(-5,43,10,52);c.strokeStyle='#ffffffaa';c.lineWidth=2;c.beginPath();c.moveTo(-165,54);c.lineTo(-55,20);c.moveTo(165,54);c.lineTo(55,20);c.stroke();c.restore();
}
const options={width:1080,height:1920,fov:39};
function makePlan(data:RecapData){const plan=montagePlan(data);return {...plan,network:overviewFrame(plan.routes,options)!,frames:regionalFrames(plan.routes,options)}}
const cached=new WeakMap<RecapData,ReturnType<typeof makePlan>>();
export function drawMap(c:CanvasRenderingContext2D,data:RecapData,t:number,duration:number,en:boolean){
 if(!data.routes.length)return;
 let plan=cached.get(data);if(!plan){plan=makePlan(data);cached.set(data,plan)}
 const {timeline,routes,network,frames}=plan,time=Math.min(t,timeline.duration),state=montageState(timeline,time)!;
 const pose=regionalCamera(timeline,time,frames,network,0)!,center=pose.position[0],lat=-pose.position[2],scale=1920/(2*pose.position[1]*Math.tan(39*Math.PI/360));
 const overview=time>=timeline.overviewStart,progress=flightProgress(state.local),route=state.segment.route;
 const project=(p:Point):Point=>[540+(p[0]-center)*scale,960-(p[1]-lat)*scale];
 const colors={ontime:color.ontime,minorDelay:color['minor-delay'],delayed:color.delayed,unknown:color.unknown};
 c.save();c.beginPath();c.roundRect(48,320,984,1190,32);c.clip();c.fillStyle='#e6d9ef';c.fillRect(48,320,984,1190);
 for(const ring of land){
  if(!ring.length)continue;
  const shift=360*Math.round((center-ring[0][0])/360);
  for(const offset of [shift-360,shift,shift+360]){
   c.beginPath();let prev:Point|null=null;
   for(const p of ring){const v=project([p[0]+offset,p[1]]);if(!prev||Math.abs(v[0]-prev[0])>180*scale)c.moveTo(...v);else c.lineTo(...v);prev=v}
   c.closePath();c.fillStyle='#faf9f6';c.fill();c.strokeStyle='#c7becb';c.lineWidth=1.5;c.stroke();
  }
 }
 for(const [i,r] of routes.entries()){
  const amount=overview||i<state.index?1:i===state.index&&!state.transferring?progress:0;if(amount<=0)continue;
  const n=amount*(r.points.length-1),end=Math.floor(n);
  c.beginPath();for(let j=0;j<=end;j++){const p=project(r.points[j]);if(j)c.lineTo(...p);else c.moveTo(...p)}
  if(end<r.points.length-1){const a=r.points[end],b=r.points[end+1],u=n-end;c.lineTo(...project([a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u]))}
  c.strokeStyle=colors[r.tier];c.lineWidth=5;c.lineCap='round';c.stroke();
 }
 const shown=overview?routes:routes.slice(0,state.index+1),markers=new Map<string,Point>();
 for(const r of shown){markers.set(r.from,r.points[0]);markers.set(r.to,r.points.at(-1)!)}
 const airportPoints:{code:string;x:number;y:number;priority:number}[]=[];
 for(const [code,p] of markers){
  const [x,y]=project(p);if(x<60||x>1020||y<340||y>1490)continue;
  c.fillStyle='#fffaf6';c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fill();c.fillStyle='#a55f92';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill();
  airportPoints.push({code,x,y,priority:code===route.from||code===route.to?1:0});
 }
 for(const p of anchoredAirportLabels(airportPoints,{left:60,right:1020,top:340,bottom:1490,scale:1.5})){
  c.save();c.strokeStyle='#c77a9fb0';c.lineWidth:1.5;c.beginPath();c.moveTo(p.pinX,p.pinY);c.lineTo(p.x,p.y+p.h);c.stroke();
  c.beginPath();c.roundRect(p.x,p.y,p.w,p.h,10);c.fillStyle='#fffafc';c.fill();c.strokeStyle='#e99aba';c.lineWidth:2;c.stroke();c.font='800 22px ui-monospace, monospace';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#53384f';c.fillText(p.code,p.x+p.w/2,p.y+p.h/2,p.w-18);c.restore();
 }
 if(!overview&&!state.transferring&&time>=state.segment.start){
  const n=progress*(route.points.length-1),i=Math.min(route.points.length-2,Math.floor(n)),a=route.points[i],b=route.points[i+1],u=n-i,p=project([a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u]);
  c.save();c.translate(...p);c.scale(.25,.25);plane(c,0,0,0,Math.atan2(b[0]-a[0],b[1]-a[1]));c.restore();
 }
 c.restore();
 const count=state.completed;
 const distance=overview?data.travel.distanceKm:routes.slice(0,count).reduce((s,r)=>s+r.distance,0)+(state.transferring?0:route.distance*progress);
 if(overview)text(c,en?'YOUR YEAR IN ROUTES':'年度飛行足跡',70,1575,52,'#fff',800);
 else {
  const badge=(code:string,cx:number)=>{c.save();c.font='800 42px ui-monospace, monospace';const w=Math.ceil(c.measureText(code).width)+32;c.fillStyle='#fffafc';c.strokeStyle='#e99aba';c.lineWidth=3;c.beginPath();c.roundRect(cx-w/2,1518,w,64,14);c.fill();c.stroke();c.textAlign='center';c.textBaseline='middle';c.fillStyle='#53384f';c.fillText(code,cx,1550);c.restore()};
  badge(route.from,145);text(c,'→',230,1570,43,'#f9d0e2',800);badge(route.to,355);
 }
 text(c,`${count} / ${routes.length}  ·  ${Math.round(distance).toLocaleString()} KM`,70,1650,41,'#f4d0de',800);
 text(c,en?'Illustrative routes, not flight tracks · Natural Earth / OurAirports':'示意航線，非實際航跡 · Natural Earth / OurAirports',68,1710,25,'#ffffffb8',500,945);
}
