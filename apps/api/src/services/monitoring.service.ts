import {
  MonitoringRunStatus as PrismaMonitoringRunStatus,
  type MonitoringRunStatus as PrismaMonitoringRunStatusType,
} from '@prisma/client';
import type { MonitoringRun } from '@clearledger/shared';
import type { ScreeningRepository } from '../repositories/screening.repository.js';
import {
  MonitoringRepository,
  type MonitoringRunCounts,
} from '../repositories/monitoring.repository.js';
import { screenAndAssessBusiness } from './screening.service.js';

type MonitoringStore = Pick<
  MonitoringRepository,
  'createRun' | 'findMonitorableBusinessIds' | 'completeRun' | 'failRun'
>;
type MonitoringScreen = (
  businessId: string,
  actorId?: string,
  repository?: ScreeningRepository,
  requestedRunType?: 'monitoring',
) => Promise<Pick<Awaited<ReturnType<typeof screenAndAssessBusiness>>, 'caseOpened'>>;

const sharedRunStatus: Record<PrismaMonitoringRunStatusType, MonitoringRun['status']> = {
  [PrismaMonitoringRunStatus.RUNNING]: 'running',
  [PrismaMonitoringRunStatus.COMPLETED]: 'completed',
  [PrismaMonitoringRunStatus.FAILED]: 'failed',
};

function toMonitoringRun(
  record: Awaited<ReturnType<MonitoringRepository['createRun']>>,
): MonitoringRun {
  return {
    id: record.id,
    status: sharedRunStatus[record.status],
    startedAt: record.startedAt.toISOString(),
    completedAt: record.completedAt?.toISOString() ?? null,
    businessesScanned: record.businessesScanned,
    assessmentsCreated: record.assessmentsCreated,
    casesOpened: record.casesOpened,
    failedBusinesses: record.failedBusinesses,
  };
}

export async function executeMonitoringRun(
  repository: MonitoringStore = new MonitoringRepository(),
  screen: MonitoringScreen = screenAndAssessBusiness,
): Promise<MonitoringRun> {
  const run = await repository.createRun();

  try {
    const businesses = await repository.findMonitorableBusinessIds();
    const counts: MonitoringRunCounts = {
      businessesScanned: businesses.length,
      assessmentsCreated: 0,
      casesOpened: 0,
      failedBusinesses: 0,
    };

    for (const business of businesses) {
      try {
        const result = await screen(business.id, undefined, undefined, 'monitoring');
        counts.assessmentsCreated += 1;
        if (result.caseOpened) counts.casesOpened += 1;
      } catch (error) {
        counts.failedBusinesses += 1;
        console.error(`Monitoring failed for business ${business.id} in run ${run.id}`, error);
      }
    }

    return toMonitoringRun(await repository.completeRun(run.id, counts));
  } catch (error) {
    await repository.failRun(run.id);
    throw error;
  }
}

let activeRun: Promise<MonitoringRun> | undefined;

export function runMonitoringCycle(): Promise<MonitoringRun> {
  if (activeRun) return activeRun;

  activeRun = executeMonitoringRun().finally(() => {
    activeRun = undefined;
  });
  return activeRun;
}

export async function listRecentMonitoringRuns(
  repository = new MonitoringRepository(),
): Promise<{ runs: MonitoringRun[] }> {
  const runs = await repository.listRecent();
  return {
    runs: runs.map((record) => ({
      id: record.id,
      status: sharedRunStatus[record.status],
      startedAt: record.startedAt.toISOString(),
      completedAt: record.completedAt?.toISOString() ?? null,
      businessesScanned: record.businessesScanned,
      assessmentsCreated: record.assessmentsCreated,
      casesOpened: record.casesOpened,
      failedBusinesses: record.failedBusinesses,
    })),
  };
}
