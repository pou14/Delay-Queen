import {airlineKey} from './airlines';
import {Fragment, useEffect, useState, type ReactNode} from 'react';
import {ArrowLeft} from 'lucide-react';
import {localizeCity, matchesHistoryFilter, type HistoryFilter} from './localization';
import {completed, punctuality, type Flight, type AirportInfo} from './model';
import {FLIGHTS_PER_PAGE, PaginationControls, paginateItems} from './Pagination';

export type StatisticsDrilldownSelection = {
  kind: 'airline' | 'city' | 'airport' | 'month' | 'year';
  value: string;
  label: string;
};

type SortMode = 'newest' | 'oldest' | 'delay';

export function StatisticsDrilldown({
  selection,
  flights,
  airports,
  renderFlight,
  onBack,
}: {
  selection: StatisticsDrilldownSelection;
  flights: Flight[];
  airports: Record<string, AirportInfo>;
  renderFlight: (flight: Flight) => ReactNode;
  onBack: () => void;
}) {
  const [year, setYear] = useState(
    selection.kind === 'month' ? selection.value.slice(0, 4)
      : selection.kind === 'year' ? selection.value
        : 'all',
  );
  const [filter, setFilter] = useState<HistoryFilter>('All');
  const [sort, setSort] = useState<SortMode>('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setYear(selection.kind === 'month' ? selection.value.slice(0, 4)
      : selection.kind === 'year' ? selection.value
        : 'all');
    setFilter('All');
    setSort('newest');
    setPage(1);
  }, [selection.kind, selection.value]);

  const matchesSelection = (flight: Flight) => {
    if (selection.kind === 'airline') return airlineKey(flight.airline,flight.date) === selection.value;
    if (selection.kind === 'city') {
      const airport = airports[flight.origin];
      return !!airport && localizeCity(airport.city) === selection.value;
    }
    if (selection.kind === 'airport') return flight.origin === selection.value;
    if (selection.kind === 'month') return flight.date.slice(0, 7) === selection.value;
    return flight.date.slice(0, 4) === selection.value;
  };
  const matchingFlights = flights.filter(matchesSelection);
  const years = [...new Set(matchingFlights.map(flight => flight.date.slice(0, 4)))].sort((a, b) => b.localeCompare(a));
  const periodFlights = matchingFlights.filter(flight => {
    if (selection.kind === 'month') return true;
    return year === 'all' || flight.date.slice(0, 4) === year;
  });
  const sortedFlights = periodFlights
    .filter(flight => matchesHistoryFilter(flight, filter))
    .sort((a, b) => {
      if (sort === 'oldest') return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
      if (sort === 'delay') return (b.departure_delay ?? -1) - (a.departure_delay ?? -1) || b.date.localeCompare(a.date);
      return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
    });
  const slice = paginateItems(sortedFlights, page, FLIGHTS_PER_PAGE);
  const delayed = periodFlights.filter(flight => completed(flight) && punctuality(flight) === 'Delayed').length;
  const delayMinutes = periodFlights.reduce((total, flight) =>
    total + (completed(flight) ? flight.departure_delay ?? 0 : 0), 0);

  useEffect(() => setPage(current => Math.min(current, Math.max(1, slice.totalPages))), [slice.totalPages]);

  let lastYear = '';
  return (
    <section className="card statistics-drilldown" aria-label={`${selection.label}航班紀錄`}>
      <button type="button" className="statistics-back" onClick={onBack}><ArrowLeft size={17}/> 返回統計</button>
      <div className="kicker">統計明細</div>
      <h2>{selection.label}</h2>
      {selection.kind === 'month' && <p className="statistics-period-label">{selection.value}</p>}
      {selection.kind === 'year' && <p className="statistics-period-label">{selection.value} 年度</p>}
      <div className="statistics-number-grid drilldown-summary">
        <div><strong>{periodFlights.length}</strong><span>符合條件航班</span></div>
        <div><strong>{delayed}</strong><span>延誤航班</span></div>
        <div><strong>{delayMinutes.toLocaleString()}</strong><span>浪費生命 · 分鐘</span></div>
      </div>
      <div className="drilldown-controls">
        {['airline', 'city', 'airport'].includes(selection.kind) && (
          <label>年度
            <select aria-label="統計檢視年度" value={year} onChange={event => {setYear(event.target.value); setPage(1)}}>
              <option value="all">歷年</option>
              {years.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        <label>航班狀態
          <select aria-label="統計明細狀態" value={filter} onChange={event => {setFilter(event.target.value as HistoryFilter); setPage(1)}}>
            <option value="All">全部</option>
            <option value="Delayed">延誤</option>
            <option value="On time">準時</option>
            <option value="Cancelled">取消</option>
            <option value="scheduled">待出發</option>
            <option value="Unknown">待確認</option>
          </select>
        </label>
        <label>排序
          <select aria-label="統計明細排序" value={sort} onChange={event => {setSort(event.target.value as SortMode); setPage(1)}}>
            <option value="newest">日期：由新到舊</option>
            <option value="oldest">日期：由舊到新</option>
            <option value="delay">延誤時間：由長到短</option>
          </select>
        </label>
      </div>
      <p className="statistics-record-count">顯示 {slice.start}–{slice.end} 筆，共 {slice.total} 筆紀錄</p>
      {slice.items.length ? (
        <div className="statistics-drilldown-list">
          {slice.items.map(flight => {
            const flightYear = flight.date.slice(0, 4);
            const showYear = flightYear !== lastYear;
            lastYear = flightYear;
            return (
              <Fragment key={flight.id}>
                {showYear && <h3 className="flight-year-heading">{flightYear}</h3>}
                {renderFlight(flight)}
              </Fragment>
            );
          })}
        </div>
      ) : <p className="empty">沒有符合條件的航班紀錄。</p>}
      {slice.total > FLIGHTS_PER_PAGE && <PaginationControls slice={slice} onPageChange={setPage} label="統計明細分頁"/>}
      <button type="button" className="statistics-back bottom-back" onClick={onBack}><ArrowLeft size={17}/> 返回統計</button>
    </section>
  );
}
