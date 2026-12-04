import { createHash, randomUUID } from 'node:crypto';
import {
  BusinessStatus,
  CasePriority,
  CaseStatus,
  RiskDecision,
  ScreeningRunType,
} from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  publicRfiRequestSchema,
  rfiRequestCreateResponseSchema,
  rfiRequestsResponseSchema,
} from '@clearledger/shared';
import { app } from '../src/app.js';
import { prisma } from '../src/repositories/prisma.js';
import { ScreeningRepository } from '../src/repositories/screening.repository.js';
import type { RiskScoringResult } from '../src/scoring/risk-scoring.js';

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (!demoPassword) {
  throw new Error('DEMO_USER_PASSWORD must be configured before running API tests.');
}

const analyst = request.agent(app);
const auditor = request.agent(app);
const runId = randomUUID();
const pdf = Buffer.from('%PDF-1.7\nClearLedger synthetic test document\n%%EOF\n');
let businessId: string;
let caseId: string;
let analystId: string;
let monitoringBusinessId: string;

beforeAll(async () => {
  await Promise.all([
    analyst
      .post('/auth/login')
      .send({ email: 'analyst1@clearledger.test', password: demoPassword })
      .expect(200),
    auditor
      .post('/auth/login')
      .send({ email: 'auditor@clearledger.test', password: demoPassword })
      .expect(200),
  ]);
  const [analystUser, business] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { email: 'analyst1@clearledger.test' },
      select: { id: true },
    }),
    prisma.business.create({
      data: {
        legalName: `Phase 7 RFI Business ${runId}`,
        country: 'US',
        taxId: `US-PHASE7-${runId}`,
        industry: 'technology',
        status: BusinessStatus.ACTIVE,
      },
      select: { id: true },
    }),
  ]);
  analystId = analystUser.id;
  businessId = business.id;
  const caseRecord = await prisma.case.create({
    data: { businessId, status: CaseStatus.OPEN, priority: CasePriority.MEDIUM },
    select: { id: true },
  });
  caseId = caseRecord.id;
});

afterAll(async () => {
  if (businessId) await prisma.business.delete({ where: { id: businessId } });
  if (monitoringBusinessId) {
    await prisma.business.delete({ where: { id: monitoringBusinessId } });
  }
  await prisma.$disconnect();
});

describe('phase 7 monitoring, exports, and RFI', () => {
  it('creates secure RFI links and returns a case to the queue after all documents arrive', async () => {
    const firstRequest = rfiRequestCreateResponseSchema.parse(
      (
        await analyst
          .post(`/cases/${caseId}/rfi-requests`)
          .send({ description: 'Upload a synthetic business registration document.' })
          .expect(201)
      ).body,
    );
    const secondRequest = rfiRequestCreateResponseSchema.parse(
      (
        await analyst
          .post(`/cases/${caseId}/rfi-requests`)
          .send({ description: 'Upload a synthetic address verification document.' })
          .expect(201)
      ).body,
    );
    const firstTokenHash = createHash('sha256').update(firstRequest.token).digest('hex');
    const savedRequest = await prisma.rfiRequest.findUniqueOrThrow({
      where: { id: firstRequest.id },
    });
    expect(savedRequest.tokenHash).toBe(firstTokenHash);
    expect(savedRequest.tokenHash).not.toContain(firstRequest.token);
    expect((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).status).toBe(
      CaseStatus.AWAITING_INFORMATION,
    );

    const publicRequest = publicRfiRequestSchema.parse(
      (await request(app).get(`/rfi/${firstRequest.token}`).expect(200)).body,
    );
    expect(publicRequest).toMatchObject({
      description: 'Upload a synthetic business registration document.',
      status: 'pending',
    });

    await request(app)
      .post(`/rfi/${secondRequest.token}/document`)
      .set('content-type', 'image/jpeg')
      .set('x-file-name', encodeURIComponent('invalid.jpg'))
      .send(pdf)
      .expect(415);

    await request(app)
      .post(`/rfi/${firstRequest.token}/document`)
      .set('content-type', 'application/pdf')
      .set('x-file-name', encodeURIComponent('registration.pdf'))
      .send(pdf)
      .expect(200);
    expect((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).status).toBe(
      CaseStatus.AWAITING_INFORMATION,
    );

    await request(app)
      .post(`/rfi/${secondRequest.token}/document`)
      .set('content-type', 'application/pdf')
      .set('x-file-name', encodeURIComponent('address.pdf'))
      .send(pdf)
      .expect(200);
    expect((await prisma.case.findUniqueOrThrow({ where: { id: caseId } })).status).toBe(
      CaseStatus.OPEN,
    );

    const requests = rfiRequestsResponseSchema.parse(
      (await auditor.get(`/cases/${caseId}/rfi-requests`).expect(200)).body,
    ).requests;
    expect(requests).toHaveLength(2);
    expect(requests.every((item) => item.status === 'uploaded')).toBe(true);

    const downloaded = await auditor
      .get(`/cases/${caseId}/rfi-requests/${firstRequest.id}/document`)
      .expect(200);
    expect(downloaded.headers['content-type']).toContain('application/pdf');
    expect(downloaded.headers['content-disposition']).toContain('registration.pdf');
    expect(downloaded.body).toEqual(pdf);

    await request(app)
      .post(`/rfi/${firstRequest.token}/document`)
      .set('content-type', 'application/pdf')
      .set('x-file-name', encodeURIComponent('registration.pdf'))
      .send(pdf)
      .expect(409);

    const audit = await prisma.auditEvent.findMany({
      where: { entityType: 'case', entityId: caseId },
      select: { action: true },
    });
    expect(audit.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        'case.rfi_requested',
        'case.rfi_document_received',
        'case.status_changed',
      ]),
    );
  });

  it('expires tokens, enforces RFI write roles, and scopes uploads to the token', async () => {
    const expiredToken = randomUUID().replaceAll('-', '').padEnd(43, 'x');
    const now = Date.now();
    const requestedAt = new Date(now - 2 * 24 * 60 * 60 * 1000);
    await prisma.rfiRequest.create({
      data: {
        caseId,
        requestedById: analystId,
        description: 'Expired synthetic document request',
        tokenHash: createHash('sha256').update(expiredToken).digest('hex'),
        requestedAt,
        expiresAt: new Date(now - 24 * 60 * 60 * 1000),
      },
    });
    const requestUrl = `/rfi/${expiredToken}`;
    expect((await request(app).get(requestUrl).expect(200)).body.status).toBe('expired');
    await request(app)
      .post(`${requestUrl}/document`)
      .set('content-type', 'application/pdf')
      .set('x-file-name', encodeURIComponent('expired.pdf'))
      .send(pdf)
      .expect(410);

    await auditor
      .post(`/cases/${caseId}/rfi-requests`)
      .send({ description: 'Auditors cannot request documents.' })
      .expect(403);
    await analyst.post(`/cases/${caseId}/rfi-requests`).send({ description: '' }).expect(400);
    await request(app)
      .get(`/rfi/${'x'.repeat(43)}`)
      .expect(404);
  });

  it('exports filtered audit records as CSV and neutralizes spreadsheet formulas', async () => {
    const formula = '=HYPERLINK("https://example.test","open")';
    await prisma.auditEvent.create({
      data: {
        entityType: 'case',
        entityId: caseId,
        action: formula,
      },
    });

    const csvResponse = await auditor
      .get(`/export/audit.csv?entityType=case&entityId=${caseId}`)
      .expect(200);
    expect(csvResponse.headers['content-type']).toContain('text/csv');
    expect(csvResponse.headers['content-disposition']).toContain('clearledger-audit.csv');
    expect(csvResponse.text).toContain(
      'id,entity_type,entity_id,actor_email,action,before,after,at',
    );
    expect(csvResponse.text).toContain(`"'=HYPERLINK(""https://example.test"",""open"")"`);

    await analyst.get(`/export/audit.csv?entityId=${caseId}`).expect(403);
    await request(app).get(`/export/audit.csv?entityId=not-a-uuid`).expect(401);
  });

  it('only opens a monitoring case when risk rises and reopens resolved cases on a new crossing', async () => {
    const threshold = await prisma.riskThreshold.findFirstOrThrow({
      where: { active: true },
      orderBy: { version: 'desc' },
    });
    const business = await prisma.business.create({
      data: {
        legalName: `Phase 7 Monitoring Business ${runId}`,
        country: 'US',
        taxId: `US-MONITOR-${runId}`,
        industry: 'technology',
        status: BusinessStatus.ACTIVE,
      },
      select: { id: true },
    });
    monitoringBusinessId = business.id;
    const thresholds = {
      version: threshold.version,
      autoApproveBelow: threshold.autoApproveBelow,
      escalateAt: threshold.escalateAt,
    };
    const breakdown = { engineVersion: 1, thresholds, rules: [] };
    await prisma.riskAssessment.create({
      data: {
        businessId: monitoringBusinessId,
        totalScore: 10,
        decision: RiskDecision.AUTO_APPROVE,
        breakdown,
        ruleVersion: 1,
        thresholdVersion: threshold.version,
      },
    });
    const repository = new ScreeningRepository();
    const reviewAssessment: RiskScoringResult = {
      totalScore: 50,
      decision: 'review',
      ruleVersion: 1,
      thresholdVersion: threshold.version,
      breakdown: {
        engineVersion: 1,
        thresholds,
        rules: [],
      },
    };

    const first = await repository.saveScreeningAndAssessment(
      monitoringBusinessId,
      'monitoring',
      [],
      reviewAssessment,
      undefined,
      true,
    );
    expect(first.caseOpened).toBe(true);
    expect(first.screeningRun.type).toBe('monitoring');
    expect(
      await prisma.screeningRun.findUniqueOrThrow({
        where: { id: first.screeningRun.id },
        select: { type: true },
      }),
    ).toEqual({ type: ScreeningRunType.MONITORING });
    const monitoringCase = await prisma.case.findFirstOrThrow({
      where: { businessId: monitoringBusinessId },
    });

    const repeated = await repository.saveScreeningAndAssessment(
      monitoringBusinessId,
      'monitoring',
      [],
      reviewAssessment,
      undefined,
      true,
    );
    expect(repeated.caseOpened).toBe(false);
    expect(await prisma.case.count({ where: { businessId: monitoringBusinessId } })).toBe(1);

    await prisma.case.updateMany({
      where: { businessId: monitoringBusinessId },
      data: { status: CaseStatus.RESOLVED },
    });
    const escalation = await repository.saveScreeningAndAssessment(
      monitoringBusinessId,
      'monitoring',
      [],
      {
        ...reviewAssessment,
        totalScore: 90,
        decision: 'escalate',
      },
      undefined,
      true,
    );
    expect(escalation.caseOpened).toBe(true);
    expect(
      await prisma.case.findFirstOrThrow({ where: { businessId: monitoringBusinessId } }),
    ).toMatchObject({
      status: CaseStatus.ESCALATED,
      priority: CasePriority.CRITICAL,
    });
    expect(
      await prisma.auditEvent.count({
        where: {
          entityType: 'case',
          entityId: monitoringCase.id,
          action: 'case.monitoring_reopened',
        },
      }),
    ).toBeGreaterThanOrEqual(1);
  });

  it('does not allow tokenless public uploads', async () => {
    await request(app)
      .post('/rfi/not-a-token/document')
      .set('content-type', 'application/pdf')
      .send(pdf)
      .expect(400);
  });
});
