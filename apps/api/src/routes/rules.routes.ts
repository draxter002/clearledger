import { Router } from 'express';
import {
  riskRuleIdParamsSchema,
  riskRuleUpdateInputSchema,
  riskThresholdInputSchema,
} from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { getUser, requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { validateBody } from '../middleware/validate-body.js';
import { validateParams } from '../middleware/validate-params.js';
import {
  listRiskRules,
  updateRiskRuleWeight,
  updateRiskThresholds,
} from '../services/rules.service.js';

export const rulesRouter = Router();

rulesRouter.get(
  '/',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  asyncHandler(async (_request, response) => {
    response.status(200).json(await listRiskRules());
  }),
);

rulesRouter.put(
  '/thresholds',
  requireAuthentication,
  requireRoles('admin'),
  validateBody(riskThresholdInputSchema),
  asyncHandler(async (request, response) => {
    const input = riskThresholdInputSchema.parse(request.body);
    response.status(200).json(await updateRiskThresholds(input, getUser(request).id));
  }),
);

rulesRouter.put(
  '/:ruleId',
  requireAuthentication,
  requireRoles('admin'),
  validateParams(riskRuleIdParamsSchema),
  validateBody(riskRuleUpdateInputSchema),
  asyncHandler(async (request, response) => {
    const { ruleId } = riskRuleIdParamsSchema.parse(request.params);
    const { weight } = riskRuleUpdateInputSchema.parse(request.body);
    response.status(200).json({
      rules: await updateRiskRuleWeight(ruleId, weight, getUser(request).id),
    });
  }),
);
