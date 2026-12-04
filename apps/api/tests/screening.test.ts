import { randomUUID } from 'node:crypto';
import { BusinessStatus, ScreeningCategory } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { screenBusinessResponseSchema } from '@clearledger/shared';
import { app } from '../src/app.js';
import { prisma } from '../src/repositories/prisma.js';
import { normalizeName } from '../src/scoring/name-matching.js';

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (!demoPassword) {
  throw new Error('DEMO_USER_PASSWORD must be configured before running API tests.');
}

const testId = randomUUID();
const watchlistName = `Synthetic screening test list ${testId}`;
const foreignWatchlistName = `Foreign screening test list ${testId}`;
const ownerName = `Synthetic screening test owner ${testId}`;
const agent = request.agent(app);
let businessId: string | undefined;

function getBusinessId(): string {
  if (!businessId) throw new Error('Screening test business was not created.');
  return businessId;
}

beforeAll(async () => {
  await agent
    .post('/auth/login')
    .send({ email: 'analyst1@clearledger.test', password: demoPassword })
    .expect(200);

  const business = await prisma.business.create({
    data: {
      legalName: `Screening Test Business ${testId}`,
      country: 'US',
      taxId: `US-SCREEN-${testId}`,
      industry: 'technology',
      status: BusinessStatus.PENDING,
      incorporatedOn: new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1)),
      claimedRevenueUsd: 1_250_000,
      owners: {
        create: [{ name: ownerName, ownershipPct: 100, nationality: 'US' }],
      },
    },
    select: { id: true },
  });
  businessId = business.id;

  await prisma.watchlistEntry.create({
    data: {
      listName: watchlistName,
      name: ownerName,
      normalizedName: normalizeName(ownerName),
      category: ScreeningCategory.SANCTIONS,
      country: 'US',
    },
  });
  await prisma.watchlistEntry.create({
    data: {
      listName: foreignWatchlistName,
      name: ownerName,
      normalizedName: normalizeName(ownerName),
      category: ScreeningCategory.PEP,
      country: 'GB',
    },
  });
});

afterAll(async () => {
  if (businessId) await prisma.business.delete({ where: { id: businessId } });
  await prisma.watchlistEntry.deleteMany({
    where: { listName: { in: [watchlistName, foreignWatchlistName] } },
  });
  await prisma.$disconnect();
});

describe('business screening API', () => {
  it('persists screening hits and an explainable risk assessment atomically', async () => {
    const id = getBusinessId();
    const first = await agent.post(`/businesses/${id}/screen`).expect(201);
    expect(screenBusinessResponseSchema.parse(first.body)).toEqual(first.body);
    expect(first.body.screeningRun).toMatchObject({ businessId: id, type: 'initial' });
    expect(first.body.screeningRun.hits).toEqual([
      expect.objectContaining({
        listName: watchlistName,
        matchedName: ownerName,
        matchScore: 100,
        category: 'sanctions',
      }),
    ]);
    expect(first.body.riskAssessment).toMatchObject({
      businessId: id,
      decision: 'review',
      breakdown: {
        engineVersion: 1,
        rules: expect.arrayContaining([
          expect.objectContaining({
            name: 'Business age',
            score: 100,
            reason: expect.stringContaining('$1,250,000 USD'),
          }),
        ]),
      },
    });

    const second = await agent.post(`/businesses/${id}/screen`).expect(201);
    expect(second.body.screeningRun.type).toBe('manual');
    expect(await prisma.screeningRun.count({ where: { businessId: id } })).toBe(2);
    expect(await prisma.riskAssessment.count({ where: { businessId: id } })).toBe(2);
    expect(await prisma.case.count({ where: { businessId: id } })).toBe(1);
    expect(
      await prisma.auditEvent.count({
        where: {
          entityType: 'case',
          entityId: (
            await prisma.case.findFirstOrThrow({
              where: { businessId: id },
              select: { id: true },
            })
          ).id,
          action: 'case.created',
        },
      }),
    ).toBe(1);
  });

  it('rejects malformed business identifiers and prevents auditor writes', async () => {
    const id = getBusinessId();
    await agent.post('/businesses/not-a-uuid/screen').expect(400);

    const auditor = request.agent(app);
    await auditor
      .post('/auth/login')
      .send({ email: 'auditor@clearledger.test', password: demoPassword })
      .expect(200);

    const runCountBefore = await prisma.screeningRun.count({ where: { businessId: id } });
    const response = await auditor.post(`/businesses/${id}/screen`).expect(403);
    expect(response.body.error.code).toBe('forbidden');
    expect(await prisma.screeningRun.count({ where: { businessId: id } })).toBe(runCountBefore);
  });
});
