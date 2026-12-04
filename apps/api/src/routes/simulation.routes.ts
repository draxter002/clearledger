import { Router } from 'express';
import { riskThresholdInputSchema } from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { validateBody } from '../middleware/validate-body.js';
import { simulateThresholds } from '../services/dashboard.service.js';

export const simulationRouter = Router();

simulationRouter.post(
  '/',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  validateBody(riskThresholdInputSchema),
  asyncHandler(async (request, response) => {
    const input = riskThresholdInputSchema.parse(request.body);
    response.status(200).json(await simulateThresholds(input));
  }),
);
