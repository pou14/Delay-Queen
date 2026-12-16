import {
  stats,
  completed,
  punctuality,
  travelStats,
  type AirportInfo,
  type Flight,
} from './model';

import {airlineKey} from './airlines';
import {departureTier,isDiaryDelayed} from './punctuality';
import {calculateMonthlyAchievements} from './achievement-monthly';

import {
  achievementDefinitions,
  achievementLevel,
  achievementTiers,
  type AchievementDefinition,
} from './achievement-levels';

export type AchievementProgress = {
  definition: AchievementDefinition;
  progress: number;
  level: number;
  nextTarget: number | null;
  remaining: number;
  fraction: number;
  rarity: typeof achievementTiers[number] | null;
  legacyEligible: boolean;
};

export type AchievementProgressOptions = {
  // Supply only evidence that is permitted for this calculation.
  // Temporary provider data must not become durable unlock history.
  airports?: Record<string, AirportInfo>;
  now?: Date;
};



function knownMinutes(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function delayMinutes(flight: Flight): number {
  return knownMinutes(flight.departure_delay)
    ? Math.max(0, flight.departure_delay)
    : 0;
}

function airportCode(value: string): string {
  return value.trim().toUpperCase();
}


function qualifyingAirports(flights: Flight[]): number {
  const groups = new Map<string, number>();

  for (const flight of flights) {
    const code = airportCode(flight.origin);

    if (!code) continue;

    groups.set(
      code,
      (groups.get(code) ?? 0) + delayMinutes(flight)
    );
  }

  return [...groups.values()].filter(minutes => minutes >= 600).length;
}

function delayedCountries(
  flights: Flight[],
  airports: Record<string, AirportInfo>
): number {
  const countries = new Set<string>();

  for (const flight of flights) {
    const country = airports[airportCode(flight.origin)]?.country
      ?.trim().toUpperCase();

    if (country) countries.add(country);
  }

  return countries.size;
}


function flightWeekday(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const parsed = new Date(date + 'T00:00:00Z');

  if (!Number.isFinite(parsed.getTime())) return null;
  if (parsed.toISOString().slice(0, 10) !== date) return null;

  return parsed.getUTCDay();
}

function distinctDelayedAirlines(flights: Flight[]): number {
  const keys = flights
    .filter(f => f.airline.trim())
    .map(f => airlineKey(f.airline, f.date))
    .filter(Boolean);

  return new Set(keys).size;
}

function roundTripJackpots(flights: Flight[]): number {
  const pairs = new Map<string, Set<string>>();

  for (const f of flights) {
    const origin = airportCode(f.origin);
    const destination = airportCode(f.destination);

    if (!origin || !destination || origin === destination)
      continue;

    const key = JSON.stringify([origin, destination].sort());
    const directions = pairs.get(key) ?? new Set<string>();

    directions.add(origin);
    pairs.set(key, directions);
  }

  return [...pairs.values()]
    .filter(directions => directions.size === 2).length;
}

function mixedFlightNumbers(flights: Flight[]): number {
  const groups = new Map<string, Set<string>>();

  for (const f of flights) {
    const number = f.number.trim().toUpperCase()
      .replace(/\s+/g, '');

    const outcome = punctuality(f);

    if (!number ||
        (outcome !== 'Delayed' && outcome !== 'On time'))
      continue;

    const outcomes = groups.get(number) ?? new Set<string>();

    outcomes.add(outcome);
    groups.set(number, outcomes);
  }

  return [...groups.values()]
    .filter(outcomes => outcomes.size === 2).length;
}

function doubleTroubleDays(flights: Flight[]): number {
  const days = new Map<string, number>();

  for (const f of flights) {
    if (flightWeekday(f.date) === null) continue;

    days.set(f.date, (days.get(f.date) ?? 0) + 1);
  }

  return [...days.values()].filter(n => n >= 2).length;
}

function alternatingStreak(flights: Flight[]): number {
  const ordered = [...flights].sort(
    (a, b) => a.date.localeCompare(b.date)
      || a.id.localeCompare(b.id)
  );

  let previous: 'Delayed' | 'On time' | null = null;
  let current = 0;
  let longest = 0;

  for (const flight of ordered) {
    const outcome = punctuality(flight);

    if (outcome !== 'Delayed' && outcome !== 'On time') {
      previous = null;
      current = 0;
      continue;
    }

    current = previous !== null && previous !== outcome
      ? current + 1
      : 1;

    longest = Math.max(longest, current);
    previous = outcome;
  }

  return longest;
}


/**
 * Calculate current achievement progress.
 *
 * This is a pure calculation, not durable unlock history.
 * Callers choose the permitted flight view before calling it.
 *
 * Original achievements preserve their existing calculations.
 * New delay-count achievements use the diary's 15-minute cutoff.
 */
export function calculateAchievementProgress(
  flights: Flight[],
  options: AchievementProgressOptions = {}
): AchievementProgress[] {
  const airports = options.airports ?? {};
  const done = flights.filter(completed);

  const delayed = done.filter(
    flight => isDiaryDelayed(flight.departure_delay)
  );

  // Preserve the original achievement cutoff:
  // delayed > 30 minutes; on time <= 30 minutes.
  const totals = stats(flights);
  const ordered = [...done].sort(
    (a,b) => a.date.localeCompare(b.date)
  );

  let delayStreak = 0;
  let onTimeStreak = 0;
  let longestDelay = 0;
  let longestOnTime = 0;

  const majorDelayed = done.filter(
    f => departureTier(f.departure_delay) === 'delayed'
  );

  const airlines = new Map<string,number>();

  for (const f of ordered) {
    const tier = departureTier(f.departure_delay);

    delayStreak = tier === 'delayed'
      ? delayStreak + 1 : 0;

    onTimeStreak = tier !== 'unknown' && tier !== 'delayed'
      ? onTimeStreak + 1 : 0;

    longestDelay = Math.max(longestDelay,delayStreak);
    longestOnTime = Math.max(longestOnTime,onTimeStreak);
  }

  for (const f of majorDelayed) {
    if (!f.airline) continue;
    const key = airlineKey(f.airline,f.date);
    airlines.set(key,(airlines.get(key) ?? 0)+1);
  }

  const values = new Map<string,number>([
    ['Delay Queen',totals.majorDelayed],
    ['Vacation Cancelled',totals.cancelled],
    ['Walking Might Be Faster',totals.longest ?? 0],
    ['Déjà Vu',longestDelay],
    ['Finally Lucky',longestOnTime],
    ['Personal Best',totals.onTime+totals.minorDelayed],
    ['Airport Roulette',new Set(
      majorDelayed.map(f=>f.origin).filter(Boolean)
    ).size],
    ['Frequent Flyer',totals.done],
    ['It’s Not You, It’s the Airline',
      Math.max(0,...airlines.values())],
  ]);

  values.set('airport-home', qualifyingAirports(delayed));

  values.set(
    'bubble-tea',
    delayed.filter(f => delayMinutes(f) >= 60).length
  );

  values.set(
    'two-movies',
    delayed.filter(f => delayMinutes(f) >= 240).length
  );

  values.set(
    'airport-hotel',
    delayed.filter(f => delayMinutes(f) >= 720).length
  );


  values.set('world-tour', delayedCountries(delayed, airports));


  values.set('roller-coaster', alternatingStreak(done));

  values.set(
    'ultimate-queen',
    done.reduce((sum, flight) => sum + delayMinutes(flight), 0)
  );


  values.set('delay-magnet', distinctDelayedAirlines(delayed));

  values.set('almost-on-time', done.filter(f =>
    knownMinutes(f.departure_delay) &&
    f.departure_delay >= 15 &&
    f.departure_delay < 30
  ).length);

  values.set('globe-trotter',
    travelStats(done, airports).distanceKm);

  values.set('round-trip-jackpot', roundTripJackpots(delayed));

  values.set('schrodinger-flight', mixedFlightNumbers(done));

  values.set('unlucky-weekdays', new Set(
    delayed.map(f => flightWeekday(f.date))
      .filter(day => day !== null)
  ).size);

  values.set('double-trouble', doubleTroubleDays(delayed));

  values.set('weekend-delay', delayed.filter(f => {
    const day = flightWeekday(f.date);
    return day === 0 || day === 6;
  }).length);

  const monthly = calculateMonthlyAchievements(
    flights,
    options.now
  );

  values.set('mercury-month', monthly.mercuryMonths);
  values.set('lucky-goddess', monthly.luckyMonths);

  return achievementDefinitions.map(definition => {
    const raw = values.get(definition.id) ?? 0;

    const progress = Number.isFinite(raw)
      ? Math.max(0, raw)
      : 0;

    const level = achievementLevel(definition, progress);
    const nextTarget = definition.thresholds[level] ?? null;

    return {
      definition,
      progress,
      level,
      nextTarget,
      remaining: nextTarget === null
        ? 0
        : Math.max(0, nextTarget - progress),
      fraction: nextTarget === null
        ? 1
        : Math.min(1, progress / nextTarget),
      rarity: level > 0
        ? achievementTiers[level - 1]
        : null,
      legacyEligible: definition.legacy !== undefined
        && progress >= definition.legacy,
    };
  });
}

export function summarizeAchievementProgress(
  progress: AchievementProgress[]
) {

  return {
    totalAchievements: progress.length,
    totalLevels: progress.reduce(
      (sum, item) => sum + item.definition.thresholds.length,
      0
    ),
    unlockedAchievements: progress.filter(
      item => item.level > 0
    ).length,
    unlockedLevels: progress.reduce(
      (sum, item) => sum + item.level,
      0
    ),
    rarityCounts: achievementTiers.map(
      (_, index) => progress.filter(
        item => item.level >= index + 1
      ).length
    ),
  };
}
