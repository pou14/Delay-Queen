import {auditText} from './ui-text';
import {uiText} from './ui-text';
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
          <h2>{uiText("連續倒楣紀錄")}</h2>
          {flights.some(f=>f.operational==='landed'&&f.departure_delay!==null)?<div className="streak-grid"><div className="streak-current"><span>{uiText("目前連續延誤")}</span><strong>{streak.currentDelay} <small>{uiText("班")}</small></strong><p>{streak.currentDelay===0?auditText("最近人品不錯喔！","Your luck is improving!"):streak.currentDelay===1?auditText("你的倒楣傳奇才剛開始。","Your delay story is just beginning."):streak.currentDelay===2?auditText("怎麼又是你？","Delayed again?"):streak.currentDelay<5?auditText("航空公司是不是認識你？","The airline must know you by now."):streak.currentDelay<10?auditText("這一定是某種天賦。","That is quite a talent."):auditText("建議航空公司直接聘請你。","You could be a professional flight delay expert.")}</p></div><div><span>{uiText("最長倒楣紀錄")}</span><strong>{streak.longestDelayed} <small>{uiText("班")}</small></strong></div><div><span>{uiText("最長人品爆發紀錄")}</span><strong>{streak.longestOnTime} <small>{uiText("班")}</small></strong></div></div>:<p>{auditText("尚無足夠的已完成航班資料。","Not enough completed flight data.")}</p>}
          <small>{auditText("這種紀錄其實不用努力打破。","No need to break this record.")}</small>
        </section>
        <section className="card statistics-travel">
          <h2>{uiText("到處抵累的證據")}</h2><small>{uiText("旅行足跡")}</small>
          <div className="statistics-number-grid travel-number-grid">
            <div><strong>{travel.distanceKm.toLocaleString()}</strong><span>{uiText("航程公里")}</span></div>
            <div><strong>{travel.airports}</strong><span>{auditText("座機場"," airports")}</span></div>
            <div><strong>{travel.cities}</strong><span>{auditText("個城市"," cities")}</span></div>
            <div><strong>{travel.countries}</strong><span>{auditText("個國家／地區"," countries or regions")}</span></div>
          </div>
          {travel.missingRoutes > 0 && <p className="statistics-note">{travel.missingRoutes} {auditText("條已完成航線缺少機場座標，未納入距離。"," completed routes lack airport coordinates and are excluded from distance.")}</p>}
          <small>{auditText("航程以大圓航線估算，僅供參考。","Distance is estimated using great-circle routes.")}</small>
        </section>
      </>}
      {part === 'period' && <section className="card statistics-period-module">
        <h2>{uiText("每月與年度統計")}</h2>
        <p>{auditText("統計已完成且出發準點資訊完整的航班；選取月份或年度可檢視對應紀錄。","Statistics include completed flights with known departure punctuality. Select a month or year to view records.")}</p>
        <div className="statistics-period-charts">
          <section>
            <h3>{uiText("每月延誤航班")}</h3>
            {bars.length ? (
              <>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={bars}>
                    <CartesianGrid stroke="#f3ebf1" vertical={false} />
                    <XAxis dataKey="month" fontSize={10} />
                    <YAxis allowDecimals={false} fontSize={10} />
                    <Tooltip />
                    <Bar dataKey="delayed" name={auditText("延誤航班","Delayed flights")} fill="#dda1bf" radius={[6, 6, 0, 0]} onClick={(_, index) => {
                      const item = bars[index];
                      if (item) onSelect({kind: 'month', value: item.month, label: item.month});
                    }} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="chips" aria-label={auditText("每月延誤航班篩選","Monthly delayed flight filter")}>
                  {bars.map(item => (
                    <button key={item.month} onClick={() => onSelect({kind: 'month', value: item.month, label: item.month})}>
                      {item.month}：{item.delayed} {auditText("班 "," flights")}</button>
                  ))}
                </div>
              </>
            ) : <p className="empty">{auditText("目前沒有可統計的已完成航班。","No completed flights to analyze.")}</p>}
          </section>
          <section>
            <h3>{uiText("年度延誤航班")}</h3>
            {yearBars.length ? (
              <>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={yearBars}>
                    <CartesianGrid stroke="#f3ebf1" vertical={false} />
                    <XAxis dataKey="year" fontSize={10} />
                    <YAxis allowDecimals={false} fontSize={10} />
                    <Tooltip />
                    <Bar dataKey="delayed" name={auditText("延誤航班","Delayed flights")} fill="#b7a1d2" radius={[6, 6, 0, 0]} onClick={(_, index) => {
                      const item = yearBars[index];
                      if (item) onSelect({kind: 'year', value: item.year, label: item.year});
                    }} />
                  </BarChart>
                </ResponsiveContainer>
                <div className="chips" aria-label={auditText("年度延誤航班篩選","Annual delayed flight filter")}>
                  {yearBars.map(item => (
                    <button key={item.year} onClick={() => onSelect({kind: 'year', value: item.year, label: item.year})}>
                      {item.year}：{item.delayed} {auditText("班 "," flights")}</button>
                  ))}
                </div>
              </>
            ) : <p className="empty">{auditText("目前沒有年度延誤紀錄。","No annual delay records.")}</p>}
          </section>
        </div>
      </section>}
    </>
  );
}
