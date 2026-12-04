import { Router } from 'express';
import {
  caseCommentInputSchema,
  caseIdParamsSchema,
  caseQueueQuerySchema,
  caseRfiRequestParamsSchema,
  caseUpdateInputSchema,
  paginationQuerySchema,
  rfiRequestCreateInputSchema,
  rfiRequestCreateResponseSchema,
  rfiRequestsResponseSchema,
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
import { createRfiRequest, getRfiDocument, listRfiRequests } from '../services/rfi.service.js';

export const caseRouter = Router();

function contentDisposition(fileName: string): string {
  const encodedName = encodeURIComponent(fileName).replace(/[!'()*]/g, (character) => {
    return `%${character.charCodeAt(0).toString(16).toUpperCase()}`;
  });
  return `attachment; filename*=UTF-8''${encodedName}`;
}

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
  '/:caseId/rfi-requests',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  validateParams(caseIdParamsSchema),
  asyncHandler(async (request, response) => {
    const { caseId } = caseIdParamsSchema.parse(request.params);
    response.status(200).json(rfiRequestsResponseSchema.parse(await listRfiRequests(caseId)));
  }),
);

caseRouter.post(
  '/:caseId/rfi-requests',
  requireAuthentication,
  requireRoles('admin', 'analyst'),
  validateParams(caseIdParamsSchema),
  validateBody(rfiRequestCreateInputSchema),
  asyncHandler(async (request, response) => {
    const { caseId } = caseIdParamsSchema.parse(request.params);
    const input = rfiRequestCreateInputSchema.parse(request.body);
    response
      .status(201)
      .json(
        rfiRequestCreateResponseSchema.parse(
          await createRfiRequest(caseId, input, getUser(request).id),
        ),
      );
  }),
);

caseRouter.get(
  '/:caseId/rfi-requests/:requestId/document',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  validateParams(caseRfiRequestParamsSchema),
  asyncHandler(async (request, response) => {
    const { caseId, requestId } = caseRfiRequestParamsSchema.parse(request.params);
    const document = await getRfiDocument(caseId, requestId);
    response.setHeader('Content-Type', document.mediaType);
    response.setHeader('Content-Disposition', contentDisposition(document.fileName));
    response.setHeader('Content-Length', document.size);
    response.setHeader('Cache-Control', 'private, no-store');
    response.status(200).send(Buffer.from(document.content));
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
