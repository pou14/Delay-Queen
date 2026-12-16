import {auditText,displayCity,countLabel} from './ui-text';
import {displayAirlineLabel as airlineLabel} from './ui-text';
import {uiText} from './ui-text';
import {ChevronRight} from 'lucide-react';
import {duration} from './duration';
import {airlineKey} from './airlines';
import {useEffect, useState, type ReactNode} from 'react';
import type {Flight} from './model';
import {punctuality} from './model';
import type {Airports} from './Map';
import {localizeCity} from './localization';
import type {StatisticsDrilldownSelection} from './StatisticsDrilldown';
import {PaginationControls, paginateItems} from './Pagination';

type Rank = {name: string; known: number; delayed: number; minutes: number; completed: number};
type RankingMetric = 'minutes' | 'count' | 'rate' | 'flights';

export function ranks(flights: Flight[], key: (flight: Flight) => string) {
  const groups = new Map<string, Rank>();
  for (const flight of flights) {
    const name = key(flight);
    if (!name || flight.operational !== 'landed') continue;
    const item = groups.get(name) ?? {name, known: 0, delayed: 0, minutes: 0, completed: 0};
    item.completed++;
    if (flight.departure_delay !== null) item.known++;
    if (punctuality(flight) === 'Delayed') item.delayed++;
    item.minutes += flight.departure_delay ?? 0;
    groups.set(name, item);
  }
  return [...groups.values()]
    .sort((a, b) => b.delayed - a.delayed || a.name.localeCompare(b.name));
}

function metricValue(item: Rank, metric: RankingMetric) {
  if (metric === 'minutes') return item.minutes;
  if (metric === 'count') return item.delayed;
  if (metric === 'flights') return item.completed;
  return item.known ? item.delayed / item.known : 0;
}

function formatMetric(value: number, metric: RankingMetric) {
  if (metric === 'minutes') return auditText(duration(value),`${Math.floor(Math.round(value)/60)?Math.floor(Math.round(value)/60)+"h ":""}${Math.round(value)%60?Math.round(value)%60+"m":value<60?"0m":""}`.trim());
  if (metric === 'count') return countLabel(value,"次","delay");
  if (metric === 'flights') return countLabel(value,"班","flight");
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
    flights: '搭乘次數',
  };

  return (
    <section className={`card statistics-module ranking-module statistics-ranking-${kind}`}>
      <h2>{title}</h2>
      {groupingControl}
      <div className="ranking-segments" role="group" aria-label={auditText(`${title}分類`,`${title} categories`)}>
        {(Object.keys(labels) as RankingMetric[]).map(value => (
          <button key={value} type="button" aria-pressed={metric === value} onClick={() => {setMetric(value); setPage(1)}}>
            {auditText(labels[value],({minutes:"Total delay",count:"Delay count",rate:"Delay rate",flights:"Flight count"})[value])}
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
                  <small>{countLabel(item.delayed,"次延誤","delay")} · {countLabel(item.known,"班可判定","known outcome")} · {countLabel(item.completed,"班完成","completed flight")}</small>
                  <span className="ranking-bar" aria-hidden="true">
                    <span style={{width: `${max ? value / max * 100 : 0}%`}} />
                  </span>
                </span>
                <b className="ranking-value">{metric === 'rate' && !item.known ? '—' : formatMetric(value, metric)} <ChevronRight size={15} aria-hidden="true"/></b>
              </button>
            );
          })}
        </div>
      ) : <p className="empty">{uiText("目前沒有可排行的已完成航班。")}</p>}
      <PaginationControls slice={slice} onPageChange={setPage} label={auditText(`${title}分頁`,`${title} pages`)}/>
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
    return info ? `${code} · ${displayCity(info.city,localizeCity)}` : code;
  };

  return (
    <>
      <RankingModule
        title={auditText("浪費我生命的元兇","Airlines with most delays")}
        flights={flights}
        kind="airline"
        getKey={flight => airlineKey(flight.airline,flight.date)}
        getLabel={airlineLabel}
        onSelect={onSelect}
      />
      <RankingModule
        title={auditText("惡夢開始的地方","Departure locations with most delays")}
        flights={flights}
        kind={grouping}
        getKey={grouping === 'city' ? city : flight => flight.origin}
        getLabel={grouping === 'airport' ? airportLabel : key=>displayCity(Object.values(airports).find(a=>localizeCity(a.city)===key)?.city??key,localizeCity)}
        groupingControl={<div className="ranking-segments ranking-grouping" role="group" aria-label={auditText("出發地分組","Departure grouping")}>
          <button type="button" aria-pressed={grouping === 'city'} onClick={() => setGrouping('city')}>{uiText("城市")}</button>
          <button type="button" aria-pressed={grouping === 'airport'} onClick={() => setGrouping('airport')}>{uiText("機場")}</button>
        </div>}
        onSelect={onSelect}
      />
    </>
  );
}
