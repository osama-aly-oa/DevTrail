const lanes = [150, 65, 30, 105, 185, 210] as const;

export function stationPositions(keys: string[]) {
  return keys.map((key, index) => ({ key, ...stationPosition(index) }));
}

export function stationPosition(index: number) {
  return { x: 20 + index * 360, y: lanes[index % lanes.length] ?? lanes[0] };
}
