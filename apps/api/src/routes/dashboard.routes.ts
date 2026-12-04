import { Router } from 'express';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { getDashboardStats } from '../services/dashboard.service.js';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/stats',
  requireAuthentication,
  requireRoles('admin', 'analyst', 'auditor'),
  asyncHandler(async (_request, response) => {
    response.status(200).json(await getDashboardStats());
  }),
);
