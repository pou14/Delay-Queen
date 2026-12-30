import type {RecapData} from './recapData';
import {statusColors} from '../status-colors';
const ease=(x:number)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
function text(c:CanvasRenderingContext2D,s:string,x:number,y:number,size:number,fill='#fff',weight=600,max=920){c.font=`${weight} ${size}px system-ui, sans-serif`;c.fillStyle=fill;c.textAlign='left';c.fillText(s,x,y,max)}
export function outcomeChart(c:CanvasRenderingContext2D,data:RecapData,t:number,en:boolean){
 const o=data.outcomes,items=[{n:o.ontime,color:statusColors.onTime,zh:'準時',en:'On time'},{n:o.minorDelay,color:statusColors.minorDelay,zh:'輕微延誤',en:'Minor delay'},{n:o.delayed,color:statusColors.delayed,zh:'延誤',en:'Delayed'},{n:o.cancelled,color:statusColors.cancelled,zh:'取消',en:'Cancelled'},{n:o.unknown,color:statusColors.unknown,zh:'未知',en:'Unknown'}].filter(x=>x.n>0),total=items.reduce((s,x)=>s+x.n,0),p=ease(t/2.8);let start=-Math.PI/2;
 c.lineWidth=74;c.strokeStyle='#ffffff18';c.beginPath();c.arc(540,770,282,0,Math.PI*2);c.stroke();
 for(const item of items){const arc=total?item.n/total*Math.PI*2:0;c.strokeStyle=item.color;c.lineCap='butt';c.beginPath();c.arc(540,770,282,start,start+arc*p);c.stroke();start+=arc*p}
 c.textAlign='center';c.fillStyle='#fff';c.font='800 180px system-ui';c.fillText(String(Math.round(total*p)),540,805);c.fillStyle='#e7dce9';c.font='600 27px system-ui';c.fillText(en?'COMPLETED + CANCELLED':'已完成 + 已取消',540,860);c.textAlign='left';
 items.forEach((item,i)=>{const x=80+(i%2)*460,y=1190+Math.floor(i/2)*80;c.fillStyle=item.color;c.beginPath();c.arc(x,y-9,9,0,Math.PI*2);c.fill();text(c,en?item.en:item.zh,x+25,y,35,'#e9e4ea',600,285);text(c,String(item.n),x+350,y,33,'#fff',800,80)});
}
export function monthlyChart(c:CanvasRenderingContext2D,data:RecapData,t:number,en:boolean){
 const p=ease(t/3),max=Math.max(1,...data.monthly.map(x=>x.minutes??0)),peak=Math.max(...data.monthly.map(x=>x.minutes??0));text(c,peak.toLocaleString(),78,530,130,'#fff',800);text(c,en?'PEAK MONTH · MINUTES':'單月最高 · 分鐘',82,585,28,'#f4c6dc',700);const top=690,bottom=1260;
 c.strokeStyle='#ffffff20';c.lineWidth=2;for(let i=0;i<4;i++){const y=top+(bottom-top)*i/3;c.beginPath();c.moveTo(75,y);c.lineTo(1005,y);c.stroke()}
 data.monthly.forEach((month,i)=>{const x=80+i*77,w=45,h=month.minutes===null?0:Math.max(5,(month.minutes/max)*(bottom-top)*p);if(month.minutes!==null){const grad=c.createLinearGradient(0,bottom-h,0,bottom);grad.addColorStop(0,month.minutes===peak&&peak>0?'#ffc9d9':'#cba0d8');grad.addColorStop(1,'#86649b');c.fillStyle=grad;c.beginPath();c.roundRect(x,bottom-h,w,h,10);c.fill()}else{c.strokeStyle='#ffffff55';c.lineWidth=2;c.beginPath();c.moveTo(x+7,bottom-7);c.lineTo(x+w-7,bottom-7);c.stroke()}text(c,String(month.month).padStart(2,'0'),x+2,1312,29,'#e9dce8',700,50)});
 text(c,en?'MINUTES · — NO KNOWN DEPARTURES':'分鐘 · — 無已知出發資料',80,1378,30,'#e3cfdf',600);
}
// Competition ranking: 1, 2, 2, 4. Count ties share their rank.
export function rankedAirlines<T extends {count:number}>(items:readonly T[]){return items.map((item,i)=>({...item,rank:items.findIndex(v=>v.count===item.count)+1}))}
export function airlineChart(c:CanvasRenderingContext2D,data:RecapData,t:number,en:boolean){
 const all=rankedAirlines(data.ranking),ranking=all.slice(0,3),max=ranking[0]?.count??1,p=ease(t/2.4);text(c,en?'YOUR RECORDS ONLY':'僅依你的紀錄',80,400,28,'#efd1d7',700);text(c,'✦',77,555,104,'#f4d39e',700);ranking.forEach((item,i)=>{const y=670+i*225;text(c,String(item.rank).padStart(2,'0'),80,y,36,'#e5c0b8',800);text(c,item.name,165,y,47,'#fff',750,600);text(c,String(item.count),920,y,48,'#fff',800,80);c.fillStyle='#ffffff1a';c.beginPath();c.roundRect(165,y+32,790,26,13);c.fill();const grad=c.createLinearGradient(165,0,955,0);grad.addColorStop(0,i?'#b88eb9':'#ffd5ad');grad.addColorStop(1,i?'#ddacc7':'#e699ad');c.fillStyle=grad;c.beginPath();c.roundRect(165,y+32,Math.max(1,790*item.count/max*p),26,13);c.fill()});text(c,en?'DELAYED FLIGHTS (≥15 MIN)':'延誤航班數（≥15 分鐘）',165,1390,25,'#f1d7dc',600);const omitted=ranking.length?all.slice(3).filter(x=>x.rank===ranking[ranking.length-1].rank).length:0;if(omitted)text(c,en?`+${omitted} airline(s) tied at the last shown rank`:`另有 ${omitted} 家航空公司並列`,165,1440,24,'#f1d7dc',600);
}
export function worstFlightChart(c:CanvasRenderingContext2D,data:RecapData,t:number,en:boolean){
 const f=data.worst;if(!f)return;const p=ease(t/2.7);
 const glow=c.createRadialGradient(540,880,20,540,880,550);glow.addColorStop(0,'#edabb52e');glow.addColorStop(1,'#edabb500');c.fillStyle=glow;c.fillRect(0,320,1080,1100);
 text(c,f.number||'—',80,510,74,'#fff',800,540);text(c,f.date,80,570,32,'#e8c4ca',600);text(c,f.airline||(en?'Airline unknown':'航空公司未知'),80,630,30,'#ebdbdd',600,820);
 text(c,f.origin||'?',80,830,83,'#fff',800,370);text(c,f.destination||'?',690,830,83,'#fff',800,310);
 c.strokeStyle='#ffffff40';c.lineWidth=5;c.beginPath();c.moveTo(110,1000);c.bezierCurveTo(320,860,740,860,950,1000);c.stroke();
 c.strokeStyle=statusColors.delayed;c.lineWidth=9;c.lineCap='round';c.shadowBlur=22;c.shadowColor=statusColors.delayed;c.beginPath();for(let i=0;i<=80;i++){const n=i/80*p,u=1-n,x=u*u*u*110+3*u*u*n*320+3*u*n*n*740+n*n*n*950,y=u*u*u*1000+3*u*u*n*860+3*u*n*n*860+n*n*n*1000;if(i===0)c.moveTo(x,y);else c.lineTo(x,y)}c.stroke();c.shadowBlur=0;for(const x of [110,950]){c.fillStyle='#fff';c.beginPath();c.arc(x,1000,10,0,Math.PI*2);c.fill()}
 const delay=f.departure_delay??0;text(c,en?`${Math.floor(delay/60)}h ${delay%60}m`:`${Math.floor(delay/60)} 小時 ${delay%60} 分`,80,1180,92,'#fff',800);text(c,en?'LONGEST DEPARTURE DELAY':'最長出發延誤',80,1240,29,'#efc4d4',700);
}
