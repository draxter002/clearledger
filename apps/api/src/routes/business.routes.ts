import { Router } from 'express';
import {
  businessDraftInputSchema,
  businessIdParamsSchema,
  businessListQuerySchema,
} from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { getUser, requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { validateBody } from '../middleware/validate-body.js';
import { validateParams } from '../middleware/validate-params.js';
import { validateQuery } from '../middleware/validate-query.js';
import {
  getBusiness,
  listBusinesses,
  saveBusinessDraft,
  submitBusiness,
} from '../services/business.service.js';
import { getOwnershipGraph } from '../services/ownership.service.js';
import { screenAndAssessBusiness } from '../services/screening.service.js';

export const businessRouter = Router();

businessRouter.get(
  '/',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateQuery(businessListQuerySchema),
  asyncHandler(async (request, response) => {
    const query = businessListQuerySchema.parse(request.query);
    response.status(200).json(await listBusinesses(query));
  }),
);

businessRouter.post(
  '/',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateBody(businessDraftInputSchema),
  asyncHandler(async (request, response) => {
    const input = businessDraftInputSchema.parse(request.body);
    response.status(201).json(await saveBusinessDraft(input));
  }),
);

businessRouter.get(
  '/:businessId/ownership-graph',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  validateParams(businessIdParamsSchema),
  asyncHandler(async (request, response) => {
    const { businessId } = businessIdParamsSchema.parse(request.params);
    response.status(200).json(await getOwnershipGraph(businessId));
  }),
);

businessRouter.get(
  '/:businessId',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(businessIdParamsSchema),
  asyncHandler(async (request, response) => {
    const { businessId } = businessIdParamsSchema.parse(request.params);
    response.status(200).json(await getBusiness(businessId));
  }),
);

businessRouter.patch(
  '/:businessId',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(businessIdParamsSchema),
  validateBody(businessDraftInputSchema),
  asyncHandler(async (request, response) => {
    const { businessId } = businessIdParamsSchema.parse(request.params);
    const input = businessDraftInputSchema.parse(request.body);
    response.status(200).json(await saveBusinessDraft(input, businessId));
  }),
);

businessRouter.post(
  '/:businessId/submit',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(businessIdParamsSchema),
  asyncHandler(async (request, response) => {
    const { businessId } = businessIdParamsSchema.parse(request.params);
    response.status(200).json(await submitBusiness(businessId, getUser(request).id));
  }),
);

businessRouter.post(
  '/:businessId/screen',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(businessIdParamsSchema),
  asyncHandler(async (request, response) => {
    const { businessId } = businessIdParamsSchema.parse(request.params);
    const result = await screenAndAssessBusiness(businessId, getUser(request).id);
    response.status(201).json(result);
  }),
);
