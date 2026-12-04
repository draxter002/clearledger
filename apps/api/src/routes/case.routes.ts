import { Router } from 'express';
import {
  caseCommentInputSchema,
  caseIdParamsSchema,
  caseQueueQuerySchema,
  caseUpdateInputSchema,
  paginationQuerySchema,
} from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { getUser, requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { validateBody } from '../middleware/validate-body.js';
import { validateParams } from '../middleware/validate-params.js';
import { validateQuery } from '../middleware/validate-query.js';
import {
  addCaseComment,
  getCase,
  listCaseAssignees,
  listCaseAuditEvents,
  listCases,
  updateCase,
} from '../services/case.service.js';

export const caseRouter = Router();

caseRouter.get(
  '/',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  validateQuery(caseQueueQuerySchema),
  asyncHandler(async (request, response) => {
    const query = caseQueueQuerySchema.parse(request.query);
    response.status(200).json(await listCases(query, getUser(request).id));
  }),
);

caseRouter.get(
  '/assignees',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  asyncHandler(async (_request, response) => {
    response.status(200).json(await listCaseAssignees());
  }),
);

caseRouter.get(
  '/:caseId/audit',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  validateParams(caseIdParamsSchema),
  validateQuery(paginationQuerySchema),
  asyncHandler(async (request, response) => {
    const { caseId } = caseIdParamsSchema.parse(request.params);
    const query = paginationQuerySchema.parse(request.query);
    response.status(200).json(await listCaseAuditEvents(caseId, query));
  }),
);

caseRouter.get(
  '/:caseId',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  validateParams(caseIdParamsSchema),
  asyncHandler(async (request, response) => {
    const { caseId } = caseIdParamsSchema.parse(request.params);
    response.status(200).json(await getCase(caseId));
  }),
);

caseRouter.patch(
  '/:caseId',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(caseIdParamsSchema),
  validateBody(caseUpdateInputSchema),
  asyncHandler(async (request, response) => {
    const { caseId } = caseIdParamsSchema.parse(request.params);
    const input = caseUpdateInputSchema.parse(request.body);
    response.status(200).json(await updateCase(caseId, input, getUser(request).id));
  }),
);

caseRouter.post(
  '/:caseId/comments',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(caseIdParamsSchema),
  validateBody(caseCommentInputSchema),
  asyncHandler(async (request, response) => {
    const { caseId } = caseIdParamsSchema.parse(request.params);
    const input = caseCommentInputSchema.parse(request.body);
    response.status(201).json(await addCaseComment(caseId, input, getUser(request).id));
  }),
);
