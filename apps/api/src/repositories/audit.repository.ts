import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export interface AuditFilters {
  entityType?: 'business' | 'case' | 'risk_rule' | 'risk_threshold';
  entityId?: string;
  actorId?: string;
  action?: string;
  skip: number;
  take: number;
}

export type AuditExportFilters = Omit<AuditFilters, 'skip' | 'take'>;

function buildWhere(filters: Partial<AuditFilters>): Prisma.AuditEventWhereInput {
  const where: Prisma.AuditEventWhereInput = {};
  if (filters.entityType !== undefined) where.entityType = filters.entityType;
  if (filters.entityId !== undefined) where.entityId = filters.entityId;
  if (filters.actorId !== undefined) where.actorId = filters.actorId;
  if (filters.action !== undefined)
    where.action = { contains: filters.action, mode: 'insensitive' };
  return where;
}

export class AuditRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  list(filters: AuditFilters) {
    return this.client.auditEvent.findMany({
      where: buildWhere(filters),
      skip: filters.skip,
      take: filters.take,
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      include: { actor: { select: { id: true, email: true } } },
    });
  }

  count(filters: Partial<AuditFilters>) {
    return this.client.auditEvent.count({ where: buildWhere(filters) });
  }

  async *iterateForExport(filters: AuditExportFilters) {
    const batchSize = 500;
    let cursorId: string | undefined;

    while (true) {
      const records = await this.client.auditEvent.findMany({
        where: buildWhere(filters),
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        take: batchSize,
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        include: { actor: { select: { id: true, email: true } } },
      });
      if (records.length === 0) return;

      yield records;
      if (records.length < batchSize) return;
      cursorId = records[records.length - 1]!.id;
    }
  }
}
