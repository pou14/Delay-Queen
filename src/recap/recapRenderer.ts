import type {RecapData} from './recapData';
import {drawMap} from './recapMap';
import type {MontageRenderer} from './recap3d.js';
import {outcomeChart, monthlyChart, airlineChart, worstFlightChart} from './recapCharts';
import {caption,type Intensity} from './recapNarration';
import {sceneAt,type Scene} from './recapTimeline';

const W=1080,H=1920;
const ease=(x:number)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
function label(c:CanvasRenderingContext2D,text:string,x:number,y:number,size:number,color='#fff',weight=500,max=940){c.fillStyle=color;c.font=`${weight} ${size}px system-ui, sans-serif`;c.textAlign='left';c.fillText(text,x,y,max)}
function lines(c:CanvasRenderingContext2D,text:string,x:number,y:number,size:number,max=900){c.font=`500 ${size}px system-ui, sans-serif`;let line='';let row=0;for(const word of text.split(/(?<=\s)|(?=[\u3400-\u9fff])/u)){const next=line+word;if(c.measureText(next).width>max&&line){label(c,line,x,y+row*size*1.45,size,'#e8ddea',500,max);line=word;row++}else line=next}label(c,line,x,y+row*size*1.45,size,'#e8ddea',500,max)}
function bg(c:CanvasRenderingContext2D,id:string,t:number){const palettes:Record<string,[string,string,string]>={intro:['#17132e','#5d345e','#d982a4'],flights:['#221735','#7d446c','#ebaaa8'],map:['#101d31','#293c54','#6d5474'],outcomes:['#1a2636','#405e68','#ab8498'],monthly:['#201a35','#564369','#c18a9e'],delay:['#251329','#713c5a','#b96d83'],rate:['#191c37','#4c416e','#b581b6'],worst:['#281722','#72404c','#df987e'],award:['#21192a','#654966','#c59b80'],final:['#121b30','#444263','#b17a9d']};const p=palettes[id];const g=c.createLinearGradient(0,0,W,H);g.addColorStop(0,p[0]);g.addColorStop(.57,p[1]);g.addColorStop(1,p[2]);c.fillStyle=g;c.fillRect(0,0,W,H);const glow=c.createRadialGradient(850,370,0,850,370,850);glow.addColorStop(0,'#f1b7d522');glow.addColorStop(1,'#ffffff00');c.fillStyle=glow;c.fillRect(0,0,W,H);c.strokeStyle='#ffffff12';c.lineWidth=2;for(let i=0;i<9;i++){c.beginPath();c.moveTo(-100,400+i*210+(t%1)*15);c.lineTo(1200,100+i*210+(t%1)*15);c.stroke()}}
function header(c:CanvasRenderingContext2D,data:RecapData,kicker:string){label(c,'DELAY QUEEN  /  '+data.year,78,142,28,'#efc5dc',700);label(c,kicker,78,238,32,'#d9ccd9',700);c.strokeStyle='#ffffff55';c.beginPath();c.moveTo(78,275);c.lineTo(1002,275);c.stroke()}
function footer(c:CanvasRenderingContext2D,text:string){lines(c,text,78,1515,40);label(c,'抵累 QUEEN  ·  ANNUAL RECAP',78,1790,25,'#ffffff99',700)}
function formatMin(n:number,en:boolean){return en?`${Math.floor(n/60)}h ${n%60}m`:`${Math.floor(n/60)} 小時 ${n%60} 分`}
function scene(c:CanvasRenderingContext2D,data:RecapData,s:Scene,t:number,en:boolean,intensity:Intensity,logo:HTMLImageElement|null,montage:MontageRenderer|null){if(s.id==='map'&&montage){montage.render(Math.max(0,t-s.start),caption(data,s.id,intensity,en));c.drawImage(montage.canvas,0,0,W,H);return}bg(c,s.id,t);const local=Math.max(0,t-s.start),p=ease(local/1.5);c.save();c.globalAlpha*=p;c.translate(0,(1-p)*30);const tr=(zh:string,english:string)=>en?english:zh;
 if(s.id==='intro'){if(logo?.complete&&logo.naturalWidth)c.drawImage(logo,78,315,150,150);label(c,data.year,75,800,220,'#fff',800);label(c,tr('年度飛行回顧','YOUR YEAR'),78,930,74,'#f5c4dc',800);label(c,tr('抵累 Queen','IN FLIGHT'),78,1020,74,'#fff',800);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='flights'){header(c,data,tr('今年的登機紀錄','THE BOARDING RECORD'));label(c,String(Math.round(data.stats.done*p)),75,790,270,'#fff',800);label(c,tr('班已完成航班','COMPLETED FLIGHTS'),80,895,55,'#f4c6dc',700);label(c,'BOARDING  /  '+data.year,80,1100,34,'#ffffffaa',700);footer(c,data.stats.done?caption(data,s.id,intensity,en):tr('這一年沒有已完成的航班。','No completed flights were recorded this year.'))}
 if(s.id==='map'){header(c,data,tr('這一年的飛行足跡','YOUR YEAR IN ROUTES'));drawMap(c,data,local,s.duration,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='outcomes'){header(c,data,tr('年度航班結果','THE OUTCOME MIX'));outcomeChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='monthly'){header(c,data,tr('每月出發延誤','THE WAITING SEASONS'));monthlyChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='delay'){header(c,data,tr('年度等待時間','TIME SPENT WAITING'));label(c,formatMin(Math.round(data.stats.total*p),en),78,820,100,'#fff',800);label(c,tr('已知出發延誤總和','TOTAL KNOWN DEPARTURE DELAY'),78,910,31,'#f4c6dc',700);label(c,tr(`${data.stats.delayed} 班延誤航班`,`${data.stats.delayed} delayed flights`),78,1040,48,'#fff',600);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='rate'){header(c,data,tr('準時這件事','THE PUNCTUALITY REPORT'));c.strokeStyle='#ffffff30';c.lineWidth=22;c.beginPath();c.arc(540,800,260,0,Math.PI*2);c.stroke();c.strokeStyle='#f1b4d1';c.beginPath();c.arc(540,800,260,-Math.PI/2,-Math.PI/2+Math.PI*2*(data.stats.rate??0)/100*p);c.stroke();c.textAlign='center';c.font='800 160px system-ui';c.fillStyle='#fff';c.fillText(`${Math.round((data.stats.rate??0)*p)}%`,540,850);c.textAlign='left';label(c,tr(`已知出發延誤：${data.known.length} / ${data.stats.done} 班`,`Known departures: ${data.known.length} / ${data.stats.done}`),78,1210,32,'#f3d7e6');footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='worst'&&data.worst){header(c,data,tr('年度最難忘航班','THE LONGEST WAIT'));worstFlightChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='award'&&data.airline){header(c,data,tr('個人延誤榜','YOUR DELAY LEADERBOARD'));airlineChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='final'){header(c,data,tr('這一年，你飛過了','YOUR YEAR, IN REVIEW'));label(c,data.year,78,600,150,'#fff',800);const metrics:[[string,string],[string,string],[string,string],[string,string]]=[[tr('已完成','COMPLETED'),String(data.stats.done)],[tr('延誤航班','DELAYED'),data.known.length?String(data.stats.delayed):'—'],[tr('已知延誤','KNOWN DELAY'),data.known.length?formatMin(data.stats.total,en):'—'],[tr('延誤率','DELAY RATE'),data.stats.rate===null?'—':`${data.stats.rate}%`]];metrics.forEach(([k,v],i)=>{const x=78+(i%2)*460,y=830+Math.floor(i/2)*220;label(c,v,x,y,68,'#fff',800,420);label(c,k,x,y+55,27,'#edc2d9',700,420)});label(c,data.travel.missingRoutes?tr(`距離至少 ${data.travel.distanceKm.toLocaleString()} 公里（部分航線缺座標）`,`At least ${data.travel.distanceKm.toLocaleString()} km (some routes lack coordinates)`):`${data.travel.distanceKm.toLocaleString()} KM`,78,1320,32,'#eee',600);label(c,tr(`已知出發延誤：${data.known.length} / ${data.stats.done} 班`,`Known departure delays: ${data.known.length} / ${data.stats.done}`),78,1375,26,'#eee');if(data.estimated)label(c,tr('部分航班資料為估算。','Some flight data is estimated.'),78,1420,25,'#eee');if(data.flightaware)label(c,'Contains AeroAPI data © FlightAware LLC',78,1460,22,'#eee');footer(c,caption(data,s.id,intensity,en))}
 c.restore()}

// Manual cards render exactly one scene, including its final frame. No
// timeline lookup at a boundary, and no preview of the next scene.
export function renderRecapCard(canvas:HTMLCanvasElement,data:RecapData,card:Scene,local:number,en:boolean,intensity:Intensity,logo:HTMLImageElement|null,reducedMotion=false,montage:MontageRenderer|null=null){
 const c=canvas.getContext('2d');if(!c)return;
 c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';
 const time=card.start+(reducedMotion?card.duration:Math.max(0,Math.min(card.duration,local)));
 c.save();try{scene(c,data,card,time,en,intensity,logo,montage)}finally{c.restore()}
}
const transitionLayers=new WeakMap<HTMLCanvasElement,HTMLCanvasElement>();
export function renderRecap(canvas:HTMLCanvasElement,data:RecapData,scenes:Scene[],time:number,en:boolean,intensity:Intensity,logo:HTMLImageElement|null,reducedMotion=false,montage:MontageRenderer|null=null){
 const c=canvas.getContext('2d');if(!c)return;
 const current=sceneAt(scenes,time);if(!current)return;
 const local=Math.max(0,time-current.start),index=scenes.indexOf(current),previous=scenes[index-1];
 // Export is still a continuous movie. Blend once AFTER the boundary,
 // never preview the next scene then restart its clock at zero.
 const transition=.35;
 if(previous&&!reducedMotion&&local<transition){
  let layer=transitionLayers.get(canvas);
  if(!layer){layer=document.createElement('canvas');transitionLayers.set(canvas,layer)}
  if(layer.width!==canvas.width||layer.height!==canvas.height){layer.width=canvas.width;layer.height=canvas.height}
  renderRecapCard(canvas,data,previous,previous.duration,en,intensity,logo,false,montage);
  renderRecapCard(layer,data,current,local,en,intensity,logo,false,montage);
  c.save();try{c.setTransform(1,0,0,1,0,0);c.globalAlpha=ease(local/transition);c.drawImage(layer,0,0)}finally{c.restore()}
 }else renderRecapCard(canvas,data,current,local,en,intensity,logo,reducedMotion,montage);
}
