import { describe, expect, it } from 'vitest';
import { calculateNameMatchScore, MINIMUM_NAME_MATCH_SCORE } from '../src/scoring/name-matching.js';

describe('watchlist name matching', () => {
  it('normalizes accents and punctuation before exact comparison', () => {
    expect(calculateNameMatchScore('Renée O’Connor, Ltd.', 'Renee O Connor Ltd')).toBe(100);
  });

  it('matches reordered tokens and minor spelling differences', () => {
    expect(calculateNameMatchScore('John Smith', 'Smith John')).toBe(100);
    expect(
      calculateNameMatchScore('Synthetic Owner 041-A', 'Synthetic Owner 041-B'),
    ).toBeGreaterThanOrEqual(MINIMUM_NAME_MATCH_SCORE);
  });

  it('rejects short and unrelated names instead of creating weak hits', () => {
    expect(calculateNameMatchScore('Li', 'Li')).toBe(0);
    expect(calculateNameMatchScore('Cedar Atlas', 'River Foundry')).toBeLessThan(
      MINIMUM_NAME_MATCH_SCORE,
    );
  });
});
