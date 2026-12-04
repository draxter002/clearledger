import {
  auditListResponseSchema,
  caseAssigneesResponseSchema,
  caseCommentInputSchema,
  caseCommentSchema,
  caseDetailSchema,
  caseListResponseSchema,
  caseUpdateInputSchema,
} from '@clearledger/shared';
import type {
  AuditListQuery,
  AuditListResponse,
  CaseAssignee,
  CaseCommentInput,
  CaseDetail,
  CaseQueueQuery,
  CaseUpdateInput,
} from '@clearledger/shared';
import { requestApi } from './auth.js';

export async function listCases(query: CaseQueueQuery) {
  const search = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
    sort: query.sort,
    order: query.order,
  });
  if (query.status) search.set('status', query.status);
  if (query.priority) search.set('priority', query.priority);
  if (query.assignee) search.set('assignee', query.assignee);
  if (query.search) search.set('search', query.search);

  return caseListResponseSchema.parse(await requestApi(`/api/cases?${search.toString()}`));
}

export async function getCase(id: string): Promise<CaseDetail> {
  return caseDetailSchema.parse(await requestApi(`/api/cases/${encodeURIComponent(id)}`));
}

export async function getCaseAssignees(): Promise<CaseAssignee[]> {
  return caseAssigneesResponseSchema.parse(await requestApi('/api/cases/assignees')).assignees;
}

export async function updateCase(id: string, input: CaseUpdateInput): Promise<CaseDetail> {
  const parsedInput = caseUpdateInputSchema.parse(input);
  return caseDetailSchema.parse(
    await requestApi(`/api/cases/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(parsedInput),
    }),
  );
}

export async function addCaseComment(id: string, input: CaseCommentInput) {
  const parsedInput = caseCommentInputSchema.parse(input);
  return caseCommentSchema.parse(
    await requestApi(`/api/cases/${encodeURIComponent(id)}/comments`, {
      method: 'POST',
      body: JSON.stringify(parsedInput),
    }),
  );
}

export async function listCaseAuditEvents(
  caseId: string,
  page = 1,
  pageSize = 20,
): Promise<AuditListResponse> {
  const search = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  return auditListResponseSchema.parse(
    await requestApi(`/api/cases/${encodeURIComponent(caseId)}/audit?${search.toString()}`),
  );
}

export async function listAuditEvents(query: AuditListQuery): Promise<AuditListResponse> {
  const search = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.entityType) search.set('entityType', query.entityType);
  if (query.entityId) search.set('entityId', query.entityId);
  if (query.actorId) search.set('actorId', query.actorId);
  if (query.action) search.set('action', query.action);

  return auditListResponseSchema.parse(await requestApi(`/api/audit?${search.toString()}`));
}
