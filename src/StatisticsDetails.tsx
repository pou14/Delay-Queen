import {Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {punctuality, streaks, travelStats, type Flight, type AirportInfo} from './model';
import type {StatisticsDrilldownSelection} from './StatisticsDrilldown';

export function StatisticsDetails({
  flights,
  airports,
  onSelect,
  part,
}: {
  flights: Flight[];
  airports: Record<string, AirportInfo>;
  onSelect: (selection: StatisticsDrilldownSelection) => void;
  part: 'footprint' | 'period';
}) {
  const streak = streaks(flights);
  const travel = travelStats(flights, airports);
  const months = new Map<string, {month: string; delayed: number; known: number}>();
  for (const flight of flights) {
    if (flight.operational !== 'landed' || flight.departure_delay === null) continue;
    const key = flight.date.slice(0, 7);
    const month = months.get(key) ?? {month: key, delayed: 0, known: 0};
    month.known++;
    if (punctuality(flight) === 'Delayed') month.delayed++;
    months.set(key, month);
  }
  const bars = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  const yearly = new Map<string, number>();
  for (const row of bars) yearly.set(row.month.slice(0, 4), (yearly.get(row.month.slice(0, 4)) ?? 0) + row.delayed);
  const yearBars = [...yearly].map(([year, delayed]) => ({year, delayed}));

  return (
    <>
      {part === 'footprint' && <>
        <section className="card statistics-streak">
          <h2>連續倒楣紀錄</h2>
          {flights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?<div className="streak-grid"><div className="streak-current"><span>目前連續延誤</span><strong>{streak.currentDelay} <small>班</small></strong><p>{streak.currentDelay===0?'最近人品不錯喔！':streak.currentDelay===1?'你的倒楣傳奇才剛開始。':streak.currentDelay===2?'怎麼又是你？':streak.currentDelay<5?'航空公司是不是認識你？':streak.currentDelay<10?'這一定是某種天賦。':'建議航空公司直接聘請你。'}</p></div><div><span>最長倒楣紀錄</span><strong>{streak.longestDelayed} <small>班</small></strong></div><div><span>最長人品爆發紀錄</span><strong>{streak.longestOnTime} <small>班</small></strong></div></div>:<p>尚無足夠的已完成航班資料。</p>}
          <small>這種紀錄其實不用努力打破。</small>
        </section>
        <section className="card statistics-travel">
          <h2>到處抵累的證據</h2><small>旅行足跡</small>
          <div className="statistics-number-grid travel-number-grid">
            <div><strong>{travel.distanceKm.toLocaleString()}</strong><span>航程公里</span></div>
            <div><strong>{travel.airports}</strong><span>座機場</span></div>
            <div><strong>{travel.cities}</strong><span>個城市</span></div>
            <div><strong>{travel.countries}</strong><span>個國家／地區</span></div>
          </div>
          {travel.missingRoutes > 0 && <p className="statistics-note">{travel.missingRoutes} 條已完成航線缺少機場座標，未納入距離。</p>}
          <small>航程以大圓航線估算，僅供參考。</small>
        </section>
      </>}
      {part === 'period' && <section className="card statistics-period-module">
        <h2>每月與年度統計</h2>
        <p>統計已完成且出發準點資訊完整的航班；選取月份或年度可檢視對應紀錄。</p>
        <div className="statistics-period-charts">
          <section>
            <h3>每月延誤航班</h3>
            {bars.length ? (
              <>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={bars}>
                    <CartesianGrid stroke="#f3ebf1" vertical={false} />
                    <XAxis dataKey="month" fontSize={10} />
                    <YAxis allowDecimals={false} fontSize={10} />
                    <Tooltip />
                    <Bar dataKey="delayed" name="延誤航班" fill="#dda1bf" radius={[6, 6, 0, 0]} onClick={(_, index) => {
                      const item = bars[index];
                      if (item) onSelect({kind: 'month', value: item.month, label: item.month});
                    }} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="chips" aria-label="每月延誤航班篩選">
                  {bars.map(item => (
                    <button key={item.month} onClick={() => onSelect({kind: 'month', value: item.month, label: item.month})}>
                      {item.month}：{item.delayed} 班
                    </button>
                  ))}
                </div>
              </>
            ) : <p className="empty">目前沒有可統計的已完成航班。</p>}
          </section>
          <section>
            <h3>年度延誤航班</h3>
            {yearBars.length ? (
              <>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={yearBars}>
                    <CartesianGrid stroke="#f3ebf1" vertical={false} />
                    <XAxis dataKey="year" fontSize={10} />
                    <YAxis allowDecimals={false} fontSize={10} />
                    <Tooltip />
                    <Bar dataKey="delayed" name="延誤航班" fill="#b7a1d2" radius={[6, 6, 0, 0]} onClick={(_, index) => {
                      const item = yearBars[index];
                      if (item) onSelect({kind: 'year', value: item.year, label: item.year});
                    }} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="chips" aria-label="年度延誤航班篩選">
                  {yearBars.map(item => (
                    <button key={item.year} onClick={() => onSelect({kind: 'year', value: item.year, label: item.year})}>
                      {item.year}：{item.delayed} 班
                    </button>
                  ))}
                </div>
              </>
            ) : <p className="empty">目前沒有年度延誤紀錄。</p>}
          </section>
        </div>
      </section>}
    </>
  );
}
