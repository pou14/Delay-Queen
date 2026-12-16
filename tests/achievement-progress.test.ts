import {describe, it, expect} from 'vitest';

import {
  independentFlight,
  type AirportInfo,
  type Flight,
} from '../src/model';

import {
  calculateAchievementProgress,
  summarizeAchievementProgress,
} from '../src/achievement-progress';

function flight(overrides: Partial<Flight> = {}): Flight {
  return {
    id: '1',
    number: 'BR52',
    date: '2025-01-01',
    airline: 'EVA',
    origin: 'TPE',
    destination: 'IAH',
    operational: 'landed',
    departure_delay: 0,
    arrival_delay: null,
    notes: '',
    ...overrides,
  };
}

function sequence(delays: (number | null)[]): Flight[] {
  return delays.map((delay, index) => flight({
    id: String(index + 1),
    date: `2025-01-${String(index + 1).padStart(2, '0')}`,
    departure_delay: delay,
  }));
}

const airports: Record<string, AirportInfo> = {
  TPE: {city:'Taipei', country:'TW', lat:25, lon:121},
  TSA: {city:'Taipei', country:'TW', lat:25, lon:121},
  IAH: {city:'Houston', country:'US', lat:30, lon:-95},
  DFW: {city:'Dallas', country:'US', lat:33, lon:-97},
  NRT: {city:'Tokyo', country:'JP', lat:36, lon:140},
};

function calculate(flights: Flight[]) {
  return calculateAchievementProgress(flights, {airports});
}

function award(flights: Flight[], id: string) {
  const result = calculate(flights).find(
    item => item.definition.id === id
  );

  if (!result) throw new Error(`Missing achievement: ${id}`);

  return result;
}

describe('Achievement progress 2.0', () => {
  it('returns all 26 achievements with 130 collectible levels', () => {
    const result = calculate([]);
    const summary = summarizeAchievementProgress(result);

    expect(result).toHaveLength(26);
    expect(summary.totalLevels).toBe(130);
    expect(summary.unlockedLevels).toBe(0);
    expect(result.every(a => a.level === 0)).toBe(true);
  });

  it('preserves the existing progress of all 9 active legacy awards', () => {
    const flights = [
      ...sequence([0, 14, 15, 30, 31, 300, null, 720]),
      flight({
        id:'cancelled',
        operational:'cancelled',
      }),
    ];

    const result = calculate(flights);

    const expected = {
      'Delay Queen':3,
      'Vacation Cancelled':1,
      'Walking Might Be Faster':720,
      'Déjà Vu':2,
      'Finally Lucky':4,
      'Personal Best':4,
      'Airport Roulette':1,
      'Frequent Flyer':8,
      'It’s Not You, It’s the Airline':3,
    };

    for (const [id,progress] of Object.entries(expected)) {
      expect(
        result.find(a=>a.definition.id===id)?.progress,
        id
      ).toBe(progress);
    }
  });

  it('preserves the original greater-than-30-minute cutoff', () => {
    const flights = sequence([14, 15, 30, 31]);

    expect(award(flights, 'Delay Queen').progress).toBe(1);
    expect(award(flights, 'Personal Best').progress).toBe(3);
    expect(award(flights, 'It’s Not You, It’s the Airline').progress).toBe(1);
  });

  it('checks the exact one-hour boundary', () => {
    expect(
      award(sequence([59]), 'bubble-tea').progress
    ).toBe(0);

    expect(
      award(sequence([60]), 'bubble-tea').progress
    ).toBe(1);
  });

  it('checks the exact four-hour boundary', () => {
    expect(
      award(sequence([239]), 'two-movies').progress
    ).toBe(0);

    expect(
      award(sequence([240]), 'two-movies').progress
    ).toBe(1);
  });

  it('checks the exact twelve-hour boundary', () => {
    expect(
      award(sequence([719]), 'airport-hotel').progress
    ).toBe(0);

    expect(
      award(sequence([720]), 'airport-hotel').progress
    ).toBe(1);
  });

  it('counts each airport only after reaching 600 minutes', () => {
    expect(
      award(sequence([300, 299]), 'airport-home').progress
    ).toBe(0);

    expect(
      award(sequence([300, 300]), 'airport-home').progress
    ).toBe(1);

    const flights = [
      ...sequence([300, 300]),
      flight({
        id:'3',
        origin:'IAH',
        departure_delay:600,
      }),
      flight({
        id:'4',
        origin:'DFW',
        departure_delay:599,
      }),
    ];

    expect(award(flights, 'airport-home').progress).toBe(2);
  });

  it('normalizes airport codes and excludes missing codes', () => {
    const flights = [
      flight({id:'1', origin:'tpe', departure_delay:300}),
      flight({id:'2', origin:' TPE ', departure_delay:300}),
      flight({id:'3', origin:'', departure_delay:720}),
    ];

    expect(award(flights, 'airport-home').progress).toBe(1);
  });

  it('groups repeated airline names and excludes blank airlines', () => {
    const flights = [
      flight({id:'1', airline:'EVA', departure_delay:15}),
      flight({id:'2', airline:'EVA', departure_delay:30}),
      flight({id:'3', airline:'United', departure_delay:60}),
      flight({id:'4', airline:'', departure_delay:720}),
    ];

    expect(award(flights, 'delay-magnet').progress).toBe(2);
  });

  it('counts distinct departure countries at the new cutoff', () => {
    const flights = [
      flight({id:'1', origin:'TPE', departure_delay:15}),
      flight({id:'2', origin:'TSA', departure_delay:30}),
      flight({id:'3', origin:'IAH', departure_delay:60}),
      flight({id:'4', origin:'NRT', departure_delay:14}),
      flight({id:'5', origin:'', departure_delay:60}),
    ];

    expect(award(flights, 'world-tour').progress).toBe(2);
  });



  it('counts the longest alternating sequence using the diary cutoff', () => {
    const flights = sequence([14, 15, 0, 30, 14, 31]);

    expect(
      award(flights, 'roller-coaster').progress
    ).toBe(6);
  });

  it('breaks alternating sequences at unknown or repeated outcomes', () => {
    expect(
      award(
        sequence([0, 15, null, 0, 15, 0]),
        'roller-coaster'
      ).progress
    ).toBe(3);

    expect(
      award(
        sequence([0, 15, 30, 0, 31]),
        'roller-coaster'
      ).progress
    ).toBe(3);
  });

  it('does not treat unknown delays as on time', () => {
    const flights = sequence([null, null, null]);

    expect(award(flights, 'Personal Best').progress).toBe(0);
    expect(award(flights, 'Finally Lucky').progress).toBe(0);
    expect(award(flights, 'roller-coaster').progress).toBe(0);
  });

  it('excludes upcoming flights and includes cancellations only where eligible', () => {
    const flights = [
      flight({
        id:'1',
        operational:'scheduled',
        departure_delay:720,
      }),
      flight({
        id:'2',
        operational:'cancelled',
        departure_delay:720,
      }),
      flight({
        id:'3',
        operational:'in_flight',
        departure_delay:720,
      }),
    ];

    expect(award(flights, 'Vacation Cancelled').progress).toBe(1);
    expect(award(flights, 'Frequent Flyer').progress).toBe(0);
    expect(award(flights, 'bubble-tea').progress).toBe(0);
    expect(award(flights, 'ultimate-queen').progress).toBe(0);
  });

  it('accumulates nonnegative departure minutes, including minor delays', () => {
    const flights = sequence([10, 15, 30, 60, -10, null]);

    expect(
      award(flights, 'ultimate-queen').progress
    ).toBe(115);
  });

  it('calculates rarity and next-level progress', () => {
    const result = award(
      sequence([60, 60, 60]),
      'bubble-tea'
    );

    expect(result.level).toBe(2);
    expect(result.rarity?.icon).toBe('🥈');
    expect(result.nextTarget).toBe(5);
    expect(result.remaining).toBe(2);
    expect(result.fraction).toBeCloseTo(0.6);
  });

  it('handles maximum level without a nonexistent next target', () => {
    const flights = Array.from({length:20}, (_, index) =>
      flight({
        id:String(index),
        departure_delay:60,
      })
    );

    const result = award(flights, 'bubble-tea');

    expect(result.level).toBe(5);
    expect(result.rarity?.icon).toBe('👑');
    expect(result.nextTarget).toBeNull();
    expect(result.remaining).toBe(0);
    expect(result.fraction).toBe(1);
  });

  it('counts every earned collectible rarity level', () => {
    const result = award(sequence([60, 60, 60]), 'bubble-tea');
    const summary = summarizeAchievementProgress([result]);

    expect(summary.unlockedAchievements).toBe(1);
    expect(summary.unlockedLevels).toBe(2);
    expect(summary.rarityCounts).toEqual([1, 1, 0, 0, 0]);
  });

  it('identifies legacy Personal Best eligibility without granting an unearned new level', () => {
    const result = award(sequence([0]), 'Personal Best');

    expect(result.legacyEligible).toBe(true);
    expect(result.level).toBe(0);
    expect(result.nextTarget).toBe(5);
  });



  it('can calculate retained progress without temporary historical overlays', () => {
    const historical = flight({
      departure_delay:720,
      provenance:'aerodatabox',
      independent_fields:{
        airline:'EVA',
        origin:'TPE',
        destination:'IAH',
        operational:'landed',
        departure_delay:0,
        arrival_delay:null,
      },
      tracking:{
        source:'aerodatabox',
        state:'completed',
        last_checked_at:null,
      },
    });

    expect(
      award([historical], 'airport-hotel').progress
    ).toBe(1);

    expect(
      award([independentFlight(historical)], 'airport-hotel').progress
    ).toBe(0);
  });

  it('does not mutate input flight records or their order', () => {
    const flights = sequence([0, 15, 0]).reverse();
    const before = JSON.stringify(flights);

    calculate(flights);

    expect(JSON.stringify(flights)).toBe(before);
  });
});


describe('Replacement achievements', () => {
  it('counts distinct delayed airlines', () => {
    const flights = [
      flight({id:'1', airline:'EVA', departure_delay:15}),
      flight({id:'2', airline:'EVA', departure_delay:60}),
      flight({id:'3', airline:'United', departure_delay:15}),
      flight({id:'4', airline:' ', departure_delay:60}),
      flight({id:'5', airline:'Delta', departure_delay:14}),
    ];
    expect(award(flights,'delay-magnet').progress).toBe(2);
  });

  it('counts only delays from 15 through 29 minutes', () => {
    expect(award(sequence([0,14,15,29,30,31,null]),
      'almost-on-time').progress).toBe(2);
  });

  it('accumulates distance only for completed known routes', () => {
    const first = flight({id:'1'});
    const distance = award([first],'globe-trotter').progress;

    expect(distance).toBeGreaterThan(12000);
    expect(distance).toBeLessThan(14000);

    expect(award([
      first,
      flight({id:'2'}),
      flight({id:'3', operational:'scheduled'}),
      flight({id:'4', origin:''}),
    ],'globe-trotter').progress).toBeCloseTo(distance * 2, 0);
  });

  it('counts a delayed round trip only once', () => {
    const flights = [
      flight({id:'1', departure_delay:15}),
      flight({id:'2', departure_delay:60}),
      flight({id:'3', origin:'IAH', destination:'TPE',
        departure_delay:15}),
    ];

    expect(award(flights.slice(0,2),
      'round-trip-jackpot').progress).toBe(0);

    expect(award(flights,
      'round-trip-jackpot').progress).toBe(1);
  });

  it('counts flight numbers with both outcomes', () => {
    const flights = [
      flight({id:'1', number:'BR52', departure_delay:0}),
      flight({id:'2', number:' br 52 ', departure_delay:15}),
      flight({id:'3', number:'BR52', departure_delay:60}),
      flight({id:'4', number:'BR51', departure_delay:null}),
    ];

    expect(award(flights,
      'schrodinger-flight').progress).toBe(1);
  });

  it('counts distinct weekdays rather than flights', () => {
    const flights = [
      flight({id:'1', date:'2025-01-01', departure_delay:15}),
      flight({id:'2', date:'2025-01-08', departure_delay:60}),
      flight({id:'3', date:'2025-01-02', departure_delay:15}),
    ];

    expect(award(flights,
      'unlucky-weekdays').progress).toBe(2);
  });

  it('counts each double-delay day only once', () => {
    const flights = [
      flight({id:'1', departure_delay:15}),
      flight({id:'2', departure_delay:30}),
      flight({id:'3', departure_delay:60}),
      flight({id:'4', date:'2025-01-02', departure_delay:15}),
    ];

    expect(award(flights,
      'double-trouble').progress).toBe(1);
  });

  it('counts weekend delays but not weekday delays', () => {
    const flights = [
      flight({id:'1', date:'2025-01-04', departure_delay:15}),
      flight({id:'2', date:'2025-01-05', departure_delay:60}),
      flight({id:'3', date:'2025-01-06', departure_delay:60}),
      flight({id:'4', date:'2025-01-05', departure_delay:14}),
    ];

    expect(award(flights,
      'weekend-delay').progress).toBe(2);
  });
});
