import { createHash, randomBytes } from 'node:crypto';
import type {
  PublicRfiRequest,
  RfiRequest,
  RfiRequestCreateInput,
  RfiUploadMetadata,
} from '@clearledger/shared';
import { rfiMediaTypeSchema } from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { RfiRepository } from '../repositories/rfi.repository.js';

const requestLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const maximumDocumentBytes = 5 * 1024 * 1024;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function getRequestStatus(uploadedAt: Date | null, expiresAt: Date, now: Date) {
  if (uploadedAt) return 'uploaded' as const;
  return expiresAt <= now ? ('expired' as const) : ('pending' as const);
}

function mapRequest(
  record: Awaited<ReturnType<RfiRepository['findRequestsForCase']>>[number],
  now: Date,
): RfiRequest {
  return {
    id: record.id,
    description: record.description,
    requestedAt: record.requestedAt.toISOString(),
    expiresAt: record.expiresAt.toISOString(),
    status: getRequestStatus(record.uploadedAt, record.expiresAt, now),
    document: record.document
      ? {
          fileName: record.document.fileName,
          mediaType: rfiMediaTypeSchema.parse(record.document.mediaType),
          size: record.document.size,
          uploadedAt: record.document.uploadedAt.toISOString(),
        }
      : null,
  };
}

function documentMatchesMediaType(content: Buffer, mediaType: RfiUploadMetadata['mediaType']) {
  switch (mediaType) {
    case 'application/pdf':
      return content.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'image/jpeg':
      return content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff;
    case 'image/png':
      return content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
}

export async function createRfiRequest(
  caseId: string,
  input: RfiRequestCreateInput,
  requestedById: string,
  repository = new RfiRepository(),
) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + requestLifetimeMs);
  const result = await repository.createRequest(
    caseId,
    requestedById,
    input.description,
    hashToken(token),
    expiresAt,
  );
  if (result.kind === 'not_found') {
    throw new AppError(404, 'case_not_found', 'Case not found');
  }
  if (result.kind === 'inactive') {
    throw new AppError(
      409,
      'case_inactive',
      'Information cannot be requested for a resolved or closed case',
    );
  }

  return {
    id: result.request.id,
    token,
    expiresAt: result.request.expiresAt.toISOString(),
  };
}

export async function listRfiRequests(
  caseId: string,
  repository = new RfiRepository(),
): Promise<{ requests: RfiRequest[] }> {
  if (!(await repository.caseExists(caseId))) {
    throw new AppError(404, 'case_not_found', 'Case not found');
  }

  const now = new Date();
  const records = await repository.findRequestsForCase(caseId);
  return { requests: records.map((record) => mapRequest(record, now)) };
}

export async function getPublicRfiRequest(
  token: string,
  repository = new RfiRepository(),
): Promise<PublicRfiRequest> {
  const record = await repository.findPublicRequest(hashToken(token));
  if (!record)
    throw new AppError(404, 'rfi_request_not_found', 'This document request is unavailable');

  return {
    description: record.description,
    expiresAt: record.expiresAt.toISOString(),
    status: getRequestStatus(record.uploadedAt, record.expiresAt, new Date()),
  };
}

export async function uploadRfiDocument(
  token: string,
  metadata: RfiUploadMetadata,
  content: Buffer,
  repository = new RfiRepository(),
) {
  if (content.byteLength < 1 || content.byteLength > maximumDocumentBytes) {
    throw new AppError(
      413,
      'rfi_document_size_invalid',
      'The document must be no larger than 5 MB',
    );
  }
  if (!documentMatchesMediaType(content, metadata.mediaType)) {
    throw new AppError(
      415,
      'rfi_document_type_mismatch',
      'The document content does not match its declared file type',
    );
  }

  const result = await repository.uploadDocument(
    hashToken(token),
    { ...metadata, content },
    new Date(),
  );
  if (result.kind === 'not_found') {
    throw new AppError(404, 'rfi_request_not_found', 'This document request is unavailable');
  }
  if (result.kind === 'expired') {
    throw new AppError(410, 'rfi_request_expired', 'This document request has expired');
  }
  if (result.kind === 'already_uploaded') {
    throw new AppError(
      409,
      'rfi_document_already_received',
      'A document has already been uploaded',
    );
  }
  return { received: true as const };
}

export async function getRfiDocument(
  caseId: string,
  requestId: string,
  repository = new RfiRepository(),
) {
  const document = await repository.findDocument(caseId, requestId);
  if (!document) {
    throw new AppError(404, 'rfi_document_not_found', 'The uploaded document was not found');
  }
  return document;
}
