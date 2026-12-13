import {ChevronRight} from 'lucide-react';
import {duration} from './duration';
import {useEffect, useState, type ReactNode} from 'react';
import type {Flight} from './model';
import {punctuality} from './model';
import type {Airports} from './Map';
import {localizeCity} from './localization';
import type {StatisticsDrilldownSelection} from './StatisticsDrilldown';
import {PaginationControls, paginateItems} from './Pagination';

type Rank = {name: string; known: number; delayed: number; minutes: number};
type RankingMetric = 'minutes' | 'count' | 'rate';

export function ranks(flights: Flight[], key: (flight: Flight) => string) {
  const groups = new Map<string, Rank>();
  for (const flight of flights) {
    const name = key(flight);
    if (!name || flight.operational !== 'landed' || flight.departure_delay === null) continue;
    const item = groups.get(name) ?? {name, known: 0, delayed: 0, minutes: 0};
    item.known++;
    if (punctuality(flight) === 'Delayed') item.delayed++;
    item.minutes += flight.departure_delay;
    groups.set(name, item);
  }
  return [...groups.values()]
    .filter(item => item.delayed > 0)
    .sort((a, b) => b.delayed - a.delayed || a.name.localeCompare(b.name));
}

function metricValue(item: Rank, metric: RankingMetric) {
  if (metric === 'minutes') return item.minutes;
  if (metric === 'count') return item.delayed;
  return item.known ? item.delayed / item.known : 0;
}

function formatMetric(value: number, metric: RankingMetric) {
  if (metric === 'minutes') return duration(value);
  if (metric === 'count') return `${value} 次`;
  return `${Math.round(value * 100)}%`;
}

function RankingModule({
  title,
  flights,
  kind,
  getKey,
  getLabel,
  onSelect,
  groupingControl,
}: {
  title: string;
  flights: Flight[];
  kind: 'airline' | 'city' | 'airport';
  getKey: (flight: Flight) => string;
  getLabel?: (key: string) => string;
  onSelect: (selection: StatisticsDrilldownSelection) => void;
  groupingControl?: ReactNode;
}) {
  const [metric, setMetric] = useState<RankingMetric>('minutes');
  const [page, setPage] = useState(1);
  const items = ranks(flights, getKey).sort((a, b) =>
    metricValue(b, metric) - metricValue(a, metric) || b.known - a.known || a.name.localeCompare(b.name),
  );
  const slice = paginateItems(items, page);
  const max = Math.max(0, ...items.map(item => metricValue(item, metric)));
  useEffect(() => setPage(current => Math.min(current, slice.totalPages)), [slice.totalPages]);
  useEffect(() => setPage(1), [kind]);
  const labels: Record<RankingMetric, string> = {
    minutes: '浪費生命',
    count: '被雷次數',
    rate: '被雷機率',
  };

  return (
    <section className={`card statistics-module ranking-module statistics-ranking-${kind}`}>
      <h2>{title}</h2>
      {groupingControl}
      <div className="ranking-segments" role="group" aria-label={`${title}分類`}>
        {(Object.keys(labels) as RankingMetric[]).map(value => (
          <button key={value} type="button" aria-pressed={metric === value} onClick={() => {setMetric(value); setPage(1)}}>
            {labels[value]}
          </button>
        ))}
      </div>
      {items.length ? (
        <div className="ranking-list">
          {slice.items.map(item => {
            const value = metricValue(item, metric);
            return (
              <button
                type="button"
                className="ranking"
                key={item.name}
                onClick={() => onSelect({kind, value: item.name, label: getLabel?.(item.name) ?? item.name})}
              >
                <span className="ranking-copy">
                  <strong>{getLabel?.(item.name) ?? item.name}</strong>
                  <small>{item.delayed} 次延誤 · {item.known} 班可判定</small>
                  <span className="ranking-bar" aria-hidden="true">
                    <span style={{width: `${max ? value / max * 100 : 0}%`}} />
                  </span>
                </span>
                <b className="ranking-value">{formatMetric(value, metric)} <ChevronRight size={15} aria-hidden="true"/></b>
              </button>
            );
          })}
        </div>
      ) : <p className="empty">目前沒有可排行的已完成航班。</p>}
      <PaginationControls slice={slice} onPageChange={setPage} label={`${title}分頁`}/>
    </section>
  );
}

export function Rankings({
  flights,
  airports,
  onSelect,
}: {
  flights: Flight[];
  airports: Airports;
  onSelect: (selection: StatisticsDrilldownSelection) => void;
}) {
  const [grouping, setGrouping] = useState<'city' | 'airport'>('airport');
  const city = (flight: Flight) => localizeCity(airports[flight.origin]?.city);
  const airportLabel = (code: string) => {
    const info = airports[code];
    return info ? `${code} · ${localizeCity(info.city)}` : code;
  };

  return (
    <>
      <RankingModule
        title="浪費我生命的元兇"
        flights={flights}
        kind="airline"
        getKey={flight => flight.airline}
        onSelect={onSelect}
      />
      <RankingModule
        title="惡夢開始的地方"
        flights={flights}
        kind={grouping}
        getKey={grouping === 'city' ? city : flight => flight.origin}
        getLabel={grouping === 'airport' ? airportLabel : undefined}
        groupingControl={<div className="ranking-segments ranking-grouping" role="group" aria-label="出發地分組">
          <button type="button" aria-pressed={grouping === 'city'} onClick={() => setGrouping('city')}>城市</button>
          <button type="button" aria-pressed={grouping === 'airport'} onClick={() => setGrouping('airport')}>機場</button>
        </div>}
        onSelect={onSelect}
      />
    </>
  );
}
