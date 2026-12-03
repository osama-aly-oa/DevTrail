import { expect, it } from 'vitest';
import { streaks } from '../src/domain/analytics.ts';

it('keeps a current streak alive through an empty current day', () => {
  const dates = ['2025-01-01', '2025-01-02', '2025-01-02', '2025-01-03'];
  expect(streaks(dates, '2025-01-04')).toEqual({ currentStreak: 3, longestStreak: 3 });
  expect(streaks(dates, '2025-01-05')).toEqual({ currentStreak: 0, longestStreak: 3 });
});
