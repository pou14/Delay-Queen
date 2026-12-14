import {describe, expect, it} from 'vitest';
import {flightStatus, flightStatusClass, localizeCity, localizeCountry, localizeServiceMessage, localizeTrackingState, matchesHistoryFilter} from '../src/localization';

describe('Traditional Chinese flight labels', () => {
  it('localizes flight statuses without changing operational values', () => {
    expect(flightStatus({operational: 'landed', departure_delay: 31, date: '2025-01-01'})).toBe('延誤');
    expect(flightStatus({operational: 'landed', departure_delay: 14, date: '2025-01-01'})).toBe('準時');
    expect(flightStatus({operational: 'landed', departure_delay: 15, date: '2025-01-01'})).toBe('輕微延誤');
    expect(flightStatus({operational: 'scheduled', departure_delay: null, date: '2099-01-01'})).toBe('待出發');
    expect(flightStatus({operational: 'diverted', departure_delay: null, date: '2025-01-01'})).toBe('轉降');
    expect(flightStatusClass({operational: 'cancelled', departure_delay: null, date: '2025-01-01'})).toBe('cancelled');
  });

  it('keeps in-flight, diverted, and unknown records accessible in 待確認 and 全部', () => {
    for (const operational of ['unknown', 'in_flight', 'diverted']) {
      const flight = {operational, departure_delay: null, date: '2025-01-01'};
      expect(matchesHistoryFilter(flight, 'Unknown')).toBe(true);
      expect(matchesHistoryFilter(flight, 'All')).toBe(true);
    }
    expect(matchesHistoryFilter({operational: 'scheduled', departure_delay: null, date: ''}, 'scheduled')).toBe(true);
  });

  it('uses Taiwanese place names where known and leaves branded country names intact otherwise', () => {
    expect(localizeCity('San Francisco')).toBe('舊金山');
    expect(localizeCountry('Taiwan')).toBe('臺灣');
    expect(localizeCity('Unknown City')).toBe('Unknown City');
  });

  it('localizes provider coverage errors and monitoring states', () => {
    expect(localizeServiceMessage('This date is outside the supported historical window.')).toContain('超出歷史航班查詢支援範圍');
    expect(localizeServiceMessage('Enter a valid flight number, date, and status.')).toContain('請輸入有效的航班編號');
    expect(localizeTrackingState('awaiting')).toBe('待確認');
  });
});

describe('Historical flight status', () => {
  it('handles stale airborne statuses', () => {
    for (const operational of ['departed', 'in_flight']) {
      const flight = {
        operational,
        date: '2026-08-20',
        departure_delay: null
      };

      expect(flightStatus(flight)).toBe('待確認');
      expect(flightStatusClass(flight)).toBe('unknown');
      expect(matchesHistoryFilter(flight, 'Unknown')).toBe(true);
    }
  });

  it('preserves recent airborne statuses', () => {
    const date = new Date().toLocaleDateString('en-CA');

    expect(flightStatus({
      operational: 'in_flight',
      date,
      departure_delay: null
    })).toBe('飛行中');
  });

  it('preserves completed historical flights', () => {
    expect(flightStatus({
      operational: 'landed',
      date: '2026-08-20',
      departure_delay: 35
    })).toBe('延誤');
  });
});
