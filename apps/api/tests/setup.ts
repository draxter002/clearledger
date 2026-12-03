import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

process.env.JWT_SECRET ??= 'clearledger-test-jwt-secret-not-for-production';
process.env.DEMO_USER_PASSWORD ??= 'change-me-for-local-use';
