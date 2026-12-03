import { expect, it } from 'vitest';
import { roadOffset, roadPath, stationPosition, stationPositions, stationWidth } from './layout';

it('assigns stable positions with clearance for a growing history', () => {
  expect(stationPositions([])).toEqual([]);
  const keys = Array.from({ length: 36 }, (_, index) => String(index));
  const positions = stationPositions(keys);
  expect(positions.slice(0, 1)).toEqual(stationPositions(keys.slice(0, 1)));
  expect(positions.map(({ key }) => key)).toEqual(keys);
  expect(positions.slice(1).every(({ x }, index) => x - (positions[index]?.x ?? x) >= stationWidth)).toBe(true);
  expect(stationPosition(0).x - stationPosition(-1).x).toBeGreaterThan(stationWidth);
  expect(stationPosition(-1).y).toBe(stationPosition(5).y);
});

it('joins each neighboring station anchor with one smooth segment', () => {
  const stations = stationPositions(Array.from({ length: 120 }, (_, index) => String(index)));
  for (let index = 1; index < stations.length; index++) {
    const left = stations[index - 1]!;
    const right = stations[index]!;
    const fromY = left.y + roadOffset(index - 1);
    const toY = right.y + roadOffset(index);
    const segment = roadPath(left.x, fromY, right.x, toY);
    expect(segment).toMatch(new RegExp(`^M ${left.x},${fromY} C .* ${right.x},${toY}$`));
    expect(fromY).not.toBe(toY);
  }
});
