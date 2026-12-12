export type OutcomeDatum = {name: string; value: number};

const labels: Record<string, string> = {
  Delayed: '延誤',
  'On time': '準時',
  Cancelled: '取消',
  Unknown: '待確認',
};

const colors: Record<string, string> = {
  Delayed: '#e9a5c4',
  延誤: '#e9a5c4',
  'On time': '#a8d7c0',
  準時: '#a8d7c0',
  Cancelled: '#b49add',
  取消: '#b49add',
  Unknown: '#d9d4e5',
  待確認: '#d9d4e5',
  待出發: '#f2cf88',
  已起飛: '#8db7d0',
  飛行中: '#8db7d0',
  轉降: '#c4b5d5',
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
