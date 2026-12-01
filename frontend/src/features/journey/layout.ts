export const stationWidth = 264;
export const stationHeight = 142;
const lanes = [145, 75, 38, 85, 165, 200] as const;

export function stationPositions(keys: string[]) {
  return keys.map((key, index) => ({ key, ...stationPosition(index) }));
}

export function stationPosition(index: number) {
  const lane = (index % lanes.length + lanes.length) % lanes.length;
  return { x: 20 + index * 370, y: lanes[lane] ?? lanes[0] };
}
