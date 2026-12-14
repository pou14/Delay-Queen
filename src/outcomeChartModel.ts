import {statusColors as palette} from './status-colors';
export type OutcomeDatum = {name: string; value: number};

const labels: Record<string, string> = {
  Delayed: '延誤',
  'Minor delay': '輕微延誤',
  'On time': '準時',
  Cancelled: '取消',
  Unknown: '待確認',
};

const colors: Record<string,string> = {
 Delayed:palette.delayed,延誤:palette.delayed,'Minor delay':palette.minorDelay,輕微延誤:palette.minorDelay,'On time':palette.onTime,準時:palette.onTime,
 Cancelled:palette.cancelled,取消:palette.cancelled,Unknown:palette.unknown,待確認:palette.unknown,
 待出發:palette.upcoming,已起飛:palette.inFlight,飛行中:palette.inFlight,轉降:palette.diverted,
};

export function outcomeColor(name: string) {
  return colors[name] ?? '#d9d4e5';
}

export function outcomeDetails(data: OutcomeDatum[]) {
  const counts = data.map(item => ({
    ...item,
    value: Number.isFinite(item.value) ? Math.max(0, item.value) : 0,
  }));
  const total = counts.reduce((sum, item) => sum + item.value, 0);
  return counts.map(item => ({
    ...item,
    label: labels[item.name] ?? item.name,
    color: outcomeColor(item.name),
    percentage: total ? Math.round(item.value / total * 100) : 0,
    total,
  }));
}
