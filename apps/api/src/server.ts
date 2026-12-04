import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { app } from './app.js';
import { startMonitoringScheduler } from './jobs/monitoring.job.js';
import { assertAuthConfiguration } from './services/auth-token.js';

const envPath = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

assertAuthConfiguration();

const port = Number.parseInt(process.env.PORT ?? '3001', 10);

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

app.listen(port, '0.0.0.0', () => {
  startMonitoringScheduler();
  console.info(`ClearLedger API listening on port ${port}`);
});
