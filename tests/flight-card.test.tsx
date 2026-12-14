import {describe, expect, it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {FlightCard} from '../src/FlightCard';

describe('shared flight card layout', () => {
  it('keeps route details on the left and status, delay, and reaction in the right column', () => {
    const markup = renderToStaticMarkup(
      <FlightCard
        flight={{
          number: 'BR52',
          date: '2025-01-15',
          airline: 'EVA Air',
          origin: 'TPE',
          destination: 'IAH',
          operational: 'landed',
          departure_delay: 95,
        }}
        airports={{
          TPE: {city: 'Taoyuan', country: 'Taiwan', lat: 25, lon: 121},
          IAH: {city: 'Houston', country: 'United States', lat: 30, lon: -95},
        }}
      />,
    );
    expect(markup.indexOf('flight-card-main')).toBeLessThan(markup.indexOf('flight-card-status'));
    expect(markup).toContain('BR52');
    expect(markup).toContain('TPE');
    expect(markup).toContain('桃園');
    expect(markup).toContain('休士頓');
    expect(markup).toContain('長榮航空');
    expect(markup).toContain('badge delayed');
    expect(markup).toContain('延誤 1 小時 35 分鐘');
    expect(markup).toContain('延誤反應');
  });

  it('keeps shared friend history read-only by rendering no edit controls', () => {
    const markup = renderToStaticMarkup(
      <FlightCard
        flight={{number: 'BR52', date: '2025-01-15', airline: 'EVA Air', origin: 'TPE', destination: 'IAH', operational: 'landed', departure_delay: 0}}
        airports={{}}
      />,
    );
    expect(markup).toContain('badge ontime');
    expect(markup).not.toContain('編輯');
    expect(markup).not.toContain('刪除');
  });

  it('labels fictional development records clearly', () => {
    const markup = renderToStaticMarkup(
      <FlightCard
        flight={{
          number: 'BR052',
          date: '2025-08-03',
          airline: 'EVA Air',
          origin: 'TPE',
          destination: 'IAH',
          operational: 'landed',
          departure_delay: 240,
          development_seed: 'poyi-v5-fictional-2026',
        }}
        airports={{}}
      />,
    );
    expect(markup).toContain('虛構開發資料');
  });

  it('shows linked AeroDataBox attribution on historical flight cards', () => {
    const markup = renderToStaticMarkup(
      <FlightCard
        flight={{number: 'BA117', date: '2026-09-12', airline: 'British Airways', origin: 'LHR', destination: 'JFK', operational: 'landed', departure_delay: null, provenance: 'aerodatabox'}}
        airports={{}}
      />,
    );
    expect(markup).toContain('航班資料來源：');
    expect(markup).toContain('href="https://aerodatabox.com/"');
    expect(markup).toContain('rel="noopener"');
    expect(markup).not.toContain('noreferrer');
    expect(markup).toContain('AeroDataBox');
  });
});

it('keeps a corrected departure delay consistent with an early arrival', async () => {
  const {withLiveSnapshot, stats} = await import('../src/model');
  const {ranks} = await import('../src/Rankings');
  const flight = withLiveSnapshot({id:'f',number:'BR52',date:'2025-01-15',airline:'BR',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:20,arrival_delay:0,notes:'',field_overrides:{departure_delay:{kind:'manual',value:52}},tracking:{source:'flightaware',state:'complete',last_checked_at:1,snapshot:{airline:'BR',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:45,arrival_delay:0,scheduled_arrival:'2025-01-15T12:00:00Z',actual_arrival:'2025-01-15T11:52:00Z'}}},Date.now());
  const markup=renderToStaticMarkup(<FlightCard flight={flight} airports={{}}/>);
  expect(markup).toContain('flight-tone-delayed');
  expect(markup).toContain('延誤 52 分鐘');
  expect(markup).toContain('早就知道那天晚點去機場');
  expect(stats([flight])).toMatchObject({total:52,delayed:1});
  expect(ranks([flight], f=>f.airline)[0]).toMatchObject({minutes:52,delayed:1});
});
