import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { businessListResponseSchema, onboardedBusinessSchema } from '@clearledger/shared';
import { app } from '../src/app.js';
import { prisma } from '../src/repositories/prisma.js';

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (!demoPassword) {
  throw new Error('DEMO_USER_PASSWORD must be configured before running API tests.');
}

const testId = randomUUID();
const taxId = testId.replace(/\D/g, '').slice(0, 9).padEnd(9, '7');
const agent = request.agent(app);
let businessId: string | undefined;

function draftInput(overrides: Record<string, unknown> = {}) {
  return {
    legalName: `Onboarding Test ${testId}`,
    country: 'US',
    taxId,
    industry: 'technology',
    website: 'https://clearledger.test',
    incorporatedOn: '2021-03-15',
    claimedRevenueUsd: 1250000,
    ...overrides,
  };
}

beforeAll(async () => {
  await agent
    .post('/auth/login')
    .send({ email: 'analyst1@clearledger.test', password: demoPassword })
    .expect(200);
});

afterAll(async () => {
  if (businessId) await prisma.business.deleteMany({ where: { id: businessId } });
  await prisma.$disconnect();
});

describe('business onboarding API', () => {
  it('creates, resumes, updates, lists, and submits a business draft', async () => {
    const invalidTaxId = await agent
      .post('/businesses')
      .send(draftInput({ taxId: '123' }))
      .expect(400);
    expect(invalidTaxId.body.error.code).toBe('validation_error');

    const created = await agent.post('/businesses').send(draftInput()).expect(201);
    const business = onboardedBusinessSchema.parse(created.body);
    businessId = business.id;
    expect(business).toMatchObject({
      legalName: `Onboarding Test ${testId}`,
      country: 'US',
      taxId: `${taxId.slice(0, 2)}-${taxId.slice(2)}`,
      taxIdType: 'ein',
      status: 'draft',
      owners: [],
    });

    const duplicate = await agent
      .post('/businesses')
      .send(draftInput({ legalName: `Duplicate ${testId}` }))
      .expect(409);
    expect(duplicate.body.error.code).toBe('business_tax_id_exists');

    const resumed = await agent.get(`/businesses/${business.id}`).expect(200);
    expect(onboardedBusinessSchema.parse(resumed.body)).toEqual(business);

    const draftList = await agent.get('/businesses?page=1&pageSize=10&status=draft').expect(200);
    const list = businessListResponseSchema.parse(draftList.body);
    expect(list.businesses).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: business.id, status: 'draft' })]),
    );

    const incompleteSubmission = await agent.post(`/businesses/${business.id}/submit`).expect(400);
    expect(incompleteSubmission.body.error.code).toBe('onboarding_incomplete');
    await expect(
      prisma.business.findUniqueOrThrow({ where: { id: business.id } }),
    ).resolves.toMatchObject({ status: 'DRAFT' });

    const updated = await agent
      .patch(`/businesses/${business.id}`)
      .send(
        draftInput({
          owners: [
            {
              name: `Owner ${testId}`,
              dob: '1980-04-20',
              nationality: 'US',
              ownershipPct: 100,
            },
          ],
        }),
      )
      .expect(200);
    expect(onboardedBusinessSchema.parse(updated.body).owners).toEqual([
      expect.objectContaining({
        name: `Owner ${testId}`,
        dob: '1980-04-20',
        nationality: 'US',
        ownershipPct: 100,
      }),
    ]);

    const submitted = await agent.post(`/businesses/${business.id}/submit`).expect(200);
    expect(onboardedBusinessSchema.parse(submitted.body).status).toBe('pending');
    await agent.patch(`/businesses/${business.id}`).send(draftInput()).expect(409);
  });

  it('requires an authenticated onboarding role and validates owner totals', async () => {
    const unauthenticated = await request(app).get('/businesses');
    expect(unauthenticated.status).toBe(401);

    const auditor = request.agent(app);
    await auditor
      .post('/auth/login')
      .send({ email: 'auditor@clearledger.test', password: demoPassword })
      .expect(200);
    const forbidden = await auditor.get('/businesses');
    expect(forbidden.status).toBe(403);
    await auditor
      .post('/businesses')
      .send(draftInput({ taxId: `${taxId.slice(0, 2)}-${taxId.slice(2)}` }))
      .expect(403);

    await agent
      .post('/businesses')
      .send(draftInput({ country: 'GB', taxId: '12345' }))
      .expect(400);
    await agent
      .post('/businesses')
      .send(draftInput({ country: 'IN', taxId: 'INVALID' }))
      .expect(400);

    const invalidOwners = await agent
      .post('/businesses')
      .send(
        draftInput({
          taxId: `${taxId.slice(0, 8)}${taxId[8] === '9' ? '8' : '9'}`,
          owners: [
            { name: 'Owner One', ownershipPct: 60 },
            { name: 'Owner Two', ownershipPct: 41 },
          ],
        }),
      )
      .expect(400);
    expect(invalidOwners.body.error.code).toBe('validation_error');
  });

  it.each([
    ['GB', `GB${taxId}`, 'vat'],
    ['IN', `22AAAAA${taxId.slice(0, 4)}A1Z5`, 'gstin'],
  ] as const)(
    'derives the %s tax-ID type from its validated country format',
    async (country, id, type) => {
      let createdId: string | undefined;
      try {
        const response = await agent
          .post('/businesses')
          .send(
            draftInput({
              legalName: `Onboarding ${country} ${testId}`,
              country,
              taxId: id,
            }),
          )
          .expect(201);
        createdId = response.body.id as string;
        expect(response.body).toMatchObject({ country, taxIdType: type, status: 'draft' });
      } finally {
        if (createdId) await prisma.business.deleteMany({ where: { id: createdId } });
      }
    },
  );
});
