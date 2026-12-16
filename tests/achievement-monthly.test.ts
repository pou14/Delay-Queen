import {describe, it, expect} from 'vitest';
import {type Flight} from '../src/model';

import {
  calculateMonthlyAchievements,
} from '../src/achievement-monthly';

import {
  calculateAchievementProgress,
} from '../src/achievement-progress';

const now = new Date('2026-12-15T04:00:00Z');

function flight(
  overrides: Partial<Flight> = {}
): Flight {
  return {
    id:'1',
    number:'BR52',
    date:'2026-11-01',
    airline:'EVA',
    origin:'TPE',
    destination:'IAH',
    operational:'landed',
    departure_delay:0,
    arrival_delay:null,
    notes:'',
    ...overrides,
  };
}

function monthFlights(
  month: string,
  delays: (number | null)[]
): Flight[] {
  return delays.map((delay, index) => flight({
    id:`${month}-${index}`,
    date:`${month}-${String(index + 1).padStart(2,'0')}`,
    departure_delay:delay,
  }));
}

function calculate(flights: Flight[]) {
  return calculateMonthlyAchievements(flights, now);
}

describe('Monthly achievements', () => {
  it('returns zero for an empty diary', () => {
    const result = calculate([]);

    expect(result.mercuryMonths).toBe(0);
    expect(result.luckyMonths).toBe(0);
    expect(result.months).toEqual([]);
  });

  it('requires at least three eligible flights', () => {
    expect(calculate(
      monthFlights('2026-11', [60,60])
    ).mercuryMonths).toBe(0);

    expect(calculate(
      monthFlights('2026-11', [0,0])
    ).luckyMonths).toBe(0);
  });

  it('qualifies three delayed flights', () => {
    expect(calculate(
      monthFlights('2026-11', [15,30,31])
    ).mercuryMonths).toBe(1);
  });

  it('does not qualify exactly 70 percent', () => {
    const result = calculate(monthFlights(
      '2026-11',
      [15,15,15,15,15,15,15,0,0,0]
    ));

    expect(result.months[0].delayRate).toBe(0.7);
    expect(result.mercuryMonths).toBe(0);
  });

  it('qualifies 75 percent', () => {
    expect(calculate(
      monthFlights('2026-11', [15,15,15,0])
    ).mercuryMonths).toBe(1);
  });

  it('does not round 70.59 percent down to 70', () => {
    const result = calculate(monthFlights(
      '2026-11',
      [...Array(12).fill(15), ...Array(5).fill(0)]
    ));

    expect(result.mercuryMonths).toBe(1);
  });

  it('uses the 14 and 15 minute boundary', () => {
    expect(calculate(
      monthFlights('2026-11', [0,10,14])
    ).luckyMonths).toBe(1);

    expect(calculate(
      monthFlights('2026-11', [0,10,15])
    ).luckyMonths).toBe(0);
  });

  it('excludes unknown delays from the denominator', () => {
    const result = calculate(
      monthFlights('2026-11', [0,0,0,null])
    );

    expect(result.luckyMonths).toBe(1);
    expect(result.months[0].completed).toBe(3);
  });

  it('does not count unknown toward minimum flights', () => {
    expect(calculate(
      monthFlights('2026-11', [0,0,null])
    ).luckyMonths).toBe(0);
  });

  it('excludes cancelled and upcoming flights', () => {
    const result = calculate([
      ...monthFlights('2026-11', [0,0,0]),
      flight({
        id:'cancelled',
        operational:'cancelled',
        departure_delay:720,
      }),
      flight({
        id:'upcoming',
        operational:'scheduled',
        departure_delay:720,
      }),
    ]);

    expect(result.months[0].completed).toBe(3);
    expect(result.luckyMonths).toBe(1);
  });

  it('excludes current and future months', () => {
    const result = calculate([
      ...monthFlights('2026-11', [0,0,0]),
      ...monthFlights('2026-12', [0,0,0]),
      ...monthFlights('2027-01', [15,15,15]),
    ]);

    expect(result.months).toHaveLength(1);
    expect(result.luckyMonths).toBe(1);
    expect(result.mercuryMonths).toBe(0);
  });

  it('handles the January year boundary', () => {
    const result = calculateMonthlyAchievements(
      monthFlights('2026-12', [15,15,15]),
      new Date('2026-12-31T16:00:00Z')
    );

    expect(result.mercuryMonths).toBe(1);
  });

  it('excludes December just before Taiwan midnight', () => {
    const result = calculateMonthlyAchievements(
      monthFlights('2026-12', [15,15,15]),
      new Date('2026-12-31T15:59:59.999Z')
    );

    expect(result.mercuryMonths).toBe(0);
  });

  it('unlocks December at Taiwan midnight', () => {
    const result = calculateMonthlyAchievements(
      monthFlights('2026-12', [15,15,15]),
      new Date('2026-12-31T16:00:00Z')
    );

    expect(result.mercuryMonths).toBe(1);
  });

  it('applies the same cutoff to lucky months', () => {
    const flights = monthFlights('2026-12', [0,0,0]);

    expect(calculateMonthlyAchievements(
      flights,
      new Date('2026-12-31T15:59:59Z')
    ).luckyMonths).toBe(0);

    expect(calculateMonthlyAchievements(
      flights,
      new Date('2026-12-31T16:00:00Z')
    ).luckyMonths).toBe(1);
  });

  it('handles February month-end in Taiwan', () => {
    const flights = monthFlights('2027-02', [15,15,15]);

    expect(calculateMonthlyAchievements(
      flights,
      new Date('2027-02-28T15:59:59Z')
    ).mercuryMonths).toBe(0);

    expect(calculateMonthlyAchievements(
      flights,
      new Date('2027-02-28T16:00:00Z')
    ).mercuryMonths).toBe(1);
  });

  it('counts nonconsecutive qualifying months', () => {
    const result = calculate([
      ...monthFlights('2026-01', [15,15,15]),
      ...monthFlights('2026-03', [0,0,0]),
      ...monthFlights('2026-05', [15,15,15]),
      ...monthFlights('2026-09', [0,0,0]),
    ]);

    expect(result.mercuryMonths).toBe(2);
    expect(result.luckyMonths).toBe(2);
  });

  it('connects monthly progress to achievement levels', () => {
    const result = calculateAchievementProgress([
      ...monthFlights('2026-01', [15,15,15]),
      ...monthFlights('2026-03', [15,15,15]),
      ...monthFlights('2026-05', [0,0,0]),
    ], {now});

    const mercury = result.find(
      a => a.definition.id === 'mercury-month'
    );

    const lucky = result.find(
      a => a.definition.id === 'lucky-goddess'
    );

    expect(mercury?.progress).toBe(2);
    expect(mercury?.level).toBe(2);
    expect(mercury?.rarity?.icon).toBe('🥈');

    expect(lucky?.progress).toBe(1);
    expect(lucky?.level).toBe(1);
    expect(lucky?.rarity?.icon).toBe('🥉');
  });
});
