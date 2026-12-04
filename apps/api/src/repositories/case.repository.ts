import { CasePriority, CaseStatus, UserRole, type Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export type CaseSort = 'openedAt' | 'slaDueAt' | 'priority' | 'status';
export type SortOrder = 'asc' | 'desc';

export interface CaseQueueFilters {
  status?: CaseStatus;
  priority?: CasePriority;
  assignee?: string | 'unassigned';
  search?: string;
  sort: CaseSort;
  order: SortOrder;
  skip: number;
  take: number;
}

export interface CaseAuditChange {
  action: string;
  before: Prisma.InputJsonValue;
  after: Prisma.InputJsonValue;
}

export interface CaseStateSnapshot {
  status: CaseStatus;
  priority: CasePriority;
  assigneeId: string | null;
  slaDueAt: Date | null;
}

export interface CaseUpdateData {
  status?: CaseStatus;
  priority?: CasePriority;
  assigneeId?: string | null;
  slaDueAt?: Date | null;
  closedAt?: Date | null;
}

function getOrderBy(sort: CaseSort, order: SortOrder): Prisma.CaseOrderByWithRelationInput {
  switch (sort) {
    case 'openedAt':
      return { openedAt: order };
    case 'slaDueAt':
      return { slaDueAt: order };
    case 'priority':
      return { priority: order };
    case 'status':
      return { status: order };
  }
}

function buildWhere(filters: Partial<CaseQueueFilters>): Prisma.CaseWhereInput {
  const where: Prisma.CaseWhereInput = {};
  if (filters.status !== undefined) where.status = filters.status;
  if (filters.priority !== undefined) where.priority = filters.priority;
  if (filters.assignee === 'unassigned') where.assigneeId = null;
  else if (filters.assignee !== undefined) where.assigneeId = filters.assignee;
  if (filters.search !== undefined) {
    where.business = {
      legalName: { contains: filters.search, mode: 'insensitive' },
    };
  }
  return where;
}

export class CaseRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  list(filters: CaseQueueFilters) {
    return this.client.case.findMany({
      where: buildWhere(filters),
      skip: filters.skip,
      take: filters.take,
      orderBy: [getOrderBy(filters.sort, filters.order), { id: 'asc' }],
      include: {
        assignee: { select: { id: true, email: true } },
        business: {
          select: {
            id: true,
            legalName: true,
            country: true,
            riskAssessments: {
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              take: 1,
              select: { totalScore: true, decision: true },
            },
          },
        },
      },
    });
  }

  count(filters: Partial<CaseQueueFilters>) {
    return this.client.case.count({ where: buildWhere(filters) });
  }

  findById(id: string) {
    return this.client.case.findUnique({
      where: { id },
      include: {
        assignee: { select: { id: true, email: true } },
        comments: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: { author: { select: { id: true, email: true } } },
        },
        business: {
          select: {
            id: true,
            legalName: true,
            country: true,
            industry: true,
            owners: {
              select: { id: true, name: true, nationality: true, ownershipPct: true },
              orderBy: [{ ownershipPct: 'desc' }, { id: 'asc' }],
            },
            riskAssessments: {
              orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
              take: 1,
            },
            screeningRuns: {
              orderBy: [{ ranAt: 'desc' }, { id: 'asc' }],
              take: 1,
              include: {
                hits: { orderBy: [{ matchScore: 'desc' }, { matchedName: 'asc' }] },
              },
            },
          },
        },
      },
    });
  }

  exists(id: string) {
    return this.client.case.findUnique({ where: { id }, select: { id: true } });
  }

  findAssignee(id: string) {
    return this.client.user.findFirst({
      where: { id, role: { in: [UserRole.ADMIN, UserRole.ANALYST] } },
      select: { id: true, email: true },
    });
  }

  listAssignees() {
    return this.client.user.findMany({
      where: { role: { in: [UserRole.ADMIN, UserRole.ANALYST] } },
      orderBy: [{ email: 'asc' }, { id: 'asc' }],
      select: { id: true, email: true },
    });
  }

  updateWithAudit(
    id: string,
    actorId: string,
    expected: CaseStateSnapshot,
    data: CaseUpdateData,
    changes: CaseAuditChange[],
  ) {
    return this.client.$transaction(async (transaction) => {
      const updated = await transaction.case.updateMany({
        where: { id, ...expected },
        data,
      });
      if (updated.count === 0) return null;

      await transaction.auditEvent.createMany({
        data: changes.map((change) => ({
          entityType: 'case',
          entityId: id,
          actorId,
          action: change.action,
          before: change.before,
          after: change.after,
        })),
      });

      return transaction.case.findUnique({
        where: { id },
        include: {
          assignee: { select: { id: true, email: true } },
          comments: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            include: { author: { select: { id: true, email: true } } },
          },
          business: {
            select: {
              id: true,
              legalName: true,
              country: true,
              industry: true,
              owners: {
                select: { id: true, name: true, nationality: true, ownershipPct: true },
                orderBy: [{ ownershipPct: 'desc' }, { id: 'asc' }],
              },
              riskAssessments: {
                orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
                take: 1,
              },
              screeningRuns: {
                orderBy: [{ ranAt: 'desc' }, { id: 'asc' }],
                take: 1,
                include: {
                  hits: { orderBy: [{ matchScore: 'desc' }, { matchedName: 'asc' }] },
                },
              },
            },
          },
        },
      });
    });
  }

  addCommentWithAudit(caseId: string, authorId: string, body: string) {
    return this.client.$transaction(async (transaction) => {
      const cases = await transaction.$queryRaw<{ status: string }[]>`
        SELECT status::text AS status
        FROM cases
        WHERE id = ${caseId}::uuid
        FOR UPDATE
      `;
      const existingCase = cases[0];
      if (!existingCase) return { kind: 'not_found' as const };
      if (existingCase.status === 'closed') return { kind: 'closed' as const };

      const comment = await transaction.caseComment.create({
        data: { caseId, authorId, body },
        include: { author: { select: { id: true, email: true } } },
      });
      await transaction.auditEvent.create({
        data: {
          entityType: 'case',
          entityId: caseId,
          actorId: authorId,
          action: 'case.comment_added',
          after: { commentId: comment.id, body: comment.body },
        },
      });
      return { kind: 'created' as const, comment };
    });
  }
}
