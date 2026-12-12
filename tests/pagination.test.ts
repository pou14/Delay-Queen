import {describe, expect, it} from 'vitest';
import {paginateItems} from '../src/Pagination';

describe('flight record pagination', () => {
  it('handles empty, exactly five, six, and larger lists', () => {
    expect(paginateItems([], 1)).toMatchObject({items: [], page: 1, totalPages: 1, start: 0, end: 0, total: 0});
    expect(paginateItems([1, 2, 3, 4, 5], 1).items).toEqual([1, 2, 3, 4, 5]);
    expect(paginateItems([1, 2, 3, 4, 5, 6], 1)).toMatchObject({items: [1, 2, 3, 4, 5], totalPages: 2, start: 1, end: 5});
    expect(paginateItems(Array.from({length: 13}, (_, index) => index + 1), 3)).toMatchObject({items: [11, 12, 13], page: 3, start: 11, end: 13, total: 13});
  });

  it('clamps a stale page after records are removed', () => {
    expect(paginateItems([1, 2, 3, 4, 5, 6], 3)).toMatchObject({items: [6], page: 2, totalPages: 2});
    expect(paginateItems([1], Number.NaN)).toMatchObject({items: [1], page: 1});
  });
});
