import type {RecapUnlock} from './recap/recapAchievements';
import {auditText,outcomeLabel,countLabel} from './ui-text';
import {displayAirlineLabel as airlineLabel} from './ui-text';
import {uiText} from './ui-text';
import {approvedAnalyticsFlights,summarizeAnalytics,validAnalytics,type AnalyticsPeriod,type AnalyticsSnapshot} from './flightAnalytics';
import {lazy, Suspense, useEffect, useRef, useState} from 'react';
import {isRecapUnlocked,currentReportYear,reportYears} from './recap/recapSeason';
import {createRecapPlayback,type RecapPlayback} from './recap/recapSound';
import type {AirportInfo} from './model';
import './recap/recap.css';
const RecapPlayer = lazy(() => import('./recap/RecapPlayer'));

import {Download} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {Flight} from './model';
import {flightStatus} from './localization';

import {outcomeColor, outcomeDetails} from './outcomeChartModel';

const outcomes = ['延誤', '輕微延誤', '準時', '取消', '待出發', '飛行中', '轉降', '待確認'];

export function annualReport(flights:Flight[],year:string,analytics?:AnalyticsPeriod){
 const records=flights.filter(f=>f.date.slice(0,4)===year);
 const summary=analytics??summarizeAnalytics(records);
 const totals=new Map<string,number>(outcomes.map(outcome=>[outcome,0]));
 for(const f of records){const outcome=flightStatus(f);totals.set(outcome,(totals.get(outcome)??0)+1)}
 const topAirline=summary.airlines.find(a=>a.delayed>0);
 return {completed:summary.stats.done,delayed:summary.stats.delayed,totalDelay:summary.stats.total,knownDeparture:summary.stats.rate!==null,stats:summary.stats,topAirline:topAirline?{name:airlineLabel(topAirline.name),delayed:topAirline.delayed}:null,chartOutcomes:outcomes.map(name=>({name,value:totals.get(name)??0})).filter(x=>x.value>0),monthlyDelay:summary.months.filter(m=>m.known>0).map(m=>({month:m.month.slice(5,7),minutes:m.minutes,flights:m.known}))};
}

export function Wrapped({flights, recapFlights = flights, airports = {}, unlocks=null,recapTarget,onRecapTargetHandled,analytics,exportAnalytics}: {analytics?:AnalyticsSnapshot;exportAnalytics?:AnalyticsSnapshot|null;flights: Flight[]; recapFlights?: Flight[]; airports?: Record<string, AirportInfo>;unlocks?:readonly RecapUnlock[]|null;recapTarget?:{year:string}|null;onRecapTargetHandled?:()=>void}) {
  const [recap, setRecap] = useState<null | 'play' | 'export'>(null);
  const audio=useRef<RecapPlayback|null>(null);
  const closeRecap=()=>{audio.current?.dispose();audio.current=null;setRecap(null)};
  useEffect(()=>()=>{audio.current?.dispose();audio.current=null},[]);
  const [now,setNow]=useState(()=>Date.now());
  const years=reportYears(flights,now);
  const [year,setYear]=useState(()=>currentReportYear());
  useEffect(()=>{if(!recapTarget)return;if(years.includes(recapTarget.year)&&isRecapUnlocked(recapTarget.year)){setYear(recapTarget.year);setNow(Date.now());const frame=requestAnimationFrame(()=>{document.getElementById('annual-recap-section')?.scrollIntoView({block:'start',behavior:'auto'});onRecapTargetHandled?.()});return()=>cancelAnimationFrame(frame)}onRecapTargetHandled?.()},[recapTarget]);
  const recapSeason=isRecapUnlocked(year,now);
  useEffect(()=>{
    const refresh=()=>setNow(Date.now());
    refresh();
    const timer=window.setInterval(refresh,1000*30);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)};
  },[]);
  useEffect(()=>{if(!recapSeason)closeRecap()},[recapSeason]);
  const openRecap=(mode:'play'|'export')=>{
    const time=Date.now();
    setNow(time);
    if(isRecapUnlocked(year,time)){audio.current?.dispose();audio.current=createRecapPlayback();if(mode==='play')audio.current.play(true);setRecap(mode)}
  };
  const [message, setMessage] = useState('');
  const [selectedOutcome, setSelectedOutcome] = useState<string | null>(null);
  const report = annualReport(flights,year,validAnalytics(analytics,'private')?analytics.years[year]:undefined);
  const outcomeTotal = report.chartOutcomes.reduce((sum, outcome) => sum + outcome.value, 0);
  const outcomeItems = outcomeDetails(report.chartOutcomes);
  const selectedOutcomeData = outcomeItems.find(item => item.name === selectedOutcome);
  const toggleOutcome = (name: string) => setSelectedOutcome(current => current === name ? null : name);

  async function save() {
    setMessage('');
    const approved=approvedAnalyticsFlights(recapFlights);
    const report=annualReport(approved,year,validAnalytics(exportAnalytics,'export')?exportAnalytics.years[year]:undefined);
    const outcomeTotal=report.chartOutcomes.reduce((sum,row)=>sum+row.value,0);
    const canvas = document.createElement('canvas');
    canvas.width = 2160;
    canvas.height = 2700;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(2, 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const tr = auditText;
    const gradient = ctx.createLinearGradient(0,0,1080,1350);
    gradient.addColorStop(0,'#fae5ef');
    gradient.addColorStop(1,'#ece4fa');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,1080,1350);

    function card(x:number,y:number,w:number,h:number,
      color='#fffafc') {
      ctx!.fillStyle=color;
      ctx!.beginPath();
      ctx!.roundRect(x,y,w,h,28);
      ctx!.fill();
    }

    function text(value:string,x:number,y:number,size=28,
      bold=false,color='#49364f',maxWidth=940,
      align:CanvasTextAlign='left') {
      ctx!.fillStyle=color;
      ctx!.textAlign=align;
      let fontSize=size;
      do {
        ctx!.font=`${bold?'700':'400'} ${fontSize}px system-ui, sans-serif`;
        if(ctx!.measureText(value).width<=maxWidth)break;
        fontSize--;
      } while(fontSize>14);
      ctx!.fillText(value,x,y,maxWidth);
    }

    const minutes=report.totalDelay,hours=Math.floor(minutes/60),remainder=minutes%60;
    const rate=report.stats.rate===null?'—':`${report.stats.rate}%`;
    const average=String(report.stats.average??'—'),longest=String(report.stats.longest??'—');

    text(tr('抵累Queen','DELAY QUEEN'),54,68,30,true,'#a66a9a');
    text(tr(`${year} 年度倒楣報告`,`${year} Flight Wrapped`),
      54,151,66,true);

    // Main delay card
    card(48,188,984,250);
    text(tr('今年累積浪費生命','TOTAL TIME LOST'),
      88,244,30,true,'#a66a9a');

    if(report.knownDeparture){
      text(tr(`${hours} 小時 ${remainder} 分鐘`,
        `${hours}h ${remainder}m`),
        88,350,92,true,'#49364f',904);
      text(tr(`相當於 ${(minutes/1440).toFixed(1)} 天`,
        `Equivalent to ${(minutes/1440).toFixed(1)} days`),
        88,401,28,false,'#88758b');
    }else{
      text(tr('尚無資料','No data'),88,350,64,true);
    }

    const metrics=[
      [tr('完成航班','Completed'),String(report.completed)],
      [tr('延誤航班','Delayed'),String(report.delayed)],
      [tr('延誤機率','Delay rate'),rate],
    ];
    metrics.forEach(([label,value],i)=>{
      const x=48+i*332;
      card(x,460,320,140);
      text(value,x+160,526,58,true,'#49364f',280,'center');
      text(label,x+160,570,27,false,'#88758b',280,'center');
    });

    // Additional statistics
    const extra=[
      [tr('平均出發延誤','Average delay'),
        report.knownDeparture?tr(`${average} 分鐘`,`${average} min`):'—'],
      [tr('最慘的一次','Longest delay'),
        report.knownDeparture?tr(`${longest} 分鐘`,`${longest} min`):'—'],
    ];
    extra.forEach(([label,value],i)=>{
      const x=48+i*498;
      card(x,622,486,122,i===0?'#e9f5ef':'#fff5e4');
      text(label,x+26,661,25,false,'#88758b',434);
      text(value,x+26,714,43,true,'#49364f',434);
    });

    card(48,766,984,112);
    text(tr('延誤最多的航空公司','AIRLINE WITH MOST DELAYS'),
      78,804,24,true,'#a66a9a');
    text(report.topAirline
      ? `${report.topAirline.name} · ${countLabel(report.topAirline.delayed,'班','flight')}`
      : tr('尚無延誤資料','No delay data'),
      78,850,38,true,'#49364f',924);

    // Compact outcome chart
    const outcomeHeight=108+Math.ceil(
      Math.max(1,report.chartOutcomes.length)/3)*29;
    card(48,900,984,outcomeHeight);
    text(tr('航班結果','Flight outcomes'),78,938,30,true);
    let offset=78;
    ctx.fillStyle='#e9dfea';
    ctx.fillRect(78,956,924,22);

    for(const item of report.chartOutcomes){
      const width=item.value/Math.max(1,outcomeTotal)*924;
      ctx.fillStyle=outcomeColor(item.name);
      ctx.fillRect(offset,956,width,22);
      offset+=width;
    }

    report.chartOutcomes.forEach((item,i)=>{
      const x=78+(i%3)*308;
      const y=1007+Math.floor(i/3)*29;
      ctx.fillStyle=outcomeColor(item.name);
      ctx.beginPath();
      ctx.arc(x+7,y-7,7,0,Math.PI*2);
      ctx.fill();
      text(`${outcomeLabel(item.name)} ${item.value}`,
        x+22,y,22,false,'#49364f',278);
    });

    // Monthly chart
    const monthlyTop=900+outcomeHeight+18;
    card(48,monthlyTop,984,1296-monthlyTop);
    text(tr('每月延誤分鐘','Monthly delay minutes'),
      78,monthlyTop+37,28,true);

    const months=Array.from({length:12},(_,i)=>
      report.monthlyDelay.find(m=>Number(m.month)===i+1)?.minutes??null);
    const max=Math.max(1,...months.map(v=>v??0));

    months.forEach((value,i)=>{
      const x=80+i*77;
      const h=(value??0)/max*Math.max(20,1247-monthlyTop-76);
      if(value===null)text('—',x+23,1243,19,false,'#88758b',46,'center');
      else{ctx.fillStyle='#d293bd';ctx.beginPath();ctx.roundRect(x,1247-Math.max(2,h),46,Math.max(2,h),4);ctx.fill()}

      if(value!==null&&value>0)text(String(value),x+23,1239-h,
        19,true,'#65576a',72,'center');

      const label=tr(`${i+1}月`,
        new Intl.DateTimeFormat('en-US',{
          month:'short',timeZone:'UTC'
        }).format(new Date(Date.UTC(2000,i,1))));

      text(label,x+23,1278,20,false,'#65576a',72,'center');
    });

    const sources=approved.filter(f=>f.date.slice(0,4)===year);
    const credits=[sources.some(f=>f.provenance==='flightaware'||f.tracking?.source==='flightaware')?'Contains AeroAPI data © FlightAware LLC':'',sources.some(f=>f.provenance==='aerodatabox')?'Flight data: AeroDataBox':''].filter(Boolean).join(' · ');
    text(credits||tr('明年加油，但不要繼續延誤！','Better luck next year!'),540,1330,20,false,'#9a7899',960,'center');

    try {
      const blob=await new Promise<Blob>((resolve,reject)=>{
        canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG export failed')),
          'image/png');
      });
      const filename=`Delay-Queen-Wrapped-${year}.png`;
      const file=new File([blob],filename,{type:'image/png'});

      if(navigator.share && navigator.canShare?.({files:[file]})) {
        try {
          await navigator.share({files:[file]});
          setMessage(tr('圖片已分享。','Image shared.'));
          return;
        } catch(error) {
          if(error instanceof Error && error.name==='AbortError')return;
        }
      }

      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;
      link.download=filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      setMessage(tr('已送出圖片下載請求。','Image download requested.'));
    } catch {
      setMessage(tr('無法匯出年度報告圖片。',
        'Unable to export annual report image.'));
    }
  }

  return (
    <section className="card wrapped">
      <div className="kicker">Delay Wrapped</div>
      <div className="wrapped-heading">
        <h2>{uiText("年度倒楣報告")}</h2>
        <label>{auditText("年度 ","Year")}<select value={year} onChange={event => {closeRecap();setNow(Date.now());setYear(event.target.value)}}>
            {(years.length ? years : [year]).map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {recapSeason&&<div id="annual-recap-section" className="recap-preview"><div className="recap-preview-copy"><span>DELAY QUEEN / {year}</span><h3>{auditText("年度飛行回顧","Your Year in Flight")}</h3><p>{auditText("這一年，你到底飛去哪裡受苦了？","A year of takeoffs, touchdowns, and questionable punctuality.")}</p><div><button type="button" onClick={()=>openRecap('play')}>{auditText("播放年度回顧","Play Annual Recap")}</button><button type="button" onClick={()=>openRecap('export')}>{auditText("下載年度回顧","Download Recap")}</button></div></div><div className="recap-preview-art" aria-hidden="true"><span>✈</span><b>{year}</b><i>YOUR YEAR<br/>IN FLIGHT</i></div></div>}
      {recapSeason && recap && <Suspense fallback={<p role="status">{auditText("正在載入回顧…","Loading recap…")}</p>}><RecapPlayer key={year} audio={audio.current!} privateFlights={flights} analytics={analytics} exportAnalytics={exportAnalytics} unlocks={unlocks} flights={recapFlights} airports={airports} year={year} english={auditText("zh","en")==="en"} startExport={recap==='export'} onClose={closeRecap}/></Suspense>}
      <div className="wrapped-preview">
        <h3>{year} {auditText("年度倒楣報告","Annual flight report")}</h3><p>{auditText("來看看你今年浪費了多少生命。","See how much time you spent waiting this year.")}</p>{flights.some(f=>f.date.slice(0,4)===year&&f.tracking?.source==='aerodatabox')&&<p>{auditText("歷史航班時間可能包含估算值。航班資料來源：","Historical flight times may include estimates. Flight data source: ")}<a href="https://aerodatabox.com/" target="_blank" rel="noopener">AeroDataBox</a>。</p>}
        <div className="wrapped-metrics">
          <div><strong>{report.completed}</strong><span>{uiText("已完成航班")}</span></div>
          <div><strong>{report.delayed}</strong><span>{uiText("延誤航班")}</span></div>
          <div><strong>{report.knownDeparture ? report.totalDelay.toLocaleString() : '—'} <small>{uiText("分鐘")}</small></strong><span>{uiText("累積浪費生命")}</span></div>
        </div>
        <section className="wrapped-airline">
          <span>{uiText("延誤最多的航空公司")}</span>
          <strong>{report.topAirline?.name ?? auditText("尚無延誤資料","No delay data")}</strong>
          {report.topAirline && <small>{report.topAirline.delayed} {auditText("班延誤航班"," delayed flights")}</small>}
        </section>
      </div>
      {report.knownDeparture&&report.totalDelay>0&&<p>{auditText("這些時間你本來可以拿來睡覺、追劇、吃飯，結果你在機場。","You could have spent this time sleeping, watching shows or eating instead of waiting at the airport.")}</p>}
      <p>{auditText("明年加油，但不是叫你繼續延誤。","Better luck next year!")}</p>
      <div className="columns wrapped-charts">
        <section className="card">
          <h3>{uiText("航班結果")}</h3>
          {report.chartOutcomes.length ? (
            <div className="outcome-chart">
              <div className="outcome-chart-visual">
                <ResponsiveContainer width="100%" height={230}>
                  <PieChart>
                    <Pie
                      data={outcomeItems}
                      dataKey="value"
                      nameKey="label"
                      innerRadius={58}
                      outerRadius={88}
                    >
                      {outcomeItems.map(item => (
                        <Cell
                          key={item.name}
                          fill={item.color}
                          stroke={selectedOutcome === item.name ? '#65466b' : '#fff'}
                          strokeWidth={selectedOutcome === item.name ? 4 : 2}
                          opacity={selectedOutcome && selectedOutcome !== item.name ? 0.62 : 1}
                          role="button"
                          tabIndex={0}
                          aria-label={`${outcomeLabel(item.label)}，${item.value} 班，${item.percentage}%`}
                          aria-pressed={selectedOutcome === item.name}
                          onClick={() => toggleOutcome(item.name)}
                          onKeyDown={event => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              toggleOutcome(item.name);
                            }
                          }}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="outcome-chart-center" aria-live="polite" aria-atomic="true">
                  {selectedOutcomeData ? (
                    <><strong>{outcomeLabel(selectedOutcomeData.label)}</strong><span>{countLabel(selectedOutcomeData.value,"班","flight")} · {selectedOutcomeData.percentage}%</span></>
                  ) : (
                    <><strong>{outcomeTotal}</strong><span>{auditText("班航班"," flights")}</span></>
                  )}
                </div>
              </div>
              <div className="outcome-legend" role="group" aria-label={auditText("年度航班結果圖例","Annual flight outcome legend")}>
                {outcomeItems.map(item => (
                  <button
                    type="button"
                    className="outcome-legend-item"
                    key={item.name}
                    aria-pressed={selectedOutcome === item.name}
                    onClick={() => toggleOutcome(item.name)}
                  >
                    <i aria-hidden="true" style={{backgroundColor: item.color}} />
                    <span>{outcomeLabel(item.label)}</span>
                    <b>{countLabel(item.value,"班","flight")}</b>
                    <small>{item.percentage}%</small>
                  </button>
                ))}
              </div>
            </div>
          ) : <p className="empty">{uiText("這個年度尚無航班紀錄。")}</p>}
        </section>
        <section className="card">
          <h3>{uiText("每月浪費生命")}</h3><small>{uiText("單位：分鐘")}</small>
          {report.monthlyDelay.length ? (
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={report.monthlyDelay}>
                <CartesianGrid stroke="#eadce9" vertical={false} />
                <XAxis dataKey="month" tickFormatter={value => auditText(`${Number(value)}月`,new Intl.DateTimeFormat("en-US",{month:"short",timeZone:"UTC"}).format(new Date(Date.UTC(2000,Number(value)-1,1))))} />
                <YAxis allowDecimals={false} />
                <Tooltip formatter={(value, _name, item) => [auditText(`${value} 分鐘 · ${item.payload.flights} 班`,`${value} min · ${countLabel(item.payload.flights,"班","flight")}`), auditText("出發延誤","Departure delay")]} />
                <Bar dataKey="minutes" name={auditText("出發延誤","Departure delay")} fill="#d293bd" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="empty">{uiText("尚無已知的出發延誤資料。")}</p>}
        </section>
      </div>
      <div className="wrapped-export"><p>{auditText("這麼倒楣，當然要分享一下。","Share your annual report.")}</p><button onClick={save}><Download size={16} aria-hidden="true"/> {auditText("儲存／分享圖片","Save / Share image")}</button><small>{auditText("圖片僅使用可匯出的紀錄；數據可能與私人統計不同。","Shared images use export-eligible records and may differ from private statistics.")}</small></div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
