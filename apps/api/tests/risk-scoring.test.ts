import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  classifyRiskDecision,
  evaluateRiskScore,
  HIGH_REVENUE_THRESHOLD_USD,
  type ConfiguredRiskRule,
  type RiskScoringInput,
} from '../src/scoring/risk-scoring.js';

const ruleDefinitions = [
  ['Country risk tier', 20],
  ['Business age', 15],
  ['Industry risk', 15],
  ['Screening hits', 25],
  ['Ownership opacity', 15],
  ['Website signals', 10],
] as const;

function createRules(): ConfiguredRiskRule[] {
  return ruleDefinitions.map(([name, weight]) => ({
    id: randomUUID(),
    name,
    version: 1,
    weight,
  }));
}

function createInput(overrides: Partial<RiskScoringInput> = {}): RiskScoringInput {
  return {
    business: {
      legalName: 'Cedar Atlas LLC',
      country: 'US',
      industry: 'technology',
      incorporatedOn: new Date('2010-01-01T00:00:00.000Z'),
      claimedRevenueUsd: null,
      website: 'https://cedar.com',
    },
    owners: [
      { id: 'owner-a', name: 'Named Owner A', parentOwnerId: null },
      { id: 'owner-b', name: 'Named Owner B', parentOwnerId: null },
    ],
    screeningHits: [],
    rules: createRules(),
    asOf: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('risk scoring engine', () => {
  it('returns a deterministic, weighted explanation for every active rule', () => {
    const result = evaluateRiskScore(createInput());

    expect(result).toMatchObject({ totalScore: 6, decision: 'auto_approve', ruleVersion: 1 });
    expect(result.breakdown.rules).toHaveLength(6);
    expect(result.breakdown.rules.map(({ name }) => name)).toEqual(
      ruleDefinitions.map(([name]) => name),
    );
    expect(result.breakdown.rules.find(({ name }) => name === 'Screening hits')).toMatchObject({
      score: 0,
      reason: 'No watchlist matches were found.',
    });
    expect(
      Math.round(result.breakdown.rules.reduce((total, rule) => total + rule.contribution, 0)),
    ).toBe(result.totalScore);
  });

  it('raises the business-age score when a new business claims high USD revenue', () => {
    const youngBusiness = {
      ...createInput().business,
      incorporatedOn: new Date('2024-12-01T00:00:00.000Z'),
    };
    const withoutHighRevenue = evaluateRiskScore(
      createInput({
        business: { ...youngBusiness, claimedRevenueUsd: HIGH_REVENUE_THRESHOLD_USD - 0.01 },
      }),
    );
    const withHighRevenue = evaluateRiskScore(
      createInput({
        business: { ...youngBusiness, claimedRevenueUsd: HIGH_REVENUE_THRESHOLD_USD },
      }),
    );

    expect(withoutHighRevenue.breakdown.rules[1]?.score).toBe(60);
    expect(withHighRevenue.breakdown.rules[1]).toMatchObject({
      score: 90,
      reason: expect.stringContaining('$1,000,000 USD'),
    });
  });

  it('uses the strongest weighted screening category and keeps the reason explainable', () => {
    const result = evaluateRiskScore(
      createInput({
        screeningHits: [
          {
            listName: 'Synthetic PEP list',
            matchedName: 'Synthetic PEP Subject',
            matchScore: 99,
            category: 'pep',
          },
          {
            listName: 'Synthetic sanctions list',
            matchedName: 'Synthetic Sanctions Subject',
            matchScore: 90,
            category: 'sanctions',
          },
        ],
      }),
    );

    expect(result.breakdown.rules[3]).toMatchObject({
      score: 90,
      reason: expect.stringContaining('Synthetic sanctions list'),
    });
  });

  it('treats broken ownership hierarchies as opaque', () => {
    const result = evaluateRiskScore(
      createInput({
        owners: [
          { id: 'owner-a', name: 'Owner A', parentOwnerId: 'owner-b' },
          { id: 'owner-b', name: 'Owner B', parentOwnerId: 'owner-a' },
        ],
      }),
    );

    expect(result.breakdown.rules[4]).toMatchObject({
      score: 100,
      reason: expect.stringContaining('cycle'),
    });
  });

  it.each([
    [0, 'auto_approve'],
    [29, 'auto_approve'],
    [30, 'review'],
    [69, 'review'],
    [70, 'escalate'],
    [100, 'escalate'],
  ] as const)('maps score %i to %s', (score, expectedDecision) => {
    expect(classifyRiskDecision(score)).toBe(expectedDecision);
  });

  it('uses the threshold version and boundaries provided for an assessment', () => {
    const thresholds = { version: 4, autoApproveBelow: 20, escalateAt: 60 };
    const result = evaluateRiskScore(createInput({ thresholds }));

    expect(result).toMatchObject({ decision: 'auto_approve', thresholdVersion: 4 });
    expect(result.breakdown.thresholds).toEqual(thresholds);
    expect(classifyRiskDecision(20, thresholds)).toBe('review');
    expect(classifyRiskDecision(60, thresholds)).toBe('escalate');
  });

  it('rejects rule weights that do not sum to 100', () => {
    const input = createInput();
    input.rules[0] = { ...input.rules[0]!, weight: 19 };

    expect(() => evaluateRiskScore(input)).toThrow(/must sum to 100/);
  });

  it('rejects invalid claimed revenue values', () => {
    const input = createInput({
      business: { ...createInput().business, claimedRevenueUsd: -1 },
    });

    expect(() => evaluateRiskScore(input)).toThrow(/non-negative USD amount/);
  });
});
