import type { Response } from 'express';
import { Router } from 'express';
import { auditExportQuerySchema } from '@clearledger/shared';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireAuthentication } from '../middleware/authenticate.js';
import { requireRoles } from '../middleware/require-roles.js';
import { validateQuery } from '../middleware/validate-query.js';
import { exportAuditCsv } from '../services/audit-export.service.js';

export const exportRouter = Router();

function writeChunk(response: Response, chunk: string): Promise<void> {
  if (response.write(chunk)) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      response.off('drain', onDrain);
      response.off('close', onClose);
      response.off('error', onError);
    };
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onClose = () => {
      cleanup();
      reject(new Error('Client disconnected during audit export'));
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    response.once('drain', onDrain);
    response.once('close', onClose);
    response.once('error', onError);
  });
}

exportRouter.get(
  '/audit.csv',
  requireAuthentication,
  requireRoles('admin', 'auditor'),
  validateQuery(auditExportQuerySchema),
  asyncHandler(async (request, response) => {
    const query = auditExportQuerySchema.parse(request.query);
    response.status(200);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="clearledger-audit.csv"');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    for await (const chunk of exportAuditCsv(query)) {
      await writeChunk(response, chunk);
    }

    response.end();
  }),
);
