import type {RecapData} from './recapData';
type C=CanvasRenderingContext2D;
type Icon='plane'|'globe'|'film'|'moon'|'briefcase'|'clock'|'trophy'|'calendar'|'route'|'trend';
const pink='#f7c7df',mint='#b9f1d9',white='#fff',muted='#e7dce9';
const ease=(n:number)=>{const p=Math.max(0,Math.min(1,n));return p*p*(3-2*p)};
const tr=(en:boolean,zh:string,eng:string)=>en?eng:zh;
function txt(c:C,s:string,x:number,y:number,size=36,color=white,weight=650,max=920,align:CanvasTextAlign='left'){c.fillStyle=color;c.font=`${weight} ${size}px system-ui, sans-serif`;c.textAlign=align;c.fillText(s,x,y,max);c.textAlign='left'}
function center(c:C,s:string,x:number,y:number,size=36,color=white,weight=650,max=920){txt(c,s,x,y,size,color,weight,max,'center')}
function panel(c:C,x:number,y:number,w:number,h:number,fill='#ffffff12'){c.fillStyle=fill;c.strokeStyle='#ffffff2b';c.lineWidth=2;c.beginPath();c.roundRect(x,y,w,h,30);c.fill();c.stroke()}
function line(c:C,x:number,y:number,a:number,b:number){c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke()}
function dot(c:C,x:number,y:number,r:number,color:string){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
function bar(c:C,x:number,y:number,w:number,h:number,p:number,color:string){c.fillStyle='#ffffff19';c.beginPath();c.roundRect(x,y,w,h,h/2);c.fill();const width=w*Math.max(0,Math.min(1,p));if(width>0){c.fillStyle=color;c.beginPath();c.roundRect(x,y,width,h,Math.min(h/2,width/2));c.fill()}}
function icon(c:C,kind:Icon,x:number,y:number,size:number,color=pink){
 c.save();c.translate(x,y);c.scale(size/64,size/64);c.lineCap='round';c.lineJoin='round';c.strokeStyle=color;c.fillStyle=color;c.lineWidth=3.4;
 const path=(points:number[][],close=false)=>{c.beginPath();points.forEach(([a,b],i)=>i?c.lineTo(a,b):c.moveTo(a,b));if(close)c.closePath();c.stroke()};
 const rect=(a:number,b:number,w:number,h:number,r=4)=>{c.beginPath();c.roundRect(a,b,w,h,r);c.stroke()};
 const circle=(a:number,b:number,r:number)=>{c.beginPath();c.arc(a,b,r,0,Math.PI*2);c.stroke()};
 // Nose points right; wings sweep backward toward the tail on the left.
 if(kind==='plane'){path([[61,32],[55,27],[40,27],[24,5],[16,5],[25,27],[12,27],[6,19],[2,19],[6,32],[2,45],[6,45],[12,37],[25,37],[16,59],[24,59],[40,37],[55,37]],true)}
 if(kind==='globe'){circle(32,32,27);c.beginPath();c.ellipse(32,32,13,27,0,0,Math.PI*2);c.stroke();line(c,5,32,59,32);c.beginPath();c.ellipse(32,32,25,13,0,0,Math.PI*2);c.stroke()}
 if(kind==='film'){rect(5,10,54,44);line(c,5,23,59,23);line(c,5,41,59,41);for(let i=0;i<4;i++){line(c,15+i*11,10,15+i*11,23);line(c,15+i*11,41,15+i*11,54)}path([[27,27],[27,37],[38,32]],true)}
 if(kind==='moon'){c.beginPath();c.arc(30,30,25,.6,5.0);c.quadraticCurveTo(17,42,51,44);c.stroke();path([[48,4],[48,18]]);path([[41,11],[55,11]])}
 if(kind==='briefcase'){rect(5,19,54,36,6);rect(22,8,20,12);line(c,5,33,59,33);rect(27,30,10,8,2)}
 if(kind==='clock'){circle(32,32,26);path([[32,14],[32,32],[44,40]])}
 if(kind==='trophy'){path([[18,7],[46,7],[46,28],[40,39],[24,39],[18,28]],true);path([[18,12],[7,12],[7,24],[18,31]]);path([[46,12],[57,12],[57,24],[46,31]]);line(c,32,39,32,53);line(c,20,55,44,55)}
 if(kind==='calendar'){rect(5,12,54,46,6);line(c,5,25,59,25);line(c,19,5,19,19);line(c,45,5,45,19);for(let i=0;i<3;i++)for(let j=0;j<2;j++)dot(c,18+i*14,35+j*13,2,color)}
 if(kind==='route'){circle(10,48,6);circle(54,16,6);c.setLineDash([4,5]);c.beginPath();c.moveTo(16,45);c.quadraticCurveTo(18,5,48,14);c.stroke();c.setLineDash([])}
 if(kind==='trend'){path([[5,49],[22,31],[34,40],[57,13]]);path([[43,13],[57,13],[57,27]])}
 c.restore()
}
function duration(n:number,en:boolean){const m=Math.round(n);return en?`${Math.floor(m/60)}h ${m%60}m`:`${Math.floor(m/60)} 小時 ${m%60} 分`}
function route(c:C,name:string,x:number,y:number,w:number,p:number){
 const pair=name.split(/\s*[↔→]\s*/u);const a=pair[0]||'?',b=pair[1]||'?';
 center(c,a,x+108,y,64,white,800,195);center(c,b,x+w-108,y,64,white,800,195);
 c.strokeStyle='#f7c7df99';c.lineWidth=3;c.setLineDash([10,12]);c.beginPath();c.moveTo(x+145,y+26);c.quadraticCurveTo(x+w/2,y-95,x+w-145,y+26);c.stroke();c.setLineDash([]);
 const k=.15+.7*p,u=1-k,xx=u*u*(x+145)+2*u*k*(x+w/2)+k*k*(x+w-145),yy=u*u*(y+26)+2*u*k*(y-95)+k*k*(y+26);
 icon(c,'plane',xx-24,yy-24,48,pink);
}
export function journeyArt(c:C,d:RecapData,t:number,en:boolean){
 const i=d.insights,p=ease(t/2.2);
 if(i.timed){icon(c,'clock',78,320,54);txt(c,tr(en,i.timed===d.done.length?'旅程總時間':'已知旅程時間',i.timed===d.done.length?'GATE-TO-GATE TIME':'RECORDED GATE-TO-GATE TIME'),150,360,32,pink);txt(c,duration(i.travelMinutes*p,en),78,484,104,white,800);txt(c,tr(en,`${i.timed}/${d.done.length} 班有時間紀錄 · ${i.estimated} 班估算`,`${i.timed}/${d.done.length} flights timed · ${i.estimated} estimates`),78,543,29,muted)}
 if(!i.timed){icon(c,'clock',78,320,48);txt(c,tr(en,'旅程時間：缺少完整時間紀錄','TRAVEL TIME UNAVAILABLE · MISSING TIMESTAMPS'),142,356,30,muted,650,840)}
 if(i.longest){
  const y=i.timed?590:400,share=d.travel.distanceKm/40075;
  panel(c,78,y,924,330);icon(c,'globe',145,y+47,235,'#b8d9f2');
  c.strokeStyle='#ffffff22';c.lineWidth=13;c.beginPath();c.arc(262,y+165,124,0,Math.PI*2);c.stroke();c.strokeStyle=pink;c.beginPath();c.arc(262,y+165,124,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,share)*p);c.stroke();
  txt(c,tr(en,'相當於地球一圈的','OF EARTH’S CIRCUMFERENCE'),430,y+75,29,pink,700,520);
  txt(c,`${d.travel.missingRoutes?'≥ ':''}${(share*100*p).toFixed(1)}%`,430,y+170,86,white,800,520);
  txt(c,`${d.travel.missingRoutes?'≥ ':''}${d.travel.distanceKm.toLocaleString()} km`,430,y+242,39,muted,600,520);
  const yy=y+360;const entries=[i.longest,i.shortest!];
  entries.forEach((v,k)=>{const x=78+k*478;panel(c,x,yy,446,265);icon(c,'route',x+24,yy+22,55);txt(c,k?tr(en,'最短航線','SHORTEST ROUTE'):tr(en,'最長航線','LONGEST ROUTE'),x+93,yy+60,29,pink,700,328);txt(c,`${v.flight.origin} → ${v.flight.destination}`,x+24,yy+151,53,white,800,398);txt(c,`${v.km.toLocaleString()} km`,x+24,yy+221,37,muted,650,398)});
 }else if(i.timed){panel(c,78,665,924,590);icon(c,'plane',350,775,380,'#f7c7df');center(c,tr(en,'每一程，都值得記住。','EVERY JOURNEY COUNTS'),540,1190,40,muted,700)}
}
export function favoritesArt(c:C,d:RecapData,t:number,en:boolean){
 const i=d.insights,p=ease(t/2);
 let y=330;
 if(i.favorite){panel(c,78,y,924,440);txt(c,tr(en,'最常搭乘的雙向航線','MOST FLOWN AIRPORT PAIR'),110,y+64,32,pink);route(c,i.favorite.name,110,y+220,860,p);center(c,`${Math.round(i.favorite.count*p)}×`,540,y+340,91,white,800);center(c,tr(en,'完成航班','COMPLETED FLIGHTS'),540,y+394,28,muted);y+=470}
 if(i.busiest){
  panel(c,78,y,924,525);icon(c,'calendar',110,y+30,58);const months=i.busiestMonths;const tied=months.length>1;const names=months.map(m=>new Intl.DateTimeFormat('en',{month:tied?'short':'long',timeZone:'UTC'}).format(new Date(Date.UTC(2020,m-1,1))));const name=tr(en,months.join('、')+' 月'+(tied?' 並列':''),names.join(' · ')+(tied?' (tie)':''));
  txt(c,tr(en,'飛行旺季','BUSIEST MONTHS'),184,y+70,30,pink);txt(c,name,110,y+155,68,white,800,550);txt(c,tr(en,tied?`各 ${i.busiest.count} 班`:`${i.busiest.count} 班`,tied?`${i.busiest.count} each`:`${i.busiest.count} flights`),735,y+155,40,white,700,225);
  const counts=Array.from({length:12},(_,m)=>d.done.filter(f=>Number(f.date.slice(5,7))===m+1).length),max=Math.max(1,...counts);
  counts.forEach((n,k)=>{const x=115+k*70,h=220*n/max*p;c.fillStyle=months.includes(k+1)?pink:'#ffffff53';if(h>0){c.beginPath();c.roundRect(x,y+430-h,45,h,Math.min(10,h/2));c.fill()}else{line(c,x,y+430,x+45,y+430)}center(c,String(k+1),x+22,y+472,26,muted,600,56)});
 }
}
export function recoveryArt(c:C,d:RecapData,t:number,en:boolean){
 const i=d.insights,p=ease(t/2.4);
 icon(c,'trend',78,330,58,mint);txt(c,tr(en,'追回的延誤時間','RECORDED DELAY REDUCTION'),150,370,32,mint);txt(c,duration(i.recovered*p,en),78,500,100,white,800);
 const improved=d.done.filter(f=>f.departure_delay!==null&&f.arrival_delay!==null&&Number.isFinite(f.departure_delay)&&Number.isFinite(f.arrival_delay)&&f.arrival_delay>=0&&f.departure_delay>f.arrival_delay);
 const before=improved.reduce((sum,f)=>sum+f.departure_delay!,0),after=improved.reduce((sum,f)=>sum+f.arrival_delay!,0),max=Math.max(1,before);
 panel(c,78,565,924,480);
 txt(c,tr(en,`有追回時間的 ${improved.length} 班航班`,`${improved.length} FLIGHTS WITH REDUCED DELAY`),110,630,29,pink,650);
 txt(c,tr(en,'出發延誤','DEPARTURE DELAY'),110,708,32,muted);txt(c,`${before} min`,735,708,37,white,750,235);
 bar(c,110,738,860,43,before/max*p,'#f2a7ba');
 txt(c,tr(en,'抵達延誤','ARRIVAL DELAY'),110,855,32,muted);txt(c,`${after} min`,735,855,37,white,750,235);
 bar(c,110,885,860,43,after/max*p,mint);
 txt(c,tr(en,'僅比較有追回時間的航班','Bars compare only flights with improved delays.'),110,998,27,muted,500);
 panel(c,78,1080,924,250);icon(c,'plane',110,1125,94,mint);txt(c,String(i.rescued),245,1200,91,white,800,200);txt(c,tr(en,'延誤出發卻準時抵達','DELAYED DEPARTURE, ON-TIME ARRIVAL'),245,1265,30,mint,700,720);
 txt(c,tr(en,`出發及抵達延誤皆已知：${i.paired} 班`,`${i.paired} flights with both delays known`),78,1405,29,muted);
}
export function delayArt(c:C,d:RecapData,t:number,en:boolean){
 const p=ease(t/2.2),n=d.stats.total;
 txt(c,tr(en,'已知出發延誤總和','TOTAL KNOWN DEPARTURE DELAY'),78,365,31,pink,700);
 txt(c,duration(n*p,en),78,505,108,white,800);
 const comparisons:[Icon,number,string][]=[['film',120,tr(en,'兩小時電影','2-HOUR MOVIES')],['moon',480,tr(en,'八小時睡眠','8-HOUR NIGHTS')],['briefcase',480,tr(en,'八小時工作日','8-HOUR WORKDAYS')]];
 comparisons.forEach(([kind,unit,label],i)=>{const y=570+i*235;panel(c,78,y,924,210);dot(c,185,y+105,73,'#ffffff16');icon(c,kind,139,y+59,92,pink);txt(c,(n/unit*p).toFixed(1),300,y+110,90,white,800,300);txt(c,label,300,y+169,34,pink,650,665)});
 if(d.stats.average!==null)txt(c,tr(en,`全部已知航班平均：${d.stats.average} 分鐘（${d.known.length} 班）`,`All known flights: ${d.stats.average} min avg · n=${d.known.length}`),78,1335,30,muted);
 if(d.insights.meanDelayed!==null)txt(c,tr(en,`僅延誤航班平均：${d.insights.meanDelayed} 分鐘（${d.stats.delayed} 班）`,`Delayed flights only: ${d.insights.meanDelayed} min avg · n=${d.stats.delayed}`),78,1395,30,muted);
}
type Tile={icon:Icon;label:string;value:string;detail:string;ratio?:number};
export function luckArt(c:C,d:RecapData,t:number,en:boolean){
 const i=d.insights,tiles:Tile[]=[];
 if(i.worstRoute)tiles.push({icon:'route',label:tr(en,'地獄航線','WORST ROUTE'),value:i.worstRoute.name,detail:tr(en,`累積延誤 ${i.worstRoute.minutes} 分`,`${i.worstRoute.minutes} min total delay`)});
 if(i.punctualAirline){const g=i.punctualAirline,r=(g.known-g.delayed)/g.known;tiles.push({icon:'trophy',label:tr(en,'年度良心航空','MOST PUNCTUAL AIRLINE'),value:g.name,detail:tr(en,`準時率 ${Math.round(r*100)}% · ${g.known} 班已知`,`${Math.round(r*100)}% on time · ${g.known} known`),ratio:r})}
 if(i.riskiestDay){const g=i.riskiestDay;tiles.push({icon:'calendar',label:tr(en,'出門不宜日','RISKIEST WEEKDAY'),value:tr(en,['週日','週一','週二','週三','週四','週五','週六'][Number(g.name)],['SUN','MON','TUE','WED','THU','FRI','SAT'][Number(g.name)]),detail:tr(en,`${g.delayed}/${g.known} 班延誤`,`${g.delayed}/${g.known} delayed`),ratio:g.delayed/g.known})}
 if(i.riskiestTime){const g=i.riskiestTime;tiles.push({icon:'clock',label:tr(en,'倒楣時段 · 當地','RISKIEST LOCAL TIME'),value:['00–06','06–12','12–18','18–24'][Number(g.name)],detail:tr(en,`${g.delayed}/${g.known} 班延誤`,`${g.delayed}/${g.known} delayed`),ratio:g.delayed/g.known})}
 if(i.priorRate!==null&&d.stats.rate!==null)tiles.push({icon:'trend',label:tr(en,'去年 → 今年延誤率','LAST YEAR → THIS YEAR'),value:`${i.priorRate}% → ${d.stats.rate}%`,detail:tr(en,`${i.priorKnown} / ${d.known.length} 班已知紀錄`,`${i.priorKnown} / ${d.known.length} known flights`)});
 tiles.forEach((tile,k)=>{
  const wide=k===tiles.length-1&&tiles.length%2===1,w=wide?924:446,x=78+(k%2)*478,y=330+Math.floor(k/2)*350,p=ease((t-.12*k)/1.2);
  c.save();c.globalAlpha*=p;c.translate(0,(1-p)*18);
  panel(c,x,y,w,320);icon(c,tile.icon,x+24,y+25,60,tile.icon==='trophy'?mint:pink);
  txt(c,tile.label,x+102,y+65,28,pink,700,w-128);
  txt(c,tile.value,x+24,y+165,55,white,800,w-48);
  txt(c,tile.detail,x+24,y+227,30,muted,600,w-48);
  if(tile.ratio!==undefined)bar(c,x+24,y+264,w-48,19,tile.ratio*p,tile.icon==='trophy'?mint:pink);
  c.restore()
 });
 txt(c,tr(en,'依個人已知紀錄 · 比率排行至少兩班','Personal records · Rate rankings require 2+ known flights'),78,1435,27,muted,550)
}
