import type {ReactNode} from 'react';
import type {AirportInfo} from './model';
import {flightStatus, flightStatusClass, localizeCity, localizeCountry} from './localization';
import {Reaction} from './Reaction';
import {operationalStatus} from './FlightTimes';
import {delayReaction} from './flight-reactions';

type FlightCardRecord = {
  number: string;
  date: string;
  airline: string;
  origin: string;
  destination: string;
  operational?: string;
  departure_delay: number | null;
  development_seed?: string | null;
  provenance?: string;
  tracking?: {snapshot?: {actual_arrival?:string|null;scheduled_arrival?:string|null}|null};
};

export function AeroDataBoxAttribution() {
  return <small className="provider-attribution">航班資料來源：<a href="https://aerodatabox.com/" target="_blank" rel="noopener">AeroDataBox</a></small>;
}

export function FlightCard({
  flight,
  airports,
  children,
}: {
  flight: FlightCardRecord;
  airports: Record<string, AirportInfo>;
  children?: ReactNode;
}) {
  const status = flightStatus(flight);
  const caption = delayReaction(flight);
  const reaction = status === '延誤' ? 'cry' : status === '準時' ? 'cheer' : 'awkward';

  return (
    <article className="ticket">
      <div className="flight-card-main">
        <div className="kicker">{flight.date} · <strong>{flight.number}</strong>{flight.development_seed&&<span className="fictional-flight-label">虛構開發資料</span>}</div>
        <div className="route">
          {flight.origin || '???'} <span aria-hidden="true">✈</span> {flight.destination || '???'}
        </div>
        <p className="flight-cities">
          {localizeCity(airports[flight.origin]?.city) || flight.origin || '尚無資料'}
          {' → '}
          {localizeCity(airports[flight.destination]?.city) || flight.destination || '尚無資料'}
        </p>
        <p className="flight-airline">
          {flight.airline || '航空公司待確認'}
          {(airports[flight.origin]?.country || airports[flight.destination]?.country) && (
            <small>
              {' · '}
              {[...new Set([
                localizeCountry(airports[flight.origin]?.country),
                localizeCountry(airports[flight.destination]?.country),
              ].filter(Boolean))].join(' · ')}
            </small>
          )}
        </p>
        {flight.provenance === 'aerodatabox' && <AeroDataBoxAttribution />}
      </div>
      <div className="flight-card-status">
        <span className="badge">{operationalStatus(flight.operational,flight.tracking?.snapshot?.actual_arrival)}</span> <span className={`badge ${flightStatusClass(flight)}`}>{status}</span>
        <p>{flight.departure_delay === null ? '延誤時間待確認' : `出發延誤 ${flight.departure_delay} 分鐘`}</p>
        {caption && <p className="flight-reaction-caption">{caption}</p>}
        <Reaction kind={reaction} />
      </div>
      {children && <div className="flight-card-extra">{children}</div>}
    </article>
  );
}
