import {describe, expect, it} from 'vitest';
import {filterFlightsForMonth, formatMonth, shiftMonth} from '../src/localization';

describe('monthly flight history navigation', () => {
  it('navigates across year boundaries in both directions', () => {
    expect(shiftMonth('2025-01', -1)).toBe('2024-12');
    expect(shiftMonth('2024-12', 1)).toBe('2025-01');
    expect(shiftMonth('2024-02', -12)).toBe('2023-02');
  });

  it('formats the selected calendar month in Traditional Chinese', () => {
    expect(formatMonth('2025-01')).toContain('2025');
    expect(formatMonth('2025-01')).toContain('1');
  });

  it('rejects invalid month keys instead of silently shifting', () => {
    expect(() => shiftMonth('2025-13', 1)).toThrow('月份格式無效');
  });

  it('shows only matching records from the selected calendar month', () => {
    const flights = [
      {id: 'dec', date: '2024-12-31', number: 'BR1', airline: 'EVA', origin: 'TPE', destination: 'LAX', operational: 'landed', departure_delay: 30},
      {id: 'jan', date: '2025-01-01', number: 'BR2', airline: 'EVA', origin: 'TPE', destination: 'LAX', operational: 'landed', departure_delay: 0},
    ];
    expect(filterFlightsForMonth(flights, '2025-01', 'All').map(flight => flight.id)).toEqual(['jan']);
    expect(filterFlightsForMonth(flights, '2025-01', 'On time').map(flight => flight.id)).toEqual(['jan']);
    expect(filterFlightsForMonth(flights, '2025-01', 'Delayed')).toEqual([]);
  });
});
