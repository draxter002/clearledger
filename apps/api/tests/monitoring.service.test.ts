import { MonitoringRunStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  MonitoringRepository,
  type MonitoringRunCounts,
} from '../src/repositories/monitoring.repository.js';
import { executeMonitoringRun } from '../src/services/monitoring.service.js';

describe('monitoring service', () => {
  it('records each result and continues after an individual business failure', async () => {
    const successfulBusinessId = randomUUID();
    const failedBusinessId = randomUUID();
    const runRecord = {
      id: randomUUID(),
      status: MonitoringRunStatus.RUNNING,
      startedAt: new Date('2026-12-04T02:00:00.000Z'),
      completedAt: null,
      businessesScanned: 0,
      assessmentsCreated: 0,
      casesOpened: 0,
      failedBusinesses: 0,
    };
    const repository = {
      createRun: vi.fn().mockResolvedValue(runRecord),
      findMonitorableBusinessIds: vi
        .fn()
        .mockResolvedValue([{ id: successfulBusinessId }, { id: failedBusinessId }]),
      completeRun: vi.fn().mockImplementation((_id: string, counts: MonitoringRunCounts) =>
        Promise.resolve({
          ...runRecord,
          ...counts,
          status: MonitoringRunStatus.COMPLETED,
          completedAt: new Date('2026-12-04T02:05:00.000Z'),
        }),
      ),
      failRun: vi.fn().mockResolvedValue({
        ...runRecord,
        status: MonitoringRunStatus.FAILED,
        completedAt: new Date('2026-12-04T02:05:00.000Z'),
      }),
    } satisfies Pick<
      MonitoringRepository,
      'createRun' | 'findMonitorableBusinessIds' | 'completeRun' | 'failRun'
    >;
    const screen = vi.fn(async (businessId: string) => {
      if (businessId === failedBusinessId) throw new Error('Synthetic test failure');
      return { caseOpened: true };
    });
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const result = await executeMonitoringRun(repository, screen);

      expect(result).toMatchObject({
        status: 'completed',
        businessesScanned: 2,
        assessmentsCreated: 1,
        casesOpened: 1,
        failedBusinesses: 1,
      });
      expect(screen).toHaveBeenNthCalledWith(
        1,
        successfulBusinessId,
        undefined,
        undefined,
        'monitoring',
      );
      expect(screen).toHaveBeenNthCalledWith(
        2,
        failedBusinessId,
        undefined,
        undefined,
        'monitoring',
      );
      expect(repository.completeRun).toHaveBeenCalledWith(
        runRecord.id,
        expect.objectContaining({ failedBusinesses: 1 }),
      );
      expect(repository.failRun).not.toHaveBeenCalled();
      expect(logError).toHaveBeenCalledOnce();
    } finally {
      logError.mockRestore();
    }
  });
});
