import { BusinessStatus, MonitoringRunStatus, type PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export interface MonitoringRunCounts {
  businessesScanned: number;
  assessmentsCreated: number;
  casesOpened: number;
  failedBusinesses: number;
}

export class MonitoringRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  createRun() {
    return this.client.monitoringRun.create({ data: {} });
  }

  findMonitorableBusinessIds() {
    return this.client.business.findMany({
      where: { status: { in: [BusinessStatus.PENDING, BusinessStatus.ACTIVE] } },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
  }

  completeRun(id: string, counts: MonitoringRunCounts) {
    return this.client.monitoringRun.update({
      where: { id },
      data: {
        ...counts,
        status: MonitoringRunStatus.COMPLETED,
        completedAt: new Date(),
      },
    });
  }

  failRun(id: string) {
    return this.client.monitoringRun.update({
      where: { id },
      data: { status: MonitoringRunStatus.FAILED, completedAt: new Date() },
    });
  }

  listRecent(limit = 10) {
    return this.client.monitoringRun.findMany({
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }
}
