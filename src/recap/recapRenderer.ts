import type {RecapData} from './recapData';
import {drawMap} from './recapMap';
import type {MontageRenderer} from './recap3d.js';
import {outcomeChart, monthlyChart, airlineChart, worstFlightChart} from './recapCharts';
import {journeyArt,favoritesArt,recoveryArt,delayArt,luckArt} from './recapStoryArt';
import {caption,type Intensity} from './recapNarration';
import {sceneAt,type Scene} from './recapTimeline';
import {globeViewport} from './recapGlobeViewport.js';

const W=1080,H=1920;
const ease=(x:number)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
// Share the actual scene entrance opacity, not a separate logo animation.
// The faster 3D entrance preserves the approved flight montage pacing.
export function recapEntrance(local:number,mapped3d=false){return ease(local/(mapped3d?.35:1.5))}
export function recapLogoFrame(local:number,mapped3d=false){
 return {x:862,y:96,size:120,opacity:recapEntrance(local,mapped3d)};
}
function drawRecapLogo(c:CanvasRenderingContext2D,logo:HTMLImageElement|null,local:number,mapped3d:boolean){
 if(!logo?.complete||!logo.naturalWidth)return;
 const frame=recapLogoFrame(local,mapped3d);
 c.globalAlpha=frame.opacity;
 c.drawImage(logo,frame.x,frame.y,frame.size,frame.size);
}
function label(c:CanvasRenderingContext2D,text:string,x:number,y:number,size:number,color='#fff',weight=500,max=940){c.fillStyle=color;c.font=`${weight} ${size}px system-ui, sans-serif`;c.textAlign='left';c.fillText(text,x,y,max)}
function lines(c:CanvasRenderingContext2D,text:string,x:number,y:number,size:number,max=900){c.font=`500 ${size}px system-ui, sans-serif`;let line='';let row=0;for(const word of text.split(/(?<=\s)|(?=[\u3400-\u9fff])/u)){const next=line+word;if(c.measureText(next).width>max&&line){label(c,line,x,y+row*size*1.45,size,'#e8ddea',500,max);line=word;row++}else line=next}label(c,line,x,y+row*size*1.45,size,'#e8ddea',500,max)}
function bg(c:CanvasRenderingContext2D,id:string,t:number){const palettes:Record<string,[string,string,string]>={intro:['#17132e','#5d345e','#d982a4'],flights:['#221735','#7d446c','#ebaaa8'],map:['#101d31','#293c54','#6d5474'],outcomes:['#1a2636','#405e68','#ab8498'],monthly:['#201a35','#564369','#c18a9e'],delay:['#251329','#713c5a','#b96d83'],rate:['#191c37','#4c416e','#b581b6'],worst:['#281722','#72404c','#df987e'],award:['#21192a','#654966','#c59b80'],achievements:['#241832','#644271','#d79ab1'],final:['#21152f','#71416d','#d88aa7']};const p=palettes[id]??palettes[id==='journey'?'map':id==='favorites'?'flights':id==='recovery'?'outcomes':'rate'];const g=c.createLinearGradient(0,0,W,H);g.addColorStop(0,p[0]);g.addColorStop(.57,p[1]);g.addColorStop(1,p[2]);c.fillStyle=g;c.fillRect(0,0,W,H);const glow=c.createRadialGradient(850,370,0,850,370,850);glow.addColorStop(0,'#f1b7d522');glow.addColorStop(1,'#ffffff00');c.fillStyle=glow;c.fillRect(0,0,W,H);c.strokeStyle='#ffffff12';c.lineWidth=2;for(let i=0;i<9;i++){c.beginPath();c.moveTo(-100,400+i*210+(t%1)*15);c.lineTo(1200,100+i*210+(t%1)*15);c.stroke()}}
function header(c:CanvasRenderingContext2D,data:RecapData,kicker:string){label(c,'DELAY QUEEN  /  '+data.year,78,142,28,'#efc5dc',700);label(c,kicker,78,238,32,'#d9ccd9',700);c.strokeStyle='#ffffff55';c.beginPath();c.moveTo(78,275);c.lineTo(1002,275);c.stroke()}
function footer(c:CanvasRenderingContext2D,text:string){lines(c,text,78,1515,40);label(c,'抵累 QUEEN  ·  ANNUAL RECAP',78,1790,25,'#ffffff99',700)}
function formatMin(n:number,en:boolean){return en?`${Math.floor(n/60)}h ${n%60}m`:`${Math.floor(n/60)} 小時 ${n%60} 分`}
function scene(c:CanvasRenderingContext2D,data:RecapData,s:Scene,t:number,en:boolean,intensity:Intensity,montage:MontageRenderer|null){const local=Math.max(0,t-s.start);if(s.id==='map'&&montage){montage.render(local,caption(data,s.id,intensity,en));const p=recapEntrance(local,true);if(p<1){c.fillStyle='#21172d';c.fillRect(0,0,W,H)}c.save();try{c.globalAlpha=p;c.drawImage(montage.canvas,0,0,W,H)}finally{c.restore()}return}bg(c,s.id,t);const p=recapEntrance(local);c.save();c.globalAlpha*=p;c.translate(0,(1-p)*30);const tr=(zh:string,english:string)=>en?english:zh;
 if(s.id==='intro'){label(c,data.year,75,800,220,'#fff',800);label(c,tr('年度飛行回顧','YOUR YEAR'),78,930,74,'#f5c4dc',800);label(c,tr('抵累 Queen','IN FLIGHT'),78,1020,74,'#fff',800);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='flights'){header(c,data,tr('今年的登機紀錄','THE BOARDING RECORD'));label(c,String(Math.round(data.stats.done*p)),75,790,270,'#fff',800);label(c,tr('班已完成航班','COMPLETED FLIGHTS'),80,895,55,'#f4c6dc',700);label(c,tr(`年度紀錄共 ${data.records.length} 班（含未完成）`,`${data.records.length} DIARY FLIGHTS · INCLUDING UNCOMPLETED`),80,1040,33,'#f4c6dc',650,930);label(c,'BOARDING  /  '+data.year,80,1100,34,'#ffffffaa',700);footer(c,data.stats.done?caption(data,s.id,intensity,en):tr('這一年沒有已完成的航班。','No completed flights were recorded this year.'))}
 if(s.id==='map'){header(c,data,tr('這一年的飛行足跡','YOUR YEAR IN ROUTES'));drawMap(c,data,local,s.duration,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='journey'){header(c,data,tr('空中人生','LIFE IN TRANSIT'));journeyArt(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='favorites'){header(c,data,tr('熟到不能再熟','FREQUENT FLYER ENERGY'));favoritesArt(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='recovery'){header(c,data,tr('空中補救大師','THE COMEBACK'));recoveryArt(c,data,local,en);footer(c,data.insights.recovered>0?caption(data,s.id,intensity,en):tr('這次沒有追回時間，下次再努力。','No recorded time recovered this year.'))}
 if(s.id==='luck'){header(c,data,tr('人品調查局','THE LUCK REPORT'));luckArt(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='outcomes'){header(c,data,tr('年度航班結果','THE OUTCOME MIX'));outcomeChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='monthly'){header(c,data,tr('每月出發延誤','THE WAITING SEASONS'));monthlyChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='delay'){header(c,data,tr('今年浪費的生命','TIME YOU COULD HAVE HAD'));delayArt(c,data,local,en);footer(c,data.stats.total?caption(data,s.id,intensity,en):tr('今年沒有記錄到出發延誤。','No recorded departure delay this year.'))}
 if(s.id==='rate'){header(c,data,tr('準時這件事','THE PUNCTUALITY REPORT'));c.strokeStyle='#ffffff30';c.lineWidth=22;c.beginPath();c.arc(540,800,260,0,Math.PI*2);c.stroke();c.strokeStyle='#f1b4d1';c.beginPath();c.arc(540,800,260,-Math.PI/2,-Math.PI/2+Math.PI*2*(data.stats.rate??0)/100*p);c.stroke();c.textAlign='center';c.font='800 160px system-ui';c.fillStyle='#fff';c.fillText(`${Math.round((data.stats.rate??0)*p)}%`,540,850);c.textAlign='left';label(c,tr(`已知出發延誤：${data.known.length} / ${data.stats.done} 班`,`Known departures: ${data.known.length} / ${data.stats.done}`),78,1210,32,'#f3d7e6');footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='worst'&&data.worst){header(c,data,tr('年度最難忘航班','THE LONGEST WAIT'));worstFlightChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='award'&&data.airline){header(c,data,tr('被雷次數排行榜','MOST DELAYED FLIGHTS'));airlineChart(c,data,local,en);footer(c,caption(data,s.id,intensity,en))}
 if(s.id==='achievements'){
  header(c,data,tr('年度成就收藏','THE ACHIEVEMENT COLLECTION'));
  const collection=data.achievements,items=collection?.items??[],page=s.page??0,pages=Math.max(1,Math.ceil(items.length/6));
  label(c,tr('今年解鎖','UNLOCKED THIS YEAR'),78,360,34,'#f2c5dd',700);
  label(c,String(collection?.levels??0),74,548,176,'#fff',800,300);
  label(c,tr('枚新勳章','NEW MEDALS'),410,530,40,'#f4c5df',800,550);
  label(c,tr(`${items.length} 項成就 · ${page+1}/${pages}`,`${items.length} achievements · ${page+1}/${pages}`),78,610,31,'#f4e4ef',600);
  const visible=items.slice(page*6,page*6+6);
  visible.forEach((item,i)=>{
   const x=78+(i%2)*478,y=680+Math.floor(i/2)*254,w=446,h=230,show=ease((local-.18*i)/.65);
   c.save();c.globalAlpha*=show;c.translate(0,(1-show)*22);
   c.fillStyle='#ffffff15';c.strokeStyle='#ffffff36';c.lineWidth=2;c.beginPath();c.roundRect(x,y,w,h,26);c.fill();c.stroke();
   c.fillStyle=item.tier.background;c.beginPath();c.arc(x+61,y+61,38,0,Math.PI*2);c.fill();
   label(c,item.icon,x+31,y+79,48,'#fff',600,66);
   label(c,tr(item.name,item.englishName),x+26,y+141,36,'#fff',750,w-52);
   label(c,tr(`Lv.${item.level} · ${item.tier.name}`,`Lv.${item.level} · ${['Bronze','Silver','Gold','Diamond','Queen'][item.level-1]}`),x+26,y+183,27,'#f1d6e8',650,w-52);
   label(c,`+${item.levels.length}`,x+w-102,y+77,40,'#f4c6df',800,78);c.restore();
  });
  if(!visible.length){label(c,'✦',78,925,140,'#f1c4df',500);label(c,tr('今年沒有新解鎖的成就','No new unlocks this year'),78,1030,48,'#fff',750);label(c,tr('收藏仍然保留，下次繼續。','Your existing collection is still yours.'),78,1100,34,'#efdaea',500)}
  lines(c,caption(data,s.id,intensity,en),78,1515,36);
  label(c,tr('依成就實際解鎖日期統計（台灣時間）','Based on recorded unlock dates (Taiwan time)'),78,1690,25,'#f1d7e7',500);
  label(c,'抵累 QUEEN  ·  ANNUAL RECAP',78,1790,25,'#ffffff99',700);
 }
 if(s.id==='final'){
  label(c,'DELAY QUEEN  /  '+data.year,78,140,29,'#f4cbe2',800);
  label(c,tr('年度飛行回顧','YOUR YEAR IN FLIGHT'),78,255,62,'#fff',800);
  label(c,tr('飛過世界，也等過世界。','THE JOURNEY. THE WAIT. THE MEMORIES.'),78,322,33,'#f4d0e4',600);
  const metrics:[string,string][]=[
   [tr('完成航班','FLIGHTS'),String(data.stats.done)],
   [tr('延誤航班','DELAYED'),data.known.length?String(data.stats.delayed):'—'],
   [tr('已知延誤','KNOWN DELAY'),data.known.length?formatMin(data.stats.total,en):'—'],
   [tr('延誤率','DELAY RATE'),data.stats.rate===null?'—':`${data.stats.rate}%`],
   [tr('估算飛行距離','DISTANCE'),`${data.travel.missingRoutes?'≥ ':''}${data.travel.distanceKm.toLocaleString()} km`],
   data.achievements!==null?[tr('新解鎖勳章','NEW MEDALS'),String(data.achievements.levels)]:[tr('造訪機場','AIRPORTS'),String(data.travel.airports)]
  ];
  metrics.forEach(([k,v],i)=>{const x=78+(i%2)*478,y=390+Math.floor(i/2)*220;const show=ease((local-i*.12)/.65);c.save();c.globalAlpha*=show;c.fillStyle='#ffffff15';c.strokeStyle='#ffffff30';c.lineWidth=2;c.beginPath();c.roundRect(x,y,446,194,24);c.fill();c.stroke();label(c,k,x+24,y+48,27,'#f3cde3',750,398);label(c,v,x+24,y+132,67,'#fff',800,398);c.restore()});
  c.strokeStyle='#f2cde180';c.setLineDash([12,12]);c.beginPath();c.moveTo(78,1090);c.lineTo(1002,1090);c.stroke();c.setLineDash([]);
  label(c,tr('下次登機見。','SEE YOU AT THE GATE.'),78,1195,61,'#fff',800);
  lines(c,caption(data,s.id,intensity,en),78,1285,40);
  label(c,tr(`已知出發延誤：${data.known.length} / ${data.stats.done} 班`,`Known departures: ${data.known.length} / ${data.stats.done}`),78,1480,27,'#f3deeb',500);
  if(data.travel.missingRoutes)label(c,tr('部分航線缺少座標，距離僅為下限。','Missing coordinates: distance is a lower bound.'),78,1530,25,'#f3deeb',500);
  if(data.estimated)label(c,tr('部分航班資料為估算。','Some flight data is estimated.'),78,1580,25,'#f3deeb',500);
  if(data.flightaware)label(c,'Contains AeroAPI data © FlightAware LLC',78,1630,22,'#f3deeb',500);
  if(data.aerodatabox)label(c,'Flight data source: AeroDataBox',78,1670,22,'#f3deeb',500);
  label(c,'抵累 QUEEN  ·  ANNUAL RECAP',78,1790,25,'#ffffffaa',700);
 }
 c.restore()}

// Manual cards render exactly one scene, including its final frame. No
// timeline lookup at a boundary, and no preview of the next scene.
// Playback only: draw the native-aspect globe, then place the existing logo
// using the same uniform overlay scale. Export still uses renderRecapCard.
export function renderRecapMapViewport(canvas:HTMLCanvasElement,data:RecapData,card:Scene,local:number,en:boolean,intensity:Intensity,logo:HTMLImageElement|null,reducedMotion:boolean,montage:MontageRenderer,clearance=0){
 const c=canvas.getContext('2d');if(!c)return;
 const elapsed=reducedMotion?card.duration:Math.max(0,Math.min(card.duration,local));
 montage.resize(canvas.width,canvas.height,clearance);
 montage.render(elapsed,caption(data,'map',intensity,en));
 const p=recapEntrance(elapsed,true);
 c.save();try{
  c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';
  c.fillStyle='#21172d';c.fillRect(0,0,canvas.width,canvas.height);
  c.globalAlpha=p;c.drawImage(montage.canvas,0,0,canvas.width,canvas.height);
  const layout=globeViewport(canvas.width,canvas.height,clearance),scale=layout.scale/1.5;
  c.setTransform(scale,0,0,scale,layout.x*layout.scale,layout.top*layout.scale);
  drawRecapLogo(c,logo,elapsed,true);
 }finally{c.restore()}
}
export function renderRecapCard(canvas:HTMLCanvasElement,data:RecapData,card:Scene,local:number,en:boolean,intensity:Intensity,logo:HTMLImageElement|null,reducedMotion=false,montage:MontageRenderer|null=null){
 const c=canvas.getContext('2d');if(!c)return;
 c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';
 const time=card.start+(reducedMotion?card.duration:Math.max(0,Math.min(card.duration,local)));
 c.save();try{scene(c,data,card,time,en,intensity,montage)}finally{c.restore()}
 // Match the scene's opacity exactly, with fixed logo coordinates.
 // Completed PNGs and reduced-motion playback use the settled final time.
 c.save();try{drawRecapLogo(c,logo,time-card.start,card.id==='map'&&!!montage)}finally{c.restore()}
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
