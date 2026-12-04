import { describe, expect, it } from 'vitest';
import { AppError } from '../src/middleware/app-error.js';
import { rebalanceRuleWeights } from '../src/services/rules.service.js';

const ruleSnapshots = [
  { id: 'country', name: 'Country risk tier', version: 1, weight: 20 },
  { id: 'age', name: 'Business age', version: 1, weight: 15 },
  { id: 'industry', name: 'Industry risk', version: 1, weight: 15 },
  { id: 'screening', name: 'Screening hits', version: 1, weight: 25 },
  { id: 'ownership', name: 'Ownership opacity', version: 1, weight: 15 },
  { id: 'website', name: 'Website signals', version: 1, weight: 10 },
];

describe('risk rule weight rebalancing', () => {
  it('rebalances other active weights proportionally and keeps 3-decimal precision', () => {
    const weights = rebalanceRuleWeights(ruleSnapshots, 'country', 30);

    expect(weights.get('Country risk tier')).toBe(30);
    expect(weights.get('Business age')).toBe(13.125);
    expect(weights.get('Industry risk')).toBe(13.125);
    expect(weights.get('Screening hits')).toBe(21.875);
    expect([...weights.values()].reduce((total, weight) => total + weight, 0)).toBe(100);
    expect([...weights.values()].every((weight) => weight > 0)).toBe(true);
  });

  it('keeps every rule positive at the narrowest remaining weight', () => {
    const weights = rebalanceRuleWeights(ruleSnapshots, 'country', 99.995);

    expect([...weights.values()].reduce((total, weight) => total + weight, 0)).toBe(100);
    expect([...weights.values()].filter((weight) => weight === 0.001)).toHaveLength(5);
  });

  it('rejects a rule weight outside the active rule set', () => {
    expect(() => rebalanceRuleWeights(ruleSnapshots, 'unknown', 25)).toThrow(AppError);
  });
});
