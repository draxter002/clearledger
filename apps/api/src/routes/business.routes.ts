import { Router } from 'express';
import { businessIdParamsSchema } from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { validateParams } from '../middleware/validate-params.js';
import { screenAndAssessBusiness } from '../services/screening.service.js';

export const businessRouter = Router();

businessRouter.post(
  '/:businessId/screen',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(businessIdParamsSchema),
  asyncHandler(async (request, response) => {
    const { businessId } = businessIdParamsSchema.parse(request.params);
    const result = await screenAndAssessBusiness(businessId);
    response.status(201).json(result);
  }),
);
