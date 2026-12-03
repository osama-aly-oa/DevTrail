export const stationWidth = 260;
export const stationHeight = 198;
const step = 352;

export function stationPositions(keys: string[]) {
  return keys.map((key, index) => ({ key, ...stationPosition(index) }));
}

export function stationPosition(index: number) {
  const roadY = index === 0 ? 319 : Math.abs(index % 2) ? 188 : 390;
  return { x: 16 + index * step, y: roadY - roadOffset(index) };
}

export function roadOffset(index: number) {
  return Math.abs(index % 2) ? 22 : 177;
}

export function roadPath(fromX: number, fromY: number, toX: number, toY: number) {
  const bend = (toX - fromX) * .46;
  return `M ${fromX},${fromY} C ${fromX + bend},${fromY} ${toX - bend},${toY} ${toX},${toY}`;
}
