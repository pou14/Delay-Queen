import {
  completed,
  punctuality,
  type Flight,
} from './model';

export type MonthlyAchievementResult = {
  month: string;
  completed: number;
  delayed: number;
  onTime: number;
  delayRate: number;
  eligible: boolean;
  mercury: boolean;
  lucky: boolean;
};

function currentMonth(now: Date): string {
  // Monthly achievements follow Taiwan time (UTC+8).
  const taiwanTime = new Date(
    now.getTime() + 8 * 60 * 60 * 1000
  );

  return taiwanTime.toISOString().slice(0,7);
}

export function calculateMonthlyAchievements(
  flights: Flight[],
  now: Date = new Date()
) {
  const cutoff = currentMonth(now);

  const groups = new Map<
    string,
    {delayed: number; onTime: number}
  >();

  for (const flight of flights) {
    if (!completed(flight)) continue;

    const outcome = punctuality(flight);

    if (
      outcome !== 'Delayed' &&
      outcome !== 'On time'
    ) continue;

    if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(
      flight.date
    )) continue;

    const month = flight.date.slice(0, 7);

    // Current and future months cannot qualify.
    if (month >= cutoff) continue;

    const group = groups.get(month) ?? {
      delayed: 0,
      onTime: 0,
    };

    if (outcome === 'Delayed') {
      group.delayed++;
    } else {
      group.onTime++;
    }

    groups.set(month, group);
  }

  const months: MonthlyAchievementResult[] =
    [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, group]) => {
        const total = group.delayed + group.onTime;
        const eligible = total >= 3;

        return {
          month,
          completed: total,
          delayed: group.delayed,
          onTime: group.onTime,
          delayRate: group.delayed / total,
          eligible,

          // Exact integer comparison avoids rounding.
          mercury: eligible &&
            group.delayed * 10 > total * 7,

          lucky: eligible &&
            group.delayed === 0,
        };
      });

  return {
    months,
    mercuryMonths: months.filter(
      month => month.mercury
    ).length,
    luckyMonths: months.filter(
      month => month.lucky
    ).length,
  };
}
