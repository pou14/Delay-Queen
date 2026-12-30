import type {RecapUnlock} from './recap/recapAchievements';
import {auditText,outcomeLabel,countLabel} from './ui-text';
import {displayAirlineLabel as airlineLabel} from './ui-text';
import {uiText} from './ui-text';
import {airlineKey} from './airlines';
import {lazy, Suspense, useEffect, useState} from 'react';
import {isRecapUnlocked} from './recap/recapSeason';
import {unlockRecapAudio} from './recap/recapSound';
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
import {isDiaryDelayed} from './punctuality';
import {outcomeColor, outcomeDetails} from './outcomeChartModel';

const outcomes = ['延誤', '輕微延誤', '準時', '取消', '待出發', '飛行中', '轉降', '待確認'];

export function annualReport(flights: Flight[], year: string) {
  const records = flights.filter(flight => flight.date.slice(0, 4) === year);
  const completed = records.filter(flight => flight.operational === 'landed');
  const delayed = completed.filter(flight => isDiaryDelayed(flight.departure_delay));
  const totalDelay = completed.reduce((sum, flight) => sum + (flight.departure_delay ?? 0), 0);
  const airlines = new Map<string, number>();
  delayed.forEach(flight => {
    if (flight.airline) {const airline=airlineKey(flight.airline,flight.date);airlines.set(airline, (airlines.get(airline) ?? 0) + 1);}
  });
  const topAirline = [...airlines].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const totals = new Map<string, number>(outcomes.map(outcome => [outcome, 0]));
  records.forEach(flight => {
    const outcome = flightStatus(flight);
    totals.set(outcome, (totals.get(outcome) ?? 0) + 1);
  });
  const months = new Map<string, {month: string; minutes: number; flights: number}>();
  completed.filter(flight => flight.departure_delay !== null).forEach(flight => {
    const month = flight.date.slice(5, 7);
    const value = months.get(month) ?? {month, minutes: 0, flights: 0};
    value.minutes += flight.departure_delay ?? 0;
    value.flights++;
    months.set(month, value);
  });
  return {
    completed: completed.length,
    delayed: delayed.length,
    totalDelay,
    knownDeparture: completed.some(flight => flight.departure_delay !== null),
    topAirline: topAirline ? {name: airlineLabel(topAirline[0]), delayed: topAirline[1]} : null,
    chartOutcomes: outcomes.map(name => ({name, value: totals.get(name) ?? 0})).filter(item => item.value > 0),
    monthlyDelay: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
  };
}

export function Wrapped({flights, recapFlights = flights, airports = {}, unlocks=null,recapTarget,onRecapTargetHandled}: {flights: Flight[]; recapFlights?: Flight[]; airports?: Record<string, AirportInfo>;unlocks?:readonly RecapUnlock[]|null;recapTarget?:{year:string}|null;onRecapTargetHandled?:()=>void}) {
  const [recap, setRecap] = useState<null | 'play' | 'export'>(null);
  const years = [...new Set(flights.map(flight => flight.date.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(years[0] || String(new Date(Date.now()+8*60*60*1000).getUTCFullYear()));
  const [now,setNow]=useState(()=>Date.now());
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
  useEffect(()=>{if(!recapSeason)setRecap(null)},[recapSeason]);
  const openRecap=(mode:'play'|'export')=>{
    const time=Date.now();
    setNow(time);
    if(isRecapUnlocked(year,time)){if(mode==='play')unlockRecapAudio();setRecap(mode)}
  };
  const [message, setMessage] = useState('');
  const [selectedOutcome, setSelectedOutcome] = useState<string | null>(null);
  const report = annualReport(flights, year);
  const outcomeTotal = report.chartOutcomes.reduce((sum, outcome) => sum + outcome.value, 0);
  const outcomeItems = outcomeDetails(report.chartOutcomes);
  const selectedOutcomeData = outcomeItems.find(item => item.name === selectedOutcome);
  const toggleOutcome = (name: string) => setSelectedOutcome(current => current === name ? null : name);

  async function save() {
    setMessage('');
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

    const completedRecords=flights.filter(f=>
      f.date.slice(0,4)===year && f.operational==='landed');
    const known=completedRecords.filter(f=>
      typeof f.departure_delay==='number' &&
      Number.isFinite(f.departure_delay));
    const minutes=report.totalDelay;
    const hours=Math.floor(minutes/60);
    const remainder=minutes%60;
    const rate=known.length
      ? `${Math.round(report.delayed/known.length*100)}%`:'—';
    const average=known.length
      ? String(Math.round(minutes/known.length)):'—';
    const longest=known.length
      ? String(Math.max(0,...known.map(f=>f.departure_delay??0))):'—';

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
        known.length?tr(`${average} 分鐘`,`${average} min`):'—'],
      [tr('最慘的一次','Longest delay'),
        known.length?tr(`${longest} 分鐘`,`${longest} min`):'—'],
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
      report.monthlyDelay.find(m=>Number(m.month)===i+1)?.minutes??0);
    const max=Math.max(1,...months);

    months.forEach((value,i)=>{
      const x=80+i*77;
      const h=value/max*Math.max(20,1247-monthlyTop-76);
      ctx.fillStyle='#d293bd';
      ctx.beginPath();
      ctx.roundRect(x,1247-Math.max(2,h),46,Math.max(2,h),4);
      ctx.fill();

      if(value>0)text(String(value),x+23,1239-h,
        19,true,'#65576a',72,'center');

      const label=tr(`${i+1}月`,
        new Intl.DateTimeFormat('en-US',{
          month:'short',timeZone:'UTC'
        }).format(new Date(Date.UTC(2000,i,1))));

      text(label,x+23,1278,20,false,'#65576a',72,'center');
    });

    text(tr('明年加油，但不要繼續延誤！','Better luck next year!'),
      540,1330,23,false,'#9a7899',960,'center');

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
        <label>{auditText("年度 ","Year")}<select value={year} onChange={event => {setRecap(null);setNow(Date.now());setYear(event.target.value)}}>
            {(years.length ? years : [year]).map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {recapSeason&&<div id="annual-recap-section" className="recap-preview"><div className="recap-preview-copy"><span>DELAY QUEEN / {year}</span><h3>{auditText("年度飛行回顧","Your Year in Flight")}</h3><p>{auditText("這一年，你到底飛去哪裡受苦了？","A year of takeoffs, touchdowns, and questionable punctuality.")}</p><div><button type="button" onClick={()=>openRecap('play')}>{auditText("播放年度回顧","Play Annual Recap")}</button><button type="button" onClick={()=>openRecap('export')}>{auditText("下載年度回顧","Download Recap")}</button></div></div><div className="recap-preview-art" aria-hidden="true"><span>✈</span><b>{year}</b><i>YOUR YEAR<br/>IN FLIGHT</i></div></div>}
      {recapSeason && recap && <Suspense fallback={<p role="status">{auditText("正在載入回顧…","Loading recap…")}</p>}><RecapPlayer key={year} unlocks={unlocks} flights={recapFlights} airports={airports} year={year} english={auditText("zh","en")==="en"} startExport={recap==='export'} onClose={()=>setRecap(null)}/></Suspense>}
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
      <div className="wrapped-export"><p>{auditText("這麼倒楣，當然要分享一下。","Share your annual report.")}</p><button onClick={save}><Download size={16} aria-hidden="true"/> {auditText("儲存／分享圖片","Save / Share image")}</button><small>{auditText("保存你這一年浪費生命的證據","Save a record of your year in flight delays.")}</small></div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
