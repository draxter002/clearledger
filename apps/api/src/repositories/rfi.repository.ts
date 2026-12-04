import { CaseStatus, type PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export interface RfiDocumentData {
  fileName: string;
  mediaType: string;
  content: Buffer;
}

export class RfiRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  createRequest(
    caseId: string,
    requestedById: string,
    description: string,
    tokenHash: string,
    expiresAt: Date,
  ) {
    return this.client.$transaction(async (transaction) => {
      const cases = await transaction.$queryRaw<{ status: string }[]>`
        SELECT status::text AS status
        FROM cases
        WHERE id = ${caseId}::uuid
        FOR UPDATE
      `;
      const existingCase = cases[0];
      if (!existingCase) return { kind: 'not_found' as const };
      if (existingCase.status === 'closed' || existingCase.status === 'resolved') {
        return { kind: 'inactive' as const };
      }

      const request = await transaction.rfiRequest.create({
        data: { caseId, requestedById, description, tokenHash, expiresAt },
        select: { id: true, requestedAt: true, expiresAt: true },
      });

      if (existingCase.status !== 'awaiting_information') {
        await transaction.case.update({
          where: { id: caseId },
          data: { status: CaseStatus.AWAITING_INFORMATION },
        });
        await transaction.auditEvent.create({
          data: {
            entityType: 'case',
            entityId: caseId,
            actorId: requestedById,
            action: 'case.status_changed',
            before: { status: existingCase.status },
            after: { status: 'awaiting_information' },
          },
        });
      }

      await transaction.auditEvent.create({
        data: {
          entityType: 'case',
          entityId: caseId,
          actorId: requestedById,
          action: 'case.rfi_requested',
          after: {
            requestId: request.id,
            description,
            expiresAt: request.expiresAt.toISOString(),
          },
        },
      });

      return { kind: 'created' as const, request };
    });
  }

  findRequestsForCase(caseId: string) {
    return this.client.rfiRequest.findMany({
      where: { caseId },
      orderBy: [{ requestedAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        description: true,
        requestedAt: true,
        expiresAt: true,
        uploadedAt: true,
        document: {
          select: { fileName: true, mediaType: true, size: true, uploadedAt: true },
        },
      },
    });
  }

  findPublicRequest(tokenHash: string) {
    return this.client.rfiRequest.findUnique({
      where: { tokenHash },
      select: { description: true, expiresAt: true, uploadedAt: true },
    });
  }

  uploadDocument(tokenHash: string, document: RfiDocumentData, now: Date) {
    return this.client.$transaction(async (transaction) => {
      await transaction.$queryRaw<{ id: string }[]>`
        SELECT id
        FROM rfi_requests
        WHERE token_hash = ${tokenHash}
        FOR UPDATE
      `;
      const request = await transaction.rfiRequest.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          caseId: true,
          expiresAt: true,
          uploadedAt: true,
        },
      });
      if (!request) return { kind: 'not_found' as const };
      if (request.uploadedAt) return { kind: 'already_uploaded' as const };
      if (request.expiresAt <= now) return { kind: 'expired' as const };

      const caseRows = await transaction.$queryRaw<{ status: string }[]>`
        SELECT status::text AS status
        FROM cases
        WHERE id = ${request.caseId}::uuid
        FOR UPDATE
      `;
      const caseRecord = caseRows[0];
      if (!caseRecord) return { kind: 'not_found' as const };

      const uploadedAt = now;
      const savedDocument = await transaction.rfiDocument.create({
        data: {
          requestId: request.id,
          fileName: document.fileName,
          mediaType: document.mediaType,
          size: document.content.byteLength,
          content: new Uint8Array(document.content),
          uploadedAt,
        },
        select: { id: true },
      });
      await transaction.rfiRequest.update({
        where: { id: request.id },
        data: { uploadedAt },
      });
      await transaction.auditEvent.create({
        data: {
          entityType: 'case',
          entityId: request.caseId,
          action: 'case.rfi_document_received',
          after: {
            requestId: request.id,
            documentId: savedDocument.id,
            fileName: document.fileName,
            mediaType: document.mediaType,
            size: document.content.byteLength,
          },
        },
      });

      const remainingRequests = await transaction.rfiRequest.count({
        where: {
          caseId: request.caseId,
          id: { not: request.id },
          uploadedAt: null,
          expiresAt: { gt: now },
        },
      });
      if (remainingRequests === 0 && caseRecord.status === 'awaiting_information') {
        await transaction.case.update({
          where: { id: request.caseId },
          data: { status: CaseStatus.OPEN },
        });
        await transaction.auditEvent.create({
          data: {
            entityType: 'case',
            entityId: request.caseId,
            action: 'case.status_changed',
            before: { status: 'awaiting_information' },
            after: { status: 'open', reason: 'rfi_document_received' },
          },
        });
      }

      return { kind: 'uploaded' as const };
    });
  }

  findDocument(caseId: string, requestId: string) {
    return this.client.rfiDocument.findFirst({
      where: { requestId, request: { caseId } },
      select: { fileName: true, mediaType: true, size: true, content: true },
    });
  }

  caseExists(caseId: string) {
    return this.client.case.findUnique({ where: { id: caseId }, select: { id: true } });
  }
}
