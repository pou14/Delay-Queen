import type {RecapData, Route} from './recapData';
import {statusColors} from '../status-colors';
import land from './natural-earth-land.json';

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
 const wing=c.createLinearGradient(0,-80,0,110);wing.addColorStop(0,'#eef5ff');wing.addColorStop(.65,'#a9bdcd');wing.addColorStop(1,'#61798e');c.fillStyle=wing;c.strokeStyle='#e5f3f7';c.lineWidth=3;
 c.beginPath();c.moveTo(-18,-54);c.lineTo(-210,50);c.lineTo(-208,77);c.lineTo(-27,39);c.lineTo(-42,108);c.lineTo(-93,142);c.lineTo(-90,158);c.lineTo(-13,146);c.lineTo(0,164);c.lineTo(13,146);c.lineTo(90,158);c.lineTo(93,142);c.lineTo(42,108);c.lineTo(27,39);c.lineTo(208,77);c.lineTo(210,50);c.lineTo(18,-54);c.closePath();c.fill();c.stroke();
 c.shadowBlur=0;c.shadowOffsetY=0;const body=c.createLinearGradient(-25,0,25,0);body.addColorStop(0,'#788fa3');body.addColorStop(.4,'#fff');body.addColorStop(1,'#9cb2c3');c.fillStyle=body;c.beginPath();c.moveTo(0,-156);c.bezierCurveTo(-22,-150,-27,-75,-22,-8);c.lineTo(-14,111);c.lineTo(0,155);c.lineTo(14,111);c.lineTo(22,-8);c.bezierCurveTo(27,-75,22,-150,0,-156);c.fill();
 c.fillStyle='#67547b';c.beginPath();c.moveTo(-12,-100);c.lineTo(0,-125);c.lineTo(12,-100);c.closePath();c.fill();c.fillStyle='#d68cae';c.fillRect(-5,43,10,52);c.strokeStyle='#ffffffaa';c.lineWidth=2;c.beginPath();c.moveTo(-165,54);c.lineTo(-55,20);c.moveTo(165,54);c.lineTo(55,20);c.stroke();c.restore();
}
function hero(c:CanvasRenderingContext2D,route:Route,t:number,en:boolean){
 const progress=smooth((t-1)/7.3),state=chaseState(route,progress),[lon,lat]=state.point,latScale=Math.max(.25,Math.cos(lat*Math.PI/180));
 const sky=c.createLinearGradient(0,260,0,1400);sky.addColorStop(0,'#12223c');sky.addColorStop(.38,'#496682');sky.addColorStop(.60,'#7b8293');sky.addColorStop(1,'#182c40');c.fillStyle=sky;c.fillRect(0,270,1080,1110);
 const glow=c.createRadialGradient(530,570,20,530,570,520);glow.addColorStop(0,'#eacac44b');glow.addColorStop(1,'#ffffff00');c.fillStyle=glow;c.fillRect(0,300,1080,750);
 c.save();c.beginPath();c.rect(0,560,1080,800);c.clip();const sea=c.createLinearGradient(0,560,0,1360);sea.addColorStop(0,'#627e89');sea.addColorStop(.24,'#314f5b');sea.addColorStop(1,'#112a38');c.fillStyle=sea;c.fillRect(0,560,1080,800);
 const project=(p:Point):Point=>{const east=wrap(p[0]-lon)*latScale,north=p[1]-lat;const right=east,forward=north;const perspective=clamp(1/(1+Math.max(-20,forward)*.018),.24,1.55);return [540+right*16*perspective,1120-forward*13*perspective]};
 // Coastlines slide under a fixed north-up camera. Segments crossing the seam are lifted.
 c.strokeStyle='#d0e6d0a0';c.lineWidth=2.5;c.shadowColor='#a5dfd4';c.shadowBlur=5;for(const ring of land){c.beginPath();let prev:Point|null=null;for(const item of ring){const p=project([item[0],item[1]]);if(!prev||Math.abs(p[0]-prev[0])>450||Math.abs(p[1]-prev[1])>400)c.moveTo(...p);else c.lineTo(...p);prev=p}c.stroke()}c.shadowBlur=0;
 const drawPath=(from:number,to:number,stroke:string,width:number)=>{c.strokeStyle=stroke;c.lineWidth=width;c.lineJoin='round';c.lineCap='round';c.beginPath();let prior:Point|null=null;for(let i=0;i<=100;i++){const p=project(routePoint(route,from+(to-from)*i/100));if(!prior||Math.abs(p[0]-prior[0])>450||Math.abs(p[1]-prior[1])>400)c.moveTo(...p);else c.lineTo(...p);prior=p}c.stroke()};
 drawPath(0,1,'#e4eff055',5);c.shadowBlur=25;c.shadowColor=color[route.tier];drawPath(0,progress,color[route.tier],9);c.shadowBlur=0;
 for(const p of [route.points[0],route.points[route.points.length-1]]){const [x,y]=project(p);c.fillStyle='#f7fff5';c.beginPath();c.arc(x,y,9,0,Math.PI*2);c.fill()}c.restore();
 // Haze and contrails reinforce depth while the camera keeps the aircraft in frame.
 const haze=c.createLinearGradient(0,550,0,780);haze.addColorStop(0,'#dce4e477');haze.addColorStop(1,'#dce4e400');c.fillStyle=haze;c.fillRect(0,540,1080,240);
 c.save();c.translate(540,1120);c.rotate(state.angle);c.strokeStyle='#e7fbff50';c.lineWidth=8;c.beginPath();c.moveTo(-67,75);c.lineTo(-190,310);c.moveTo(67,75);c.lineTo(190,310);c.stroke();c.restore();
 plane(c,540,1120,state.bank,state.angle);
 text(c,route.flight.origin||'—',90,660,64,'#fff',800);text(c,route.flight.destination||'—',842,660,64,'#fff',800,150);
 text(c,en?'DEPARTURE':'出發',90,705,24,'#e8f1f4b8',700);text(c,en?'ARRIVAL':'抵達',842,705,24,'#e8f1f4b8',700,150);
 text(c,`${route.flight.date}  ·  ${route.flight.number}`,90,1382,31,'#fff',700);const delay=route.flight.departure_delay;const status=en?({ontime:'On time','minor-delay':'Minor delay',delayed:'Delayed',unknown:'Unknown'}[route.tier]):({ontime:'準時','minor-delay':'輕微延誤',delayed:'延誤',unknown:'待確認'}[route.tier]);text(c,`${status}${typeof delay!=='number'||!Number.isFinite(delay)?'':` · ${delay} ${en?'min':'分'}`}`,90,1430,28,'#d7eff0');
}
function overview(c:CanvasRenderingContext2D,data:RecapData,t:number,duration:number,en:boolean){
 const routes=data.routes,progress=clamp((t-1)/Math.max(1,duration-5)),reveal=progress*routes.length;
 c.save();c.beginPath();c.roundRect(48,320,984,790,32);c.clip();const sea=c.createLinearGradient(0,320,0,1110);sea.addColorStop(0,'#182d41');sea.addColorStop(1,'#254453');c.fillStyle=sea;c.fillRect(48,320,984,790);
 const project=([lon,lat]:Point):Point=>[540+wrap(lon)*2.55,710-lat*3.6];c.strokeStyle='#9bc3ba60';c.lineWidth=2;for(const ring of land){c.beginPath();let prev:Point|null=null;for(const item of ring){const p=project([item[0],item[1]]);if(!prev||Math.abs(p[0]-prev[0])>450)c.moveTo(...p);else c.lineTo(...p);prev=p}c.stroke()}
 for(let index=0;index<routes.length;index++){const route=routes[index],amount=clamp(reveal-index);if(!amount)continue;const count=Math.ceil(amount*(route.points.length-1));c.strokeStyle=color[route.tier];c.lineWidth=5;c.lineCap='round';c.beginPath();let previous:Point|null=null;for(let i=0;i<=count;i++){const p=project(route.points[i]);const offset=({ontime:-7,'minor-delay':-2.5,delayed:2.5,unknown:7})[route.tier]*Math.sin(Math.PI*i/(route.points.length-1));p[1]+=offset;if(!previous||Math.abs(p[0]-previous[0])>450)c.moveTo(...p);else c.lineTo(...p);previous=p}c.stroke();if(amount>=1){for(const p of [route.points[0],route.points.at(-1)!]){const [x,y]=project(p);c.fillStyle='#e8fff4';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill()}}}c.restore();
 const stats:[[string,string],[string,string],[string,string],[string,string]]=[[en?'FLIGHTS':'已完成',String(data.stats.done)],[en?'AIRPORTS':'機場',String(data.travel.airports)],[en?'CITIES':'城市',String(data.travel.cities)],[en?'COUNTRIES':'國家',String(data.travel.countries)]];
 stats.forEach(([k,v],i)=>{const x=70+i*245;text(c,v,x,1208,63,'#fff',800,220);text(c,k,x,1247,29,'#c7dcdb',700,220)});
 const d=data.travel.distanceKm.toLocaleString();text(c,`${data.travel.missingRoutes?(en?'≥ ':'至少 '):''}${d} KM`,70,1332,60,'#f4d0de',800);if(data.travel.missingRoutes)text(c,en?'Some routes lack coordinates':'部分航線缺少座標',70,1370,23,'#e7dddd');
 const labels=en?['On time','Minor','Delayed','Unknown']:['準時','輕微','延誤','未知'];Object.values(color).forEach((v,i)=>{c.fillStyle=v;c.beginPath();c.arc(82+i*235,1416,7,0,Math.PI*2);c.fill();text(c,labels[i],99+i*235,1424,29,'#e1ebec',600,210)});
}
export function drawMap(c:CanvasRenderingContext2D,data:RecapData,t:number,duration:number,en:boolean){
 const heroEnd=8.8,blend=smooth((t-heroEnd)/1.4);if(blend<1){c.save();c.globalAlpha*=1-blend;hero(c,data.routes[0],t,en);c.restore()}if(blend){c.save();c.globalAlpha*=blend;overview(c,data,t-heroEnd,duration-heroEnd,en);c.restore()}
 text(c,en?'Illustrative routes, not flight tracks · Natural Earth / OurAirports':'示意航線，非實際航跡 · Natural Earth / OurAirports',68,1474,27,'#ffffffb8',500,945);
}
