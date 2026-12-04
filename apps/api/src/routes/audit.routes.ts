import { Router } from 'express';
import { auditListQuerySchema } from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { validateQuery } from '../middleware/validate-query.js';
import { listAuditEvents } from '../services/case.service.js';

export const auditRouter = Router();

auditRouter.get(
  '/',
  requireAuthentication,
  requireRoles('admin', 'auditor'),
  validateQuery(auditListQuerySchema),
  asyncHandler(async (request, response) => {
    const query = auditListQuerySchema.parse(request.query);
    response.status(200).json(await listAuditEvents(query));
  }),
);
