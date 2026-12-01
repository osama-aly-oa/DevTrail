import { expect, it } from 'vitest';
import { stationPositions } from './layout';

it('assigns stable positions with clearance for a growing history', () => {
  expect(stationPositions([])).toEqual([]);
  const keys = Array.from({ length: 36 }, (_, index) => String(index));
  const positions = stationPositions(keys);
  expect(positions.slice(0, 1)).toEqual(stationPositions(keys.slice(0, 1)));
  expect(positions.map(({ key }) => key)).toEqual(keys);
  expect(positions.slice(1).every(({ x }, index) => x - (positions[index]?.x ?? x) >= 264)).toBe(true);
});
