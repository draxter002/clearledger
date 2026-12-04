import { readFileSync } from 'node:fs';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export interface OwnershipTreeNode {
  id: string;
  businessId: string;
  name: string;
  parentOwnerId: string | null;
  ownershipPct: number;
  effectiveOwnershipPct: number;
  depth: number;
  path: string;
}

const queryText = readFileSync(
  new URL('../../../../db/queries/ownership_tree.sql', import.meta.url),
  'utf8',
);
const queryParts = queryText.split('{{businessId}}');

if (queryParts.length !== 2) {
  throw new Error('Ownership tree SQL must contain exactly one {{businessId}} placeholder.');
}

export class OwnershipRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  findBusinessSummary(id: string) {
    return this.client.business.findUnique({
      where: { id },
      select: { id: true, legalName: true },
    });
  }

  findTree(businessId: string): Promise<OwnershipTreeNode[]> {
    const query = Prisma.sql`${Prisma.raw(queryParts[0]!)}${businessId}${Prisma.raw(queryParts[1]!)}`;
    return this.client.$queryRaw<OwnershipTreeNode[]>(query);
  }
}
