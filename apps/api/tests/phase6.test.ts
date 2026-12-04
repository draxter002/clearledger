import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  auditListResponseSchema,
  dashboardStatsSchema,
  ownershipGraphResponseSchema,
  riskRuleListResponseSchema,
  riskRulesResponseSchema,
  riskSimulationResponseSchema,
  riskThresholdSettingsSchema,
} from '@clearledger/shared';
import { app } from '../src/app.js';
import { prisma } from '../src/repositories/prisma.js';

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (!demoPassword) {
  throw new Error('DEMO_USER_PASSWORD must be configured before running API tests.');
}

const admin = request.agent(app);
const analyst = request.agent(app);
const auditor = request.agent(app);
let ownershipBusinessId: string;
let cleanupState:
  | {
      autoApproveBelow: number;
      escalateAt: number;
      ruleName: string;
      ruleWeight: number;
    }
  | undefined;

beforeAll(async () => {
  await Promise.all([
    admin
      .post('/auth/login')
      .send({ email: 'admin@clearledger.test', password: demoPassword })
      .expect(200),
    analyst
      .post('/auth/login')
      .send({ email: 'analyst1@clearledger.test', password: demoPassword })
      .expect(200),
    auditor
      .post('/auth/login')
      .send({ email: 'auditor@clearledger.test', password: demoPassword })
      .expect(200),
  ]);
  const business = await prisma.business.findFirst({
    where: { taxId: 'KP-CL-000041' },
    select: { id: true },
  });
  if (!business) throw new Error('Seed data is missing; run `npm run db:setup` before API tests.');
  ownershipBusinessId = business.id;
});

afterAll(async () => {
  try {
    if (cleanupState) {
      await admin
        .put('/rules/thresholds')
        .send({
          autoApproveBelow: cleanupState.autoApproveBelow,
          escalateAt: cleanupState.escalateAt,
        })
        .expect(200);
      const activeRules = riskRulesResponseSchema.parse(
        (await admin.get('/rules').expect(200)).body,
      ).rules;
      const currentRule = activeRules.find((rule) => rule.name === cleanupState?.ruleName);
      if (!currentRule) throw new Error('Updated test rule is missing during test cleanup.');
      await admin
        .put(`/rules/${currentRule.id}`)
        .send({ weight: cleanupState.ruleWeight })
        .expect(200);
    }
  } finally {
    await prisma.$disconnect();
  }
});

describe('Phase 6 APIs', () => {
  it('serves dashboard metrics and simulates threshold changes without persisting them', async () => {
    await request(app).get('/dashboard/stats').expect(401);
    const stats = dashboardStatsSchema.parse(
      (await auditor.get('/dashboard/stats').expect(200)).body,
    );
    expect(stats.queueDepth).toBe(
      stats.casesByStatus.open +
        stats.casesByStatus.in_review +
        stats.casesByStatus.awaiting_information +
        stats.casesByStatus.escalated,
    );

    const simulation = riskSimulationResponseSchema.parse(
      (await analyst.post('/simulate').send({ autoApproveBelow: 30, escalateAt: 70 }).expect(200))
        .body,
    );
    expect(
      simulation.counts.auto_approve + simulation.counts.review + simulation.counts.escalate,
    ).toBe(simulation.sampleSize);
    await analyst.post('/simulate').send({ autoApproveBelow: 70, escalateAt: 30 }).expect(400);
  });

  it('returns the recursive ownership tree to auditors', async () => {
    const graph = ownershipGraphResponseSchema.parse(
      (await auditor.get(`/businesses/${ownershipBusinessId}/ownership-graph`).expect(200)).body,
    );

    expect(graph.owners.length).toBeGreaterThan(1);
    expect(graph.owners.some((owner) => owner.depth > 1)).toBe(true);
    expect(graph.owners.find((owner) => owner.depth === 2)?.effectiveOwnershipPct).toBeCloseTo(56);
    await request(app).get('/businesses/not-a-uuid/ownership-graph').expect(401);
  });

  it('keeps rules and threshold writes admin-only, versioned, and auditable', async () => {
    const initial = riskRulesResponseSchema.parse((await analyst.get('/rules').expect(200)).body);
    const initialThresholds = initial.thresholds;
    const initialRule = initial.rules.find((rule) => rule.name === 'Country risk tier');
    if (!initialRule) throw new Error('Seed data is missing the country risk rule.');
    cleanupState = {
      autoApproveBelow: initialThresholds.autoApproveBelow,
      escalateAt: initialThresholds.escalateAt,
      ruleName: initialRule.name,
      ruleWeight: initialRule.weight,
    };

    await analyst
      .put('/rules/thresholds')
      .send({ autoApproveBelow: 29, escalateAt: 70 })
      .expect(403);
    await analyst
      .put(`/rules/${initialRule.id}`)
      .send({ weight: initialRule.weight + 1 })
      .expect(403);

    const nextThresholds = riskThresholdSettingsSchema.parse(
      (
        await admin
          .put('/rules/thresholds')
          .send({
            autoApproveBelow: Math.max(0, initialThresholds.autoApproveBelow - 1),
            escalateAt: initialThresholds.escalateAt,
          })
          .expect(200)
      ).body,
    );
    expect(nextThresholds.version).toBe(initialThresholds.version + 1);

    const requestedWeight = initialRule.weight + 1;
    const rules = riskRuleListResponseSchema.parse(
      (await admin.put(`/rules/${initialRule.id}`).send({ weight: requestedWeight }).expect(200))
        .body,
    ).rules;
    expect(rules).toHaveLength(initial.rules.length);
    expect(rules.find((rule) => rule.name === initialRule.name)).toMatchObject({
      weight: requestedWeight,
      version: initialRule.version + 1,
    });
    expect(rules.reduce((total, rule) => total + rule.weight, 0)).toBe(100);

    const audit = auditListResponseSchema.parse(
      (await admin.get('/audit?page=1&pageSize=100').expect(200)).body,
    );
    expect(audit.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'risk_threshold.updated' }),
        expect.objectContaining({ action: 'risk_rule.weight_changed' }),
      ]),
    );
  });
});
