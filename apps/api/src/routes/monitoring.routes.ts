import { Router } from 'express';
import { monitoringRunsResponseSchema } from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { listRecentMonitoringRuns } from '../services/monitoring.service.js';

export const monitoringRouter = Router();

monitoringRouter.get(
  '/runs',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  asyncHandler(async (_request, response) => {
    response.status(200).json(monitoringRunsResponseSchema.parse(await listRecentMonitoringRuns()));
  }),
);
