import { BusinessStatus, type Prisma, type PrismaClient, type TaxIdType } from '@prisma/client';
import { prisma } from './prisma.js';

export interface BusinessListFilters {
  country?: string | undefined;
  status?: BusinessStatus | undefined;
  skip?: number;
  take?: number;
}

export interface BusinessDraftData {
  legalName: string;
  country: string;
  taxId: string;
  taxIdType: TaxIdType;
  industry: string;
  claimedRevenueUsd: number | null;
  website: string | null;
  incorporatedOn: Date | null;
  owners: BusinessOwnerData[];
}

export interface BusinessOwnerData {
  name: string;
  dob: Date | null;
  nationality: string | null;
  ownershipPct: number;
}

export class BusinessRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  findById(id: string) {
    return this.client.business.findUnique({
      where: { id },
      include: {
        owners: { orderBy: { ownershipPct: 'desc' } },
        riskAssessments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
  }

  findByCountryAndTaxId(country: string, taxId: string) {
    return this.client.business.findFirst({ where: { country, taxId } });
  }

  list(filters: BusinessListFilters = {}) {
    return this.client.business.findMany({
      where: this.buildWhere(filters),
      skip: filters.skip ?? 0,
      take: filters.take ?? 50,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: {
        _count: { select: { owners: true, cases: true } },
      },
    });
  }

  count(filters: BusinessListFilters = {}) {
    return this.client.business.count({ where: this.buildWhere(filters) });
  }

  createDraft(data: BusinessDraftData) {
    const { owners, ...businessData } = data;
    return this.client.business.create({
      data: {
        ...businessData,
        status: BusinessStatus.DRAFT,
        owners: { create: owners },
      },
      include: { owners: { orderBy: [{ ownershipPct: 'desc' }, { name: 'asc' }] } },
    });
  }

  updateDraft(id: string, data: BusinessDraftData) {
    return this.client.$transaction(async (transaction) => {
      const { owners, ...businessData } = data;
      const updated = await transaction.business.updateMany({
        where: { id, status: BusinessStatus.DRAFT },
        data: businessData,
      });
      if (updated.count === 0) return null;

      await transaction.owner.deleteMany({ where: { businessId: id } });
      if (owners.length > 0) {
        await transaction.owner.createMany({
          data: owners.map((owner) => ({ ...owner, businessId: id, parentOwnerId: null })),
        });
      }

      return transaction.business.findUnique({
        where: { id },
        include: { owners: { orderBy: [{ ownershipPct: 'desc' }, { name: 'asc' }] } },
      });
    });
  }

  submitDraft(id: string, actorId: string) {
    return this.client.$transaction(async (transaction) => {
      const updated = await transaction.business.updateMany({
        where: { id, status: BusinessStatus.DRAFT },
        data: { status: BusinessStatus.PENDING },
      });
      if (updated.count === 0) return updated;

      await transaction.auditEvent.create({
        data: {
          entityType: 'business',
          entityId: id,
          actorId,
          action: 'business.status_changed',
          before: { status: 'draft' },
          after: { status: 'pending' },
        },
      });
      return updated;
    });
  }

  create(data: Prisma.BusinessCreateInput) {
    return this.client.business.create({ data });
  }

  private buildWhere(filters: BusinessListFilters): Prisma.BusinessWhereInput {
    const where: Prisma.BusinessWhereInput = {};
    if (filters.country !== undefined) where.country = filters.country;
    if (filters.status !== undefined) where.status = filters.status;
    return where;
  }
}
