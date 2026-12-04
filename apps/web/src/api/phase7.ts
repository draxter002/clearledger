import {
  auditExportQuerySchema,
  monitoringRunsResponseSchema,
  publicRfiRequestSchema,
  rfiRequestCreateInputSchema,
  rfiRequestCreateResponseSchema,
  rfiRequestsResponseSchema,
  rfiUploadResponseSchema,
} from '@clearledger/shared';
import type {
  AuditExportQuery,
  MonitoringRunsResponse,
  PublicRfiRequest,
  RfiRequest,
  RfiRequestCreateInput,
} from '@clearledger/shared';
import { requestApi } from './auth.js';

export async function getMonitoringRuns(): Promise<MonitoringRunsResponse> {
  return monitoringRunsResponseSchema.parse(await requestApi('/api/monitoring/runs'));
}

export function getAuditExportUrl(query: AuditExportQuery): string {
  const filters = auditExportQuerySchema.parse(query);
  const search = new URLSearchParams();
  if (filters.entityType) search.set('entityType', filters.entityType);
  if (filters.entityId) search.set('entityId', filters.entityId);
  if (filters.actorId) search.set('actorId', filters.actorId);
  if (filters.action) search.set('action', filters.action);
  const queryString = search.toString();
  return `/api/export/audit.csv${queryString ? `?${queryString}` : ''}`;
}

export async function listRfiRequests(caseId: string): Promise<RfiRequest[]> {
  return rfiRequestsResponseSchema.parse(
    await requestApi(`/api/cases/${encodeURIComponent(caseId)}/rfi-requests`),
  ).requests;
}

export async function createRfiRequest(
  caseId: string,
  input: RfiRequestCreateInput,
): Promise<{ id: string; url: string; expiresAt: string }> {
  const parsedInput = rfiRequestCreateInputSchema.parse(input);
  const response = rfiRequestCreateResponseSchema.parse(
    await requestApi(`/api/cases/${encodeURIComponent(caseId)}/rfi-requests`, {
      method: 'POST',
      body: JSON.stringify(parsedInput),
    }),
  );
  return {
    id: response.id,
    url: `${window.location.origin}/rfi/${response.token}`,
    expiresAt: response.expiresAt,
  };
}

export async function getPublicRfiRequest(token: string): Promise<PublicRfiRequest> {
  return publicRfiRequestSchema.parse(await requestApi(`/api/rfi/${encodeURIComponent(token)}`));
}

export async function uploadRfiDocument(token: string, file: File): Promise<void> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  const mediaType =
    file.type ||
    (extension === 'pdf'
      ? 'application/pdf'
      : extension === 'jpg' || extension === 'jpeg'
        ? 'image/jpeg'
        : extension === 'png'
          ? 'image/png'
          : '');
  if (!mediaType) {
    throw new Error('Choose a PDF, JPEG, or PNG file.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('The document must be no larger than 5 MB.');
  }
  const response = await requestApi(`/api/rfi/${encodeURIComponent(token)}/document`, {
    method: 'POST',
    headers: {
      'content-type': mediaType,
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });
  rfiUploadResponseSchema.parse(response);
}
