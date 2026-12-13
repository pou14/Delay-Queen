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
    expect(markup).toContain('EVA Air');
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
