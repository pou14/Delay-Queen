import {describe, expect, it} from 'vitest';
import {outcomeDetails} from '../src/outcomeChartModel';

describe('outcome chart data', () => {
  it('calculates counts and percentages from the displayed chart population', () => {
    expect(outcomeDetails([
      {name: 'Delayed', value: 2},
      {name: 'On time', value: 1},
      {name: 'Cancelled', value: 1},
      {name: 'Unknown', value: 0},
    ])).toMatchObject([
      {label: '延誤', value: 2, percentage: 50, color: '#e9a5c4'},
      {label: '準時', value: 1, percentage: 25, color: '#a8d7c0'},
      {label: '取消', value: 1, percentage: 25, color: '#b49add'},
      {label: '待確認', value: 0, percentage: 0, color: '#d9d4e5'},
    ]);
  });

  it('keeps empty and invalid counts at zero without invalid percentages', () => {
    expect(outcomeDetails([{name: 'Delayed', value: Number.NaN}, {name: 'On time', value: -1}]))
      .toMatchObject([{value: 0, percentage: 0}, {value: 0, percentage: 0}]);
    expect(outcomeDetails([])).toEqual([]);
  });
});
