import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import { OwnershipRepository } from '../src/repositories/ownership.repository.js';

const prisma = new PrismaClient();

afterAll(async () => {
  await prisma.$disconnect();
});

describe('database integrity', () => {
  it('returns effective ownership through multiple ownership layers', async () => {
    const business = await prisma.business.findFirst({
      where: { country: 'KP', taxId: 'KP-CL-000041' },
      select: { id: true },
    });

    if (!business) {
      throw new Error('Seed data is missing; run `npm run db:setup` before database tests.');
    }

    const tree = await new OwnershipRepository(prisma).findTree(business.id);

    expect(tree).toHaveLength(3);
    expect(tree.map((owner) => owner.depth).sort()).toEqual([1, 1, 2]);
    expect(
      tree.find((owner) => owner.name === 'Synthetic Owner 041-A')?.effectiveOwnershipPct,
    ).toBeCloseTo(56);
  });

  it('rejects updates to audit events', async () => {
    const id = randomUUID();

    await expect(
      prisma.$transaction(async (transaction) => {
        await transaction.auditEvent.create({
          data: {
            id,
            entityType: 'test',
            entityId: randomUUID(),
            action: 'immutability_test',
          },
        });
        return transaction.auditEvent.update({
          where: { id },
          data: { action: 'tampered' },
        });
      }),
    ).rejects.toThrow(/audit_events is append-only/i);
  });

  it('rejects deletes and truncation of audit events', async () => {
    const id = randomUUID();

    await expect(
      prisma.$transaction(async (transaction) => {
        await transaction.auditEvent.create({
          data: {
            id,
            entityType: 'test',
            entityId: randomUUID(),
            action: 'immutability_test',
          },
        });
        return transaction.auditEvent.delete({ where: { id } });
      }),
    ).rejects.toThrow(/audit_events is append-only/i);

    await expect(prisma.$executeRaw`TRUNCATE TABLE audit_events`).rejects.toThrow(
      /audit_events is append-only/i,
    );
  });
});
