import { randomUUID } from 'node:crypto';
import { CasePriority, CaseStatus } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  auditListResponseSchema,
  caseDetailSchema,
  caseListResponseSchema,
} from '@clearledger/shared';
import { app } from '../src/app.js';
import { prisma } from '../src/repositories/prisma.js';

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (!demoPassword) {
  throw new Error('DEMO_USER_PASSWORD must be configured before running API tests.');
}

const analyst = request.agent(app);
const auditor = request.agent(app);
let caseId: string;
let originalCaseState: {
  status: CaseStatus;
  priority: CasePriority;
  assigneeId: string | null;
  slaDueAt: Date | null;
};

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
  const sampleCase = await prisma.case.findFirst({
    where: { business: { country: 'KP', taxId: 'KP-CL-000041' } },
    select: { id: true, status: true, priority: true, assigneeId: true, slaDueAt: true },
  });
  if (!sampleCase) {
    throw new Error('Seed data is missing; run `npm run db:setup` before case tests.');
  }
  caseId = sampleCase.id;
  originalCaseState = {
    status: sampleCase.status,
    priority: sampleCase.priority,
    assigneeId: sampleCase.assigneeId,
    slaDueAt: sampleCase.slaDueAt,
  };
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('case and audit APIs', () => {
  it('lists, filters, and reads seeded cases with their audit history', async () => {
    const listResponse = await analyst.get('/cases?page=1&pageSize=10&assignee=mine').expect(200);
    const list = caseListResponseSchema.parse(listResponse.body);
    expect(list.cases).toEqual(expect.arrayContaining([expect.objectContaining({ id: caseId })]));

    const detailResponse = await auditor.get(`/cases/${caseId}`).expect(200);
    const detail = caseDetailSchema.parse(detailResponse.body);
    expect(detail).toMatchObject({
      id: caseId,
      status: 'escalated',
      business: { legalName: expect.any(String) },
      riskAssessment: { decision: 'escalate' },
    });

    const caseAuditResponse = await analyst
      .get(`/cases/${caseId}/audit?page=1&pageSize=100`)
      .expect(200);
    const caseAudit = auditListResponseSchema.parse(caseAuditResponse.body);
    expect(caseAudit.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'case.created', entityId: caseId }),
      ]),
    );

    const globalAuditResponse = await auditor
      .get(`/audit?entityType=case&entityId=${caseId}`)
      .expect(200);
    const globalAudit = auditListResponseSchema.parse(globalAuditResponse.body);
    expect(globalAudit.events).toEqual(
      expect.arrayContaining([expect.objectContaining({ entityId: caseId })]),
    );
  });

  it('restricts audit and case writes by role and rejects invalid assignees', async () => {
    await request(app).get('/cases').expect(401);
    await analyst.get('/audit').expect(403);
    await auditor.patch(`/cases/${caseId}`).send({ priority: 'high' }).expect(403);
    await auditor.post(`/cases/${caseId}/comments`).send({ body: 'Not allowed' }).expect(403);

    const invalidAssignee = await analyst
      .patch(`/cases/${caseId}`)
      .send({ assigneeId: randomUUID() })
      .expect(400);
    expect(invalidAssignee.body.error.code).toBe('invalid_case_assignee');
  });

  it('records case updates and comments in the append-only audit log', async () => {
    try {
      const updated = await analyst
        .patch(`/cases/${caseId}`)
        .send({ status: 'in_review', priority: 'high', slaDueAt: '2028-01-01T00:00:00.000Z' })
        .expect(200);
      expect(updated.body).toMatchObject({ status: 'in_review', priority: 'high' });

      const commentBody = `Synthetic case test note ${randomUUID()}`;
      const comment = await analyst
        .post(`/cases/${caseId}/comments`)
        .send({ body: commentBody })
        .expect(201);
      expect(comment.body).toMatchObject({ body: commentBody });

      const auditResponse = await analyst.get(`/cases/${caseId}/audit`).expect(200);
      const audit = auditListResponseSchema.parse(auditResponse.body);
      expect(audit.events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ action: 'case.status_changed', entityId: caseId }),
          expect.objectContaining({ action: 'case.priority_changed', entityId: caseId }),
          expect.objectContaining({ action: 'case.sla_due_at_changed', entityId: caseId }),
          expect.objectContaining({
            action: 'case.comment_added',
            entityId: caseId,
            after: expect.objectContaining({ body: commentBody }),
          }),
        ]),
      );
    } finally {
      await analyst
        .patch(`/cases/${caseId}`)
        .send({
          status: originalCaseState.status.toLowerCase(),
          priority: originalCaseState.priority.toLowerCase(),
          assigneeId: originalCaseState.assigneeId,
          slaDueAt: originalCaseState.slaDueAt?.toISOString() ?? null,
        })
        .expect(200);
    }
  });
});
