import {displayAirlineIdentity as airlineIdentity} from './ui-text';
import {uiText,displayPhrase,displayCity,displayCountry} from './ui-text';

import type {ReactNode} from 'react';
import type {AirportInfo} from './model';
import {flightStatus, isPastUnconfirmed, localizeCity, localizeCountry} from './localization';
import {Reaction} from './Reaction';
import {operationalStatus} from './FlightTimes';
import {delayReaction} from './flight-reactions';
import {duration} from './duration';
import {departureTier,departureTone} from './punctuality';
import {calculateFlightTimes,completionHint,completedDeparture,diaryDeparture,type TimingInput,type DepartureSource} from './smart-flight';
import type {FlightOverrides} from './model';

type FlightCardRecord = {
  number: string;
  date: string;
  airline: string;
  origin: string;
  destination: string;
  operational?: string;
  departure_delay: number | null;
  departure_source?: DepartureSource|null;
  arrival_confirmed?:boolean;
  completion_estimated?:boolean;
  early_arrival_minutes?:number;
  retained_departure_estimate?:number|null;retained_departure_is_estimated?:boolean;
  development_seed?: string | null;
  provenance?: string;
  field_overrides?:FlightOverrides;
  tracking?: {snapshot?: TimingInput|null};
};

export function AeroDataBoxAttribution() {
  return <small className="provider-attribution">{uiText("航班資料來源：")}<a href="https://aerodatabox.com/" target="_blank" rel="noopener">AeroDataBox</a></small>;
}

export function FlightCard({
  flight:input,
  airports,
  children,
}: {
  flight: FlightCardRecord;
  airports: Record<string, AirportInfo>;
  children?: ReactNode;
}) {
  const resolved=diaryDeparture(input.departure_delay,input.tracking?.snapshot,!!input.field_overrides?.departure_delay,input.departure_source??undefined,input.retained_departure_estimate,input.field_overrides?.actual_departure?.kind==='cleared',input.retained_departure_is_estimated!==false,input.field_overrides?.actual_arrival?.kind==='cleared');
  const effectiveDelay=completedDeparture(
    resolved,input.operational,!!input.field_overrides?.departure_delay
  );
  const flight=['landed','departed','in_flight'].includes(input.operational??'')?{...input,departure_delay:effectiveDelay.minutes,departure_source:effectiveDelay.source}:input;
  const status = flightStatus(flight), pastUnconfirmed=isPastUnconfirmed(flight);
  const snapshot=flight.tracking?.snapshot;
  const hint=snapshot&&!flight.field_overrides?.operational?completionHint(snapshot,flight.operational):null;
  const caption = hint?uiText(uiText("資料來源尚未確認最終狀態，可手動確認。")):pastUnconfirmed?uiText(uiText("資料來源尚未確認最終航班狀態")):delayReaction(flight);
  const early=flight.operational==='landed'&&(!!flight.early_arrival_minutes||!!(snapshot?.actual_arrival&&snapshot.scheduled_arrival&&Date.parse(snapshot.actual_arrival)<Date.parse(snapshot.scheduled_arrival)));
  const minutes=flight.departure_delay;
  const departureKnown=minutes!==null&&['landed','departed','in_flight'].includes(flight.operational??'');
  const shift=snapshot?calculateFlightTimes(snapshot).departureShift:null;
  const estimated=departureKnown||flight.field_overrides?.departure_delay?.kind==='cleared'||shift===null?null:Math.max(0,shift);
  const displayedMinutes=departureKnown?minutes:estimated;
  const tier=departureTier(displayedMinutes);
  const tone=departureTone(displayedMinutes);
  // Operational states retain their own colors until completion. Early arrival
  // must not override an orange/red departure delay.
  const cardTone=(hint||pastUnconfirmed)?'unknown':flight.operational==='cancelled'?'cancelled':flight.operational==='diverted'?'diverted':flight.operational==='landed'?(tone==='unknown'?(early?'early':'landed'):tone==='ontime'&&early?'early':tone):flight.operational==='scheduled'?'upcoming':['departed','in_flight'].includes(flight.operational||'')?'inflight':'unknown';
  const earlyMinutes=early?(flight.early_arrival_minutes??Math.round((Date.parse(snapshot!.scheduled_arrival!)-Date.parse(snapshot!.actual_arrival!))/60000)):0;
  const approximate=flight.departure_source==='approximate_historical';
  const estimatedKnown=flight.departure_source==='estimated';
  const minorLabel=tier==='minor-delay'&&displayedMinutes!==null?`差不多啦 · ${estimatedKnown||!departureKnown?'預估延誤 ':approximate?'晚出發約 ':'晚出發 '}${duration(displayedMinutes)}`:null;
  const delayLabel=flight.operational==='cancelled'||flight.operational==='diverted'?null:minorLabel??(flight.operational==='landed'&&earlyMinutes>0&&(minutes===null||minutes===0)?`提早抵達 ${duration(earlyMinutes)}`:departureKnown&&minutes!==null?(estimatedKnown?(minutes===0?'預估準時':minutes<=30?`預估準時 · 晚出發 ${duration(minutes)}`:`預估延誤 ${duration(minutes)}`):minutes<=30?(minutes===0?'準時':`準時 · 晚出發${approximate?'約 ':' '}${duration(minutes)}`):`${minutes>=180?'嚴重延誤':'延誤'}${approximate?'約 ':' '}${duration(minutes)}`):estimated!==null?(estimated===0?'預估準時':estimated<=30?`預估準時 · 晚出發 ${duration(estimated)}`:`預估延誤 ${duration(estimated)}`):'延誤待確認');
  const delayClass=earlyMinutes>0&&(minutes===null||minutes===0)&&tier!=='minor-delay'&&tier!=='delayed'?'early':tone;
  const reaction = status === '輕微延誤' ? 'minor-delay' : status === '延誤' ? 'cry' : status === '準時' ? 'cheer' : 'awkward';

  return (
    <article className={`ticket flight-tone-${cardTone}`}>
      <div className="flight-card-main">
        <div className="kicker">{flight.date} · <strong>{flight.number}</strong>{flight.development_seed&&<span className="fictional-flight-label">{uiText("虛構開發資料")}</span>}</div>
        <div className="route">
          {!flight.origin&&!flight.destination?uiText(uiText("航線待確認")):<>{flight.origin || uiText(uiText("出發地待確認"))} <span aria-hidden="true">✈</span> {flight.destination || uiText(uiText("目的地待確認"))}</>}
        </div>
        <p className="flight-cities">
          {displayCity(airports[flight.origin]?.city,localizeCity) || flight.origin || uiText(uiText("尚無資料"))}
          {' → '}
          {displayCity(airports[flight.destination]?.city,localizeCity) || flight.destination || uiText(uiText("尚無資料"))}
        </p>
        <p className="flight-airline">
          {airlineIdentity(flight.airline,flight.date) || uiText(uiText("航空公司待確認"))}
          {(airports[flight.origin]?.country || airports[flight.destination]?.country) && (
            <small>
              {' · '}
              {[...new Set([
                displayCountry(airports[flight.origin]?.country,localizeCountry),
                displayCountry(airports[flight.destination]?.country,localizeCountry),
              ].filter(Boolean))].join(' · ')}
            </small>
          )}
        </p>
        {flight.provenance === 'aerodatabox' && <AeroDataBoxAttribution />}
      </div>
      <div className="flight-card-status">
        <span className={`badge operational-${(hint||pastUnconfirmed)?'unknown':flight.operational==='landed'?'arrived':flight.operational||'unknown'}`}>{displayPhrase(flight.completion_estimated?uiText(uiText("已抵達")):hint??(flight.operational==='landed'&&flight.arrival_confirmed?uiText(uiText("已抵達")):operationalStatus(flight.operational,flight.tracking?.snapshot?.actual_arrival,flight.date)))}</span>
        {flight.operational==='landed'&&flight.arrival_confirmed===false&&!snapshot?.actual_arrival&&<small>{uiText('抵達時間待確認')}</small>}
        {delayLabel && <span className={`badge ${delayClass}`}>{displayPhrase(delayLabel)}</span>}
        {caption && <p className="flight-reaction-caption">{uiText(caption)}</p>}
        
        <Reaction kind={reaction} />
      </div>
      {children && <div className="flight-card-extra">{children}</div>}
    </article>
  );
}
