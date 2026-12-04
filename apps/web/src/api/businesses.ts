import {
  businessDraftInputSchema,
  businessListResponseSchema,
  onboardedBusinessSchema,
} from '@clearledger/shared';
import type {
  BusinessDraftInput,
  BusinessListQuery,
  BusinessListResponse,
  OnboardedBusiness,
} from '@clearledger/shared';
import { requestApi } from './auth.js';

export async function listBusinesses(query: BusinessListQuery): Promise<BusinessListResponse> {
  const search = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.status) search.set('status', query.status);
  if (query.country) search.set('country', query.country);

  return businessListResponseSchema.parse(await requestApi(`/api/businesses?${search.toString()}`));
}

export async function getBusiness(id: string): Promise<OnboardedBusiness> {
  return onboardedBusinessSchema.parse(
    await requestApi(`/api/businesses/${encodeURIComponent(id)}`),
  );
}

export async function createBusinessDraft(input: BusinessDraftInput): Promise<OnboardedBusiness> {
  const parsedInput = businessDraftInputSchema.parse(input);
  return onboardedBusinessSchema.parse(
    await requestApi('/api/businesses', {
      method: 'POST',
      body: JSON.stringify(parsedInput),
    }),
  );
}

export async function updateBusinessDraft(
  id: string,
  input: BusinessDraftInput,
): Promise<OnboardedBusiness> {
  const parsedInput = businessDraftInputSchema.parse(input);
  return onboardedBusinessSchema.parse(
    await requestApi(`/api/businesses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(parsedInput),
    }),
  );
}

export async function submitBusiness(id: string): Promise<OnboardedBusiness> {
  return onboardedBusinessSchema.parse(
    await requestApi(`/api/businesses/${encodeURIComponent(id)}/submit`, { method: 'POST' }),
  );
}
