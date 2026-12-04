import type { OwnershipGraphResponse } from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { OwnershipRepository } from '../repositories/ownership.repository.js';

export async function getOwnershipGraph(
  businessId: string,
  repository = new OwnershipRepository(),
): Promise<OwnershipGraphResponse> {
  const [business, owners] = await Promise.all([
    repository.findBusinessSummary(businessId),
    repository.findTree(businessId),
  ]);
  if (!business) throw new AppError(404, 'business_not_found', 'Business not found');
  return {
    business: { id: business.id, legalName: business.legalName },
    owners,
  };
}
