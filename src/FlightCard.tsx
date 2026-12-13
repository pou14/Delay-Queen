import {airlineIdentity} from './airlines';
import type {ReactNode} from 'react';
import type {AirportInfo} from './model';
import {flightStatus, localizeCity, localizeCountry} from './localization';
import {Reaction} from './Reaction';
import {operationalStatus} from './FlightTimes';
import {delayReaction} from './flight-reactions';
import {duration} from './duration';

type FlightCardRecord = {
  number: string;
  date: string;
  airline: string;
  origin: string;
  destination: string;
  operational?: string;
  departure_delay: number | null;
  departure_source?: string;
  development_seed?: string | null;
  provenance?: string;
  tracking?: {snapshot?: {actual_arrival?:string|null;scheduled_arrival?:string|null;estimated_departure_delay?:number|null;time_provenance?:string}|null};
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
  const snapshot=flight.tracking?.snapshot;
  const early=flight.operational==='landed'&&snapshot?.actual_arrival&&snapshot.scheduled_arrival&&Date.parse(snapshot.actual_arrival)<Date.parse(snapshot.scheduled_arrival);
  const cardTone=flight.operational==='cancelled'?'cancelled':flight.operational==='diverted'?'diverted':flight.operational==='landed'?(flight.departure_delay!==null&&flight.departure_delay>=180?'severe':flight.departure_delay!==null&&flight.departure_delay>=15?'delayed':early?'early':flight.departure_delay===null?'landed':'ontime'):flight.operational==='scheduled'?'upcoming':['departed','in_flight'].includes(flight.operational||'')?'inflight':'unknown';
  const minutes=flight.departure_delay;
  const estimated=flight.operational==='scheduled'?snapshot?.estimated_departure_delay:null;
  const earlyMinutes=early?Math.round((Date.parse(snapshot!.scheduled_arrival!)-Date.parse(snapshot!.actual_arrival!))/60000):0;
  const approximate=flight.departure_source==='approximate_historical';
  const delayLabel=flight.operational==='cancelled'||flight.operational==='diverted'?null:flight.operational==='landed'&&earlyMinutes>0&&(minutes===null||minutes===0)?`提早抵達 ${duration(earlyMinutes)}`:flight.operational==='landed'&&minutes!==null?(minutes===0?'準時':`${minutes>=180?'嚴重延誤':'延誤'}${approximate?'約 ':' '}${duration(minutes)}`):estimated!==null&&estimated!==undefined&&estimated>0?`預估延誤 ${duration(estimated)}`:'延誤待確認';
  const delayClass=earlyMinutes>0&&(minutes===null||minutes===0)?'early':flight.operational==='landed'&&minutes!==null?(minutes>=180?'severe':minutes>0?'delayed':'ontime'):estimated? 'delayed':'unknown';
  const reaction = status === '延誤' ? 'cry' : status === '準時' ? 'cheer' : 'awkward';

  return (
    <article className={`ticket flight-tone-${cardTone}`}>
      <div className="flight-card-main">
        <div className="kicker">{flight.date} · <strong>{flight.number}</strong>{flight.development_seed&&<span className="fictional-flight-label">虛構開發資料</span>}</div>
        <div className="route">
          {!flight.origin&&!flight.destination?'航線待確認':<>{flight.origin || '出發地待確認'} <span aria-hidden="true">✈</span> {flight.destination || '目的地待確認'}</>}
        </div>
        <p className="flight-cities">
          {localizeCity(airports[flight.origin]?.city) || flight.origin || '尚無資料'}
          {' → '}
          {localizeCity(airports[flight.destination]?.city) || flight.destination || '尚無資料'}
        </p>
        <p className="flight-airline">
          {airlineIdentity(flight.airline,flight.date) || '航空公司待確認'}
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
        <span className={`badge operational-${flight.operational==='landed'&&flight.tracking?.snapshot?.actual_arrival?'arrived':flight.operational||'unknown'}`}>{operationalStatus(flight.operational,flight.tracking?.snapshot?.actual_arrival)}</span>
        {delayLabel && <span className={`badge ${delayClass}`}>{delayLabel}</span>}
        {caption && <p className="flight-reaction-caption">{caption}</p>}
        <Reaction kind={reaction} />
      </div>
      {children && <div className="flight-card-extra">{children}</div>}
    </article>
  );
}
