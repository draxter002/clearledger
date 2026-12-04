import {
  CasePriority as PrismaCasePriority,
  CaseStatus as PrismaCaseStatus,
  RiskDecision as PrismaRiskDecision,
  ScreeningCategory as PrismaScreeningCategory,
  ScreeningRunType as PrismaScreeningRunType,
} from '@prisma/client';
import type {
  AuditListQuery,
  AuditEvent,
  CaseCommentInput,
  CaseDetail,
  CasePriority,
  CaseQueueQuery,
  CaseStatus,
  CaseUpdateInput,
  RiskDecision,
  ScreeningCategory,
  ScreeningRunType,
} from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { AuditRepository, type AuditFilters } from '../repositories/audit.repository.js';
import {
  CaseRepository,
  type CaseAuditChange,
  type CaseQueueFilters,
  type CaseStateSnapshot,
  type CaseUpdateData,
} from '../repositories/case.repository.js';
import { paginationMetadata, paginationWindow } from '../utils/pagination.js';

const prismaStatus: Record<CaseStatus, PrismaCaseStatus> = {
  open: PrismaCaseStatus.OPEN,
  in_review: PrismaCaseStatus.IN_REVIEW,
  awaiting_information: PrismaCaseStatus.AWAITING_INFORMATION,
  escalated: PrismaCaseStatus.ESCALATED,
  resolved: PrismaCaseStatus.RESOLVED,
  closed: PrismaCaseStatus.CLOSED,
};

const sharedStatus: Record<PrismaCaseStatus, CaseStatus> = {
  OPEN: 'open',
  IN_REVIEW: 'in_review',
  AWAITING_INFORMATION: 'awaiting_information',
  ESCALATED: 'escalated',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
};

const prismaPriority: Record<CasePriority, PrismaCasePriority> = {
  low: PrismaCasePriority.LOW,
  medium: PrismaCasePriority.MEDIUM,
  high: PrismaCasePriority.HIGH,
  critical: PrismaCasePriority.CRITICAL,
};

const sharedPriority: Record<PrismaCasePriority, CasePriority> = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical',
};

const sharedDecision: Record<PrismaRiskDecision, RiskDecision> = {
  AUTO_APPROVE: 'auto_approve',
  REVIEW: 'review',
  ESCALATE: 'escalate',
};

const sharedScreeningRunType: Record<PrismaScreeningRunType, ScreeningRunType> = {
  INITIAL: 'initial',
  MONITORING: 'monitoring',
  MANUAL: 'manual',
};

const sharedScreeningCategory: Record<PrismaScreeningCategory, ScreeningCategory> = {
  SANCTIONS: 'sanctions',
  PEP: 'pep',
  ADVERSE_MEDIA: 'adverse_media',
};

const statusTransitions: Record<CaseStatus, CaseStatus[]> = {
  open: ['in_review', 'awaiting_information', 'escalated', 'resolved', 'closed'],
  in_review: ['open', 'awaiting_information', 'escalated', 'resolved', 'closed'],
  awaiting_information: ['open', 'in_review', 'escalated', 'resolved', 'closed'],
  escalated: ['in_review', 'awaiting_information', 'resolved', 'closed'],
  resolved: ['in_review', 'closed'],
  closed: [],
};

type CaseRecord = NonNullable<Awaited<ReturnType<CaseRepository['findById']>>>;
type CaseListRecord = Awaited<ReturnType<CaseRepository['list']>>[number];
type AuditRecord = Awaited<ReturnType<AuditRepository['list']>>[number];

function toCaseDetail(record: CaseRecord): CaseDetail {
  const riskAssessment = record.business.riskAssessments[0];
  const screeningRun = record.business.screeningRuns[0];

  return {
    id: record.id,
    businessId: record.businessId,
    status: sharedStatus[record.status],
    priority: sharedPriority[record.priority],
    assignee: record.assignee,
    slaDueAt: record.slaDueAt?.toISOString() ?? null,
    openedAt: record.openedAt.toISOString(),
    closedAt: record.closedAt?.toISOString() ?? null,
    business: {
      id: record.business.id,
      legalName: record.business.legalName,
      country: record.business.country.trim(),
      industry: record.business.industry,
      owners: record.business.owners.map((owner) => ({
        id: owner.id,
        name: owner.name,
        nationality: owner.nationality?.trim() ?? null,
        ownershipPct: Number(owner.ownershipPct),
      })),
    },
    riskAssessment: riskAssessment
      ? {
          id: riskAssessment.id,
          totalScore: riskAssessment.totalScore,
          decision: sharedDecision[riskAssessment.decision],
          breakdown: riskAssessment.breakdown,
          ruleVersion: riskAssessment.ruleVersion,
          thresholdVersion: riskAssessment.thresholdVersion,
          createdAt: riskAssessment.createdAt.toISOString(),
        }
      : null,
    screeningRun: screeningRun
      ? {
          id: screeningRun.id,
          type: sharedScreeningRunType[screeningRun.type],
          ranAt: screeningRun.ranAt.toISOString(),
          hits: screeningRun.hits.map((hit) => ({
            ...hit,
            category: sharedScreeningCategory[hit.category],
          })),
        }
      : null,
    comments: record.comments.map((comment) => ({
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
      author: comment.author,
    })),
  };
}

function toCaseListItem(record: CaseListRecord) {
  const latestAssessment = record.business.riskAssessments[0];
  return {
    id: record.id,
    businessId: record.businessId,
    businessName: record.business.legalName,
    country: record.business.country.trim(),
    status: sharedStatus[record.status],
    priority: sharedPriority[record.priority],
    assignee: record.assignee,
    riskScore: latestAssessment?.totalScore ?? null,
    riskDecision: latestAssessment ? sharedDecision[latestAssessment.decision] : null,
    slaDueAt: record.slaDueAt?.toISOString() ?? null,
    openedAt: record.openedAt.toISOString(),
    closedAt: record.closedAt?.toISOString() ?? null,
  };
}

function toAuditEvent(record: AuditRecord): AuditEvent {
  return {
    id: record.id,
    entityType: record.entityType,
    entityId: record.entityId,
    actor: record.actor,
    action: record.action,
    before: record.before,
    after: record.after,
    at: record.at.toISOString(),
  };
}

function createChange(
  action: string,
  field: string,
  before: string | number | null,
  after: string | number | null,
): CaseAuditChange {
  return { action, before: { [field]: before }, after: { [field]: after } };
}

export async function listCases(
  query: CaseQueueQuery,
  userId: string,
  repository = new CaseRepository(),
) {
  const assignee = query.assignee === 'mine' ? userId : query.assignee;
  const filters: Omit<CaseQueueFilters, 'skip' | 'take'> = {
    ...(query.status ? { status: prismaStatus[query.status] } : {}),
    ...(query.priority ? { priority: prismaPriority[query.priority] } : {}),
    ...(assignee ? { assignee } : {}),
    ...(query.search ? { search: query.search } : {}),
    sort: query.sort,
    order: query.order,
  };
  const window = paginationWindow(query.page, query.pageSize);
  const [records, total] = await Promise.all([
    repository.list({ ...filters, ...window }),
    repository.count(filters),
  ]);
  return {
    cases: records.map(toCaseListItem),
    pagination: paginationMetadata(total, query.page, query.pageSize),
  };
}

export async function getCase(id: string, repository = new CaseRepository()): Promise<CaseDetail> {
  const record = await repository.findById(id);
  if (!record) throw new AppError(404, 'case_not_found', 'Case not found');
  return toCaseDetail(record);
}

export async function listCaseAssignees(repository = new CaseRepository()) {
  return { assignees: await repository.listAssignees() };
}

export async function updateCase(
  id: string,
  input: CaseUpdateInput,
  actorId: string,
  repository = new CaseRepository(),
): Promise<CaseDetail> {
  const current = await repository.findById(id);
  if (!current) throw new AppError(404, 'case_not_found', 'Case not found');
  const currentStatus = sharedStatus[current.status];
  if (currentStatus === 'closed') {
    throw new AppError(409, 'case_closed', 'Closed cases cannot be changed');
  }

  const data: CaseUpdateData = {};
  const changes: CaseAuditChange[] = [];

  if (input.status !== undefined && input.status !== currentStatus) {
    if (!statusTransitions[currentStatus].includes(input.status)) {
      throw new AppError(
        409,
        'case_status_transition_invalid',
        `A case cannot move from ${currentStatus} to ${input.status}`,
      );
    }
    data.status = prismaStatus[input.status];
    if (input.status === 'closed') data.closedAt = new Date();
    changes.push(createChange('case.status_changed', 'status', currentStatus, input.status));
  }

  if (input.priority !== undefined && input.priority !== sharedPriority[current.priority]) {
    data.priority = prismaPriority[input.priority];
    changes.push(
      createChange(
        'case.priority_changed',
        'priority',
        sharedPriority[current.priority],
        input.priority,
      ),
    );
  }

  if (input.assigneeId !== undefined && input.assigneeId !== current.assigneeId) {
    if (input.assigneeId !== null && !(await repository.findAssignee(input.assigneeId))) {
      throw new AppError(400, 'invalid_case_assignee', 'Assignee must be an admin or analyst');
    }
    data.assigneeId = input.assigneeId;
    changes.push(
      createChange('case.assignee_changed', 'assigneeId', current.assigneeId, input.assigneeId),
    );
  }

  if (input.slaDueAt !== undefined) {
    const newSlaDueAt = input.slaDueAt === null ? null : new Date(input.slaDueAt);
    if (newSlaDueAt?.getTime() !== current.slaDueAt?.getTime()) {
      data.slaDueAt = newSlaDueAt;
      changes.push(
        createChange(
          'case.sla_due_at_changed',
          'slaDueAt',
          current.slaDueAt?.toISOString() ?? null,
          newSlaDueAt?.toISOString() ?? null,
        ),
      );
    }
  }

  if (changes.length === 0) return toCaseDetail(current);

  const expected: CaseStateSnapshot = {
    status: current.status,
    priority: current.priority,
    assigneeId: current.assigneeId,
    slaDueAt: current.slaDueAt,
  };
  const updated = await repository.updateWithAudit(id, actorId, expected, data, changes);
  if (updated) return toCaseDetail(updated);

  const stillExists = await repository.exists(id);
  if (!stillExists) throw new AppError(404, 'case_not_found', 'Case not found');
  throw new AppError(
    409,
    'case_changed',
    'This case changed while you were editing it; reload and retry',
  );
}

export async function addCaseComment(
  caseId: string,
  input: CaseCommentInput,
  authorId: string,
  repository = new CaseRepository(),
) {
  const result = await repository.addCommentWithAudit(caseId, authorId, input.body);
  if (result.kind === 'not_found') {
    throw new AppError(404, 'case_not_found', 'Case not found');
  }
  if (result.kind === 'closed') {
    throw new AppError(409, 'case_closed', 'Closed cases cannot be changed');
  }
  const { comment } = result;
  return {
    id: comment.id,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
    author: comment.author,
  };
}

export async function listAuditEvents(query: AuditListQuery, repository = new AuditRepository()) {
  const { page, pageSize, ...queryFilters } = query;
  const filters: Omit<AuditFilters, 'skip' | 'take'> = {
    ...(queryFilters.entityType ? { entityType: queryFilters.entityType } : {}),
    ...(queryFilters.entityId ? { entityId: queryFilters.entityId } : {}),
    ...(queryFilters.actorId ? { actorId: queryFilters.actorId } : {}),
    ...(queryFilters.action ? { action: queryFilters.action } : {}),
  };
  const window = paginationWindow(page, pageSize);
  const [records, total] = await Promise.all([
    repository.list({ ...filters, ...window }),
    repository.count(filters),
  ]);
  return {
    events: records.map(toAuditEvent),
    pagination: paginationMetadata(total, page, pageSize),
  };
}

export async function listCaseAuditEvents(
  caseId: string,
  query: { page: number; pageSize: number },
  caseRepository = new CaseRepository(),
  auditRepository = new AuditRepository(),
) {
  if (!(await caseRepository.exists(caseId))) {
    throw new AppError(404, 'case_not_found', 'Case not found');
  }
  const filters = { entityType: 'case' as const, entityId: caseId };
  const window = paginationWindow(query.page, query.pageSize);
  const [records, total] = await Promise.all([
    auditRepository.list({ ...filters, ...window }),
    auditRepository.count(filters),
  ]);
  return {
    events: records.map(toAuditEvent),
    pagination: paginationMetadata(total, query.page, query.pageSize),
  };
}
