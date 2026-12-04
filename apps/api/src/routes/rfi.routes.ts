import express, { Router } from 'express';
import { rfiTokenParamsSchema, rfiUploadMetadataSchema } from '@clearledger/shared';
import { z } from 'zod';
import { asyncHandler } from '../middleware/async-handler.js';
import { AppError } from '../middleware/app-error.js';
import { validateParams } from '../middleware/validate-params.js';
import { getPublicRfiRequest, uploadRfiDocument } from '../services/rfi.service.js';

const maximumDocumentBytes = 5 * 1024 * 1024;
const documentBodySchema = z
  .instanceof(Buffer)
  .refine((content) => content.byteLength > 0 && content.byteLength <= maximumDocumentBytes);

function decodeFileName(value: string | undefined): string {
  if (!value) {
    throw new AppError(400, 'rfi_file_name_required', 'A file name is required');
  }
  try {
    return decodeURIComponent(value);
  } catch {
    throw new AppError(400, 'rfi_file_name_invalid', 'The file name is invalid');
  }
}

export const rfiRouter = Router();

rfiRouter.get(
  '/:token',
  validateParams(rfiTokenParamsSchema),
  asyncHandler(async (request, response) => {
    const { token } = rfiTokenParamsSchema.parse(request.params);
    response.setHeader('Cache-Control', 'no-store');
    response.status(200).json(await getPublicRfiRequest(token));
  }),
);

rfiRouter.post(
  '/:token/document',
  express.raw({
    type: ['application/pdf', 'image/jpeg', 'image/png'],
    limit: maximumDocumentBytes,
  }),
  validateParams(rfiTokenParamsSchema),
  asyncHandler(async (request, response) => {
    const { token } = rfiTokenParamsSchema.parse(request.params);
    const content = documentBodySchema.parse(request.body);
    const mediaType = request.get('content-type')?.split(';', 1)[0]?.trim();
    const metadata = rfiUploadMetadataSchema.parse({
      fileName: decodeFileName(request.get('x-file-name')),
      mediaType,
    });

    response.setHeader('Cache-Control', 'no-store');
    response.status(200).json(await uploadRfiDocument(token, metadata, content));
  }),
);
