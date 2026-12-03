import type { BusinessStatus, Prisma, PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export interface BusinessListFilters {
  country?: string;
  status?: BusinessStatus;
  skip?: number;
  take?: number;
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
    const where: Prisma.BusinessWhereInput = {};
    if (filters.country !== undefined) where.country = filters.country;
    if (filters.status !== undefined) where.status = filters.status;

    return this.client.business.findMany({
      where,
      skip: filters.skip ?? 0,
      take: filters.take ?? 50,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { owners: true, cases: true } },
      },
    });
  }

  create(data: Prisma.BusinessCreateInput) {
    return this.client.business.create({ data });
  }
}
