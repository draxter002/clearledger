export const MINIMUM_NAME_MATCH_SCORE = 82;

export function normalizeName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function levenshteinDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  let current = new Array<number>(right.length + 1);

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    current[0] = leftIndex;
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        current[rightIndex - 1]! + 1,
        previous[rightIndex]! + 1,
        previous[rightIndex - 1]! + substitutionCost,
      );
    }
    [current, previous] = [previous, current];
  }

  return previous[right.length]!;
}

function sortTokens(value: string): string {
  return value.split(' ').sort().join(' ');
}

export function calculateNameMatchScore(leftName: string, rightName: string): number {
  const left = normalizeName(leftName);
  const right = normalizeName(rightName);
  if (left.length < 3 || right.length < 3) return 0;
  if (left === right) return 100;

  const directDistance = levenshteinDistance(left, right);
  const tokenSortedLeft = sortTokens(left);
  const tokenSortedRight = sortTokens(right);
  const sortedDistance = levenshteinDistance(tokenSortedLeft, tokenSortedRight);
  const maxLength = Math.max(left.length, right.length);
  const score = 100 * (1 - Math.min(directDistance, sortedDistance) / maxLength);
  return Math.round(Math.max(0, Math.min(100, score)) * 100) / 100;
}
