import { schedule, type ScheduledTask } from 'node-cron';
import { runMonitoringCycle } from '../services/monitoring.service.js';

export function startMonitoringScheduler(): ScheduledTask {
  return schedule(
    '0 2 * * *',
    async () => {
      try {
        const run = await runMonitoringCycle();
        console.info('Nightly monitoring completed', run);
      } catch (error) {
        console.error('Nightly monitoring failed', error);
      }
    },
    { timezone: 'UTC', noOverlap: true },
  );
}
