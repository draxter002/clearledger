import {
  BusinessStatus as PrismaBusinessStatus,
  Prisma,
  TaxIdType as PrismaTaxIdType,
} from '@prisma/client';
import {
  businessSubmissionInputSchema,
  type BusinessDraftInput,
  type BusinessListQuery,
  type BusinessOwnerInput,
  type BusinessStatus,
  type OnboardedBusiness,
  type TaxIdType,
} from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { BusinessRepository, type BusinessDraftData } from '../repositories/business.repository.js';
import { paginationMetadata, paginationWindow } from '../utils/pagination.js';

const prismaStatus: Record<BusinessStatus, PrismaBusinessStatus> = {
  draft: PrismaBusinessStatus.DRAFT,
  pending: PrismaBusinessStatus.PENDING,
  active: PrismaBusinessStatus.ACTIVE,
  rejected: PrismaBusinessStatus.REJECTED,
};

const sharedStatus: Record<PrismaBusinessStatus, BusinessStatus> = {
  DRAFT: 'draft',
  PENDING: 'pending',
  ACTIVE: 'active',
  REJECTED: 'rejected',
};

const sharedTaxIdType: Record<PrismaTaxIdType, TaxIdType> = {
  EIN: 'ein',
  VAT: 'vat',
  GSTIN: 'gstin',
  OTHER: 'other',
};

interface BusinessOwnerRecord {
  id: string;
  name: string;
  dob: Date | null;
  nationality: string | null;
  ownershipPct: Prisma.Decimal;
}

interface BusinessRecord {
  id: string;
  legalName: string;
  country: string;
  taxId: string;
  taxIdType: PrismaTaxIdType;
  industry: string;
  claimedRevenueUsd: Prisma.Decimal | null;
  website: string | null;
  incorporatedOn: Date | null;
  status: PrismaBusinessStatus;
  createdAt: Date;
  owners: BusinessOwnerRecord[];
}

function dateOnlyToDate(value: string | null | undefined): Date | null {
  return value ? new Date(`${value}T00:00:00.000Z`) : null;
}

function dateToDateOnly(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function normalizeTaxId(country: string, value: string): string {
  const compact = value.replace(/[\s-]/g, '').toUpperCase();
  if (country === 'US') return `${compact.slice(0, 2)}-${compact.slice(2)}`;
  if (country === 'GB') return `GB${compact.replace(/^GB/, '')}`;
  if (country === 'IN') return compact;
  return value.trim().toUpperCase();
}

function getTaxIdType(country: string): PrismaTaxIdType {
  const taxIdTypeByCountry: Record<string, PrismaTaxIdType> = {
    US: PrismaTaxIdType.EIN,
    GB: PrismaTaxIdType.VAT,
    IN: PrismaTaxIdType.GSTIN,
  };
  return taxIdTypeByCountry[country] ?? PrismaTaxIdType.OTHER;
}

function toBusinessDraftData(input: BusinessDraftInput): BusinessDraftData {
  return {
    legalName: input.legalName,
    country: input.country,
    taxId: normalizeTaxId(input.country, input.taxId),
    taxIdType: getTaxIdType(input.country),
    industry: input.industry,
    claimedRevenueUsd: input.claimedRevenueUsd ?? null,
    website: input.website?.trim() || null,
    incorporatedOn: dateOnlyToDate(input.incorporatedOn),
    owners: (input.owners ?? []).map((owner: BusinessOwnerInput) => ({
      name: owner.name,
      dob: dateOnlyToDate(owner.dob),
      nationality: owner.nationality ?? null,
      ownershipPct: owner.ownershipPct,
    })),
  };
}

function serializeBusiness(record: BusinessRecord): OnboardedBusiness {
  return {
    id: record.id,
    legalName: record.legalName,
    country: record.country.trim(),
    taxId: record.taxId,
    taxIdType: sharedTaxIdType[record.taxIdType],
    industry: record.industry,
    website: record.website,
    incorporatedOn: dateToDateOnly(record.incorporatedOn),
    claimedRevenueUsd: record.claimedRevenueUsd === null ? null : Number(record.claimedRevenueUsd),
    status: sharedStatus[record.status],
    createdAt: record.createdAt.toISOString(),
    owners: record.owners.map((owner) => ({
      id: owner.id,
      name: owner.name,
      dob: dateToDateOnly(owner.dob),
      nationality: owner.nationality?.trim() ?? null,
      ownershipPct: Number(owner.ownershipPct),
    })),
  };
}

function throwBusinessConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    throw new AppError(
      409,
      'business_tax_id_exists',
      'A business with this country and tax identifier already exists',
    );
  }
  throw error;
}

function throwDraftUnavailable(currentStatus?: PrismaBusinessStatus): never {
  if (currentStatus === undefined) {
    throw new AppError(404, 'business_not_found', 'Business not found');
  }
  throw new AppError(409, 'business_not_draft', 'Only draft businesses can be edited or submitted');
}

export async function listBusinesses(
  query: BusinessListQuery,
  repository = new BusinessRepository(),
) {
  const { page, pageSize, country, status } = query;
  const filters = {
    ...(country ? { country } : {}),
    ...(status ? { status: prismaStatus[status] } : {}),
  };
  const window = paginationWindow(page, pageSize);
  const [records, total] = await Promise.all([
    repository.list({ ...filters, ...window }),
    repository.count(filters),
  ]);

  return {
    businesses: records.map((record) => ({
      id: record.id,
      legalName: record.legalName,
      country: record.country.trim(),
      taxId: record.taxId,
      taxIdType: sharedTaxIdType[record.taxIdType],
      industry: record.industry,
      status: sharedStatus[record.status],
      createdAt: record.createdAt.toISOString(),
      ownerCount: record._count.owners,
      caseCount: record._count.cases,
    })),
    pagination: paginationMetadata(total, page, pageSize),
  };
}

export async function getBusiness(id: string, repository = new BusinessRepository()) {
  const business = await repository.findById(id);
  if (!business) throw new AppError(404, 'business_not_found', 'Business not found');
  return serializeBusiness(business);
}

export async function saveBusinessDraft(
  input: BusinessDraftInput,
  id?: string,
  repository = new BusinessRepository(),
) {
  const data = toBusinessDraftData(input);
  try {
    if (!id) {
      return serializeBusiness(await repository.createDraft(data));
    }

    const updated = await repository.updateDraft(id, data);
    if (updated) return serializeBusiness(updated);

    const current = await repository.findById(id);
    throwDraftUnavailable(current?.status);
  } catch (error) {
    throwBusinessConflict(error);
  }
}

export async function submitBusiness(
  id: string,
  actorId: string,
  repository = new BusinessRepository(),
) {
  const business = await repository.findById(id);
  if (!business) throwDraftUnavailable();
  if (business.status !== PrismaBusinessStatus.DRAFT) throwDraftUnavailable(business.status);

  if (business.owners.length === 0) {
    throw new AppError(
      400,
      'onboarding_incomplete',
      'Add at least one valid owner before submitting this business',
    );
  }

  const validation = businessSubmissionInputSchema.safeParse({
    legalName: business.legalName,
    country: business.country.trim(),
    taxId: business.taxId,
    industry: business.industry,
    website: business.website,
    incorporatedOn: dateToDateOnly(business.incorporatedOn),
    claimedRevenueUsd:
      business.claimedRevenueUsd === null ? null : Number(business.claimedRevenueUsd),
    owners: business.owners.map((owner) => ({
      name: owner.name,
      dob: dateToDateOnly(owner.dob),
      nationality: owner.nationality?.trim() ?? null,
      ownershipPct: Number(owner.ownershipPct),
    })),
  });
  if (!validation.success) {
    throw new AppError(400, 'validation_error', 'Business onboarding data is incomplete', {
      issues: validation.error.issues.map((issue) => ({
        path: issue.path,
        message: issue.message,
      })),
    });
  }

  const updated = await repository.submitDraft(id, actorId);
  if (updated.count === 0) {
    const current = await repository.findById(id);
    throwDraftUnavailable(current?.status);
  }

  const submittedBusiness = await repository.findById(id);
  if (!submittedBusiness) throwDraftUnavailable();
  return serializeBusiness(submittedBusiness);
}
