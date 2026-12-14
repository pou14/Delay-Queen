import {airlineKey,airlineLabel} from './airlines';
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
      setMessage('目前無法產生年度報告圖片。');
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
    context.fillText('抵累Queen', 92, 112);
    context.fillStyle = '#44344d';
    context.font = '700 62px system-ui, sans-serif';
    context.fillText(`${year} 年度倒楣報告`, 92, 194);

    const metrics = [
      ['已完成航班', `${report.completed} 班`],
      ['延誤航班', `${report.delayed} 班`],
      ['已確認出發延誤', report.knownDeparture ? `${report.totalDelay.toLocaleString()} 分鐘` : '尚無資料'],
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
    context.fillText('延誤最多的航空公司', 92, 452);
    context.font = '600 25px system-ui, sans-serif';
    context.fillText(report.topAirline ? `${report.topAirline.name} · ${report.topAirline.delayed} 班` : '尚無延誤資料', 92, 492);

    context.fillText('航班結果', 92, 554);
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
    context.fillText('班航班', centerX, centerY + 40);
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
      context.fillText(`${item.name} · ${item.value} 班 · ${percentage}%`, 450, y);
    });

    context.fillStyle = '#44344d';
    context.font = '700 27px system-ui, sans-serif';
    context.fillText('每月浪費生命', 92, 918);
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
      context.fillText(`${Number(item.month)}月`, x - 5, barTop + barHeight + 28);
      context.font = '13px system-ui, sans-serif';
      context.fillText(String(item.minutes), x - 2, barTop + barHeight - height - 8);
    });
    if (!report.monthlyDelay.length) {
      context.fillStyle = '#88788e';
      context.font = '20px system-ui, sans-serif';
      context.fillText('尚無已知的出發延誤資料', 92, 1020);
    }

    try {
      const link = document.createElement('a');
      link.download = `抵累Queen-Delay-Wrapped-${year}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setMessage('年度報告圖片已匯出。');
    } catch {
      setMessage('無法匯出年度報告圖片。');
    }
  }

  return (
    <section className="card wrapped">
      <div className="kicker">Delay Wrapped</div>
      <div className="wrapped-heading">
        <h2>年度倒楣報告</h2>
        <label>年度
          <select value={year} onChange={event => setYear(event.target.value)}>
            {(years.length ? years : [year]).map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <div className="wrapped-preview">
        <h3>{year} 年度倒楣報告</h3><p>來看看你今年浪費了多少生命。</p>{flights.some(f=>f.date.slice(0,4)===year&&f.tracking?.source==='aerodatabox')&&<p>歷史航班時間可能包含估算值。航班資料來源：<a href="https://aerodatabox.com/" target="_blank" rel="noopener">AeroDataBox</a>。</p>}
        <div className="wrapped-metrics">
          <div><strong>{report.completed}</strong><span>已完成航班</span></div>
          <div><strong>{report.delayed}</strong><span>延誤航班</span></div>
          <div><strong>{report.knownDeparture ? report.totalDelay.toLocaleString() : '—'} <small>分鐘</small></strong><span>累積浪費生命</span></div>
        </div>
        <section className="wrapped-airline">
          <span>延誤最多的航空公司</span>
          <strong>{report.topAirline?.name ?? '尚無延誤資料'}</strong>
          {report.topAirline && <small>{report.topAirline.delayed} 班延誤航班</small>}
        </section>
      </div>
      {report.knownDeparture&&report.totalDelay>0&&<p>這些時間你本來可以拿來睡覺、追劇、吃飯，結果你在機場。</p>}
      <p>明年加油，但不是叫你繼續延誤。</p>
      <div className="columns wrapped-charts">
        <section className="card">
          <h3>航班結果</h3>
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
                          aria-label={`${item.label}，${item.value} 班，${item.percentage}%`}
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
                    <><strong>{selectedOutcomeData.label}</strong><span>{selectedOutcomeData.value} 班 · {selectedOutcomeData.percentage}%</span></>
                  ) : (
                    <><strong>{outcomeTotal}</strong><span>班航班</span></>
                  )}
                </div>
              </div>
              <div className="outcome-legend" role="group" aria-label="年度航班結果圖例">
                {outcomeItems.map(item => (
                  <button
                    type="button"
                    className="outcome-legend-item"
                    key={item.name}
                    aria-pressed={selectedOutcome === item.name}
                    onClick={() => toggleOutcome(item.name)}
                  >
                    <i aria-hidden="true" style={{backgroundColor: item.color}} />
                    <span>{item.label}</span>
                    <b>{item.value} 班</b>
                    <small>{item.percentage}%</small>
                  </button>
                ))}
              </div>
            </div>
          ) : <p className="empty">這個年度尚無航班紀錄。</p>}
        </section>
        <section className="card">
          <h3>每月浪費生命</h3><small>單位：分鐘</small>
          {report.monthlyDelay.length ? (
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={report.monthlyDelay}>
                <CartesianGrid stroke="#eadce9" vertical={false} />
                <XAxis dataKey="month" tickFormatter={value => `${Number(value)}月`} />
                <YAxis allowDecimals={false} />
                <Tooltip formatter={(value, _name, item) => [`${value} 分鐘 · ${item.payload.flights} 班`, '出發延誤']} />
                <Bar dataKey="minutes" name="出發延誤" fill="#d293bd" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="empty">尚無已知的出發延誤資料。</p>}
        </section>
      </div>
      <div className="wrapped-export"><small>匯出圖片不包含 AeroDataBox 歷史服務資料，因此數字可能不同。</small><p>這麼倒楣，當然要分享一下。</p><button onClick={save}><Download size={16} aria-hidden="true"/> 匯出年度報告圖片</button><small>保存你這一年浪費生命的證據</small></div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
