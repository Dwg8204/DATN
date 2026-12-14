// AptiMate practice scoring. Keep fractional Part 3 credit until the part is totalled.
const pointsPerAnswer: Record<number, number> = { 1: 2, 2: 1, 3: 16 / 7, 4: 2 };

export function readingItemPoints(partNumber: number) {
  return pointsPerAnswer[partNumber];
}

export function roundReadingPoints(points: number) {
  return Number(points.toFixed(2));
}

export function readingPartPoints(partNumber: number, count: number) {
  return roundReadingPoints(count * readingItemPoints(partNumber));
}
