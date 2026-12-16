import {auditText,outcomeLabel,countLabel} from './ui-text';
import {displayAirlineLabel as airlineLabel} from './ui-text';
import {uiText} from './ui-text';
import {airlineKey} from './airlines';
import {useState} from 'react';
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

export function Wrapped({flights,exportFlights=flights}: {flights: Flight[];exportFlights?:Flight[]}) {
  const years = [...new Set(flights.map(flight => flight.date.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(years[0] || String(new Date().getFullYear()));
  const [message, setMessage] = useState('');
  const [selectedOutcome, setSelectedOutcome] = useState<string | null>(null);
  const report = annualReport(flights, year);
  const outcomeTotal = report.chartOutcomes.reduce((sum, outcome) => sum + outcome.value, 0);
  const outcomeItems = outcomeDetails(report.chartOutcomes);
  const selectedOutcomeData = outcomeItems.find(item => item.name === selectedOutcome);
  const toggleOutcome = (name: string) => setSelectedOutcome(current => current === name ? null : name);

  function save() {
    const report=annualReport(exportFlights,year);
    const outcomeTotal=report.chartOutcomes.reduce((sum,item)=>sum+item.value,0);
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const context = canvas.getContext('2d');
    if (!context) {
      setMessage(auditText("目前無法產生年度報告圖片。","Unable to generate annual report image."));
      return;
    }

    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#f9e1eb');
    gradient.addColorStop(1, '#eee5fa');
    context.fillStyle = '#fffdfd';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = gradient;
    context.fillRect(38, 38, 1004, 1274);
    context.fillStyle = '#a66094';
    context.font = '700 26px system-ui, sans-serif';
    context.fillText(auditText("抵累Queen","Delay Queen"), 92, 112);
    context.fillStyle = '#44344d';
    context.font = '700 62px system-ui, sans-serif';
    context.fillText(auditText(`${year} 年度倒楣報告`,`${year} Annual flight report`), 92, 194);

    const metrics = [
      [auditText("已完成航班","Completed flights"), countLabel(report.completed,"班","flight")],
      [auditText("延誤航班","Delayed flights"), countLabel(report.delayed,"班","flight")],
      [auditText("已確認出發延誤","Confirmed departure delay"), report.knownDeparture ? auditText(`${report.totalDelay.toLocaleString()} 分鐘`,`${report.totalDelay.toLocaleString("en-US")} min`) : auditText("尚無資料","No data")],
    ];
    metrics.forEach(([label, value], index) => {
      const x = 92 + index * 300;
      context.fillStyle = '#fffdfde8';
      context.beginPath();
      context.roundRect(x, 236, 280, 142, 20);
      context.fill();
      context.fillStyle = '#88788e';
      context.font = '22px system-ui, sans-serif';
      context.fillText(label, x + 20, 280);
      context.fillStyle = '#44344d';
      context.font = '700 32px system-ui, sans-serif';
      context.fillText(value, x + 20, 334, 245);
    });

    context.fillStyle = '#44344d';
    context.font = '700 27px system-ui, sans-serif';
    context.fillText(auditText("延誤最多的航空公司","Airline with most delays"), 92, 452);
    context.font = '600 25px system-ui, sans-serif';
    context.fillText(report.topAirline ? `${report.topAirline.name} · ${countLabel(report.topAirline.delayed,"班","flight")}` : auditText("尚無延誤資料","No delay data"), 92, 492);

    context.fillText(auditText("航班結果","Flight outcomes"), 92, 554);
    const centerX = 270;
    const centerY = 704;
    let start = -Math.PI / 2;
    if (outcomeTotal > 0) {
      report.chartOutcomes.forEach((item, index) => {
        const end = start + item.value / outcomeTotal * Math.PI * 2;
        context.beginPath();
        context.arc(centerX, centerY, 92, start, end);
        context.strokeStyle = outcomeColor(item.name);
        context.lineWidth = 36;
        context.stroke();
        start = end;
      });
    } else {
      context.beginPath();
      context.arc(centerX, centerY, 92, 0, Math.PI * 2);
      context.strokeStyle = '#e9dfea';
      context.lineWidth = 36;
      context.stroke();
    }
    context.fillStyle = '#44344d';
    context.font = '700 30px system-ui, sans-serif';
    context.textAlign = 'center';
    context.fillText(`${outcomeTotal}`, centerX, centerY + 10);
    context.font = '18px system-ui, sans-serif';
    context.fillText(auditText("班航班"," flights"), centerX, centerY + 40);
    context.textAlign = 'left';
    report.chartOutcomes.forEach((item, index) => {
      const y = 604 + index * 36;
      context.fillStyle = outcomeColor(item.name);
      context.beginPath();
      context.arc(432, y - 6, 7, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#65576a';
      context.font = '19px system-ui, sans-serif';
      const percentage = outcomeTotal ? Math.round(item.value / outcomeTotal * 100) : 0;
      context.fillText(`${outcomeLabel(item.name)} · ${countLabel(item.value,"班","flight")} · ${percentage}%`, 450, y);
    });

    context.fillStyle = '#44344d';
    context.font = '700 27px system-ui, sans-serif';
    context.fillText(auditText("每月浪費生命","Monthly delay minutes"), 92, 918);
    const maxMinutes = Math.max(0, ...report.monthlyDelay.map(item => item.minutes));
    const barTop = 970;
    const barHeight = 210;
    const barWidth = report.monthlyDelay.length ? Math.min(46, 760 / report.monthlyDelay.length - 8) : 0;
    report.monthlyDelay.forEach((item, index) => {
      const x = 120 + index * (barWidth + 18);
      const height = maxMinutes > 0 ? item.minutes / maxMinutes * barHeight : 0;
      context.fillStyle = '#d293bd';
      context.fillRect(x, barTop + barHeight - height, barWidth, height);
      context.fillStyle = '#65576a';
      context.font = '16px system-ui, sans-serif';
      context.fillText(auditText(`${Number(item.month)}月`,new Intl.DateTimeFormat("en-US",{month:"short",timeZone:"UTC"}).format(new Date(Date.UTC(2000,Number(item.month)-1,1)))), x - 5, barTop + barHeight + 28);
      context.font = '13px system-ui, sans-serif';
      context.fillText(String(item.minutes), x - 2, barTop + barHeight - height - 8);
    });
    if (!report.monthlyDelay.length) {
      context.fillStyle = '#88788e';
      context.font = '20px system-ui, sans-serif';
      context.fillText(auditText("尚無已知的出發延誤資料","No known departure delay data"), 92, 1020);
    }

    try {
      const link = document.createElement('a');
      link.download = auditText(`抵累Queen-Delay-Wrapped-${year}.png`,`Delay-Queen-Wrapped-${year}.png`);
      link.href = canvas.toDataURL('image/png');
      link.click();
      setMessage(auditText("年度報告圖片已匯出。","Annual report image exported."));
    } catch {
      setMessage(auditText("無法匯出年度報告圖片。","Unable to export annual report image."));
    }
  }

  return (
    <section className="card wrapped">
      <div className="kicker">Delay Wrapped</div>
      <div className="wrapped-heading">
        <h2>{uiText("年度倒楣報告")}</h2>
        <label>{auditText("年度 ","Year")}<select value={year} onChange={event => setYear(event.target.value)}>
            {(years.length ? years : [year]).map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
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
      <div className="wrapped-export"><small>{auditText("匯出圖片不包含 AeroDataBox 歷史服務資料，因此數字可能不同。","Exported images exclude AeroDataBox historical service data, so totals may differ.")}</small><p>{auditText("這麼倒楣，當然要分享一下。","Share your annual report.")}</p><button onClick={save}><Download size={16} aria-hidden="true"/> {uiText("匯出年度報告圖片")}</button><small>{auditText("保存你這一年浪費生命的證據","Save a record of your year in flight delays.")}</small></div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
