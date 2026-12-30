import type {Flight} from './model';
import {monthTotals} from './flightAnalytics';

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

  const months: MonthlyAchievementResult[] = monthTotals(flights).filter(m=>m.known>0&&m.month<cutoff).map(m=>{
        const month=m.month,group={delayed:m.delayed,onTime:m.known-m.delayed};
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
