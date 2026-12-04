import { Prisma, type PrismaClient } from '@prisma/client';
import type { RiskThresholdInput } from '@clearledger/shared';
import { prisma } from './prisma.js';

export interface ActiveRuleSnapshot {
  id: string;
  name: string;
  version: number;
  weight: number;
}

function toInputJsonValue(value: Prisma.JsonValue): Prisma.InputJsonValue {
  if (value === null) throw new Error('Risk rule configuration cannot be a JSON null value.');
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(toInputJsonValue);

  return Object.entries(value).reduce<Prisma.InputJsonObject>((result, [key, nestedValue]) => {
    if (nestedValue === undefined) {
      throw new Error(`Risk rule configuration field "${key}" is undefined.`);
    }
    return {
      ...result,
      [key]: nestedValue === null ? null : toInputJsonValue(nestedValue),
    };
  }, {});
}

function hasExpectedRules(
  current: Array<{ id: string; name: string; version: number; weight: Prisma.Decimal }>,
  expected: ActiveRuleSnapshot[],
): boolean {
  return (
    current.length === expected.length &&
    current.every((rule, index) => {
      const expectedRule = expected[index];
      return (
        expectedRule !== undefined &&
        rule.id === expectedRule.id &&
        rule.name === expectedRule.name &&
        rule.version === expectedRule.version &&
        Number(rule.weight) === expectedRule.weight
      );
    })
  );
}

export class RulesRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  findActiveRules() {
    return this.client.rule.findMany({
      where: { active: true },
      orderBy: [{ name: 'asc' }, { version: 'desc' }],
    });
  }

  findCurrentThresholds() {
    return this.client.riskThreshold.findFirst({
      where: { active: true },
      orderBy: { version: 'desc' },
    });
  }

  replaceActiveRules(
    expected: ActiveRuleSnapshot[],
    weights: ReadonlyMap<string, number>,
    actorId: string,
  ) {
    return this.client.$transaction(async (transaction) => {
      await transaction.$queryRaw(Prisma.sql`
        SELECT pg_advisory_xact_lock(5742273) IS NULL AS locked
      `);
      const current = await transaction.rule.findMany({
        where: { active: true },
        orderBy: [{ name: 'asc' }, { version: 'desc' }],
      });
      if (!hasExpectedRules(current, expected)) return null;

      await transaction.rule.updateMany({
        where: { active: true },
        data: { active: false },
      });

      for (const rule of current) {
        const weight = weights.get(rule.name);
        if (weight === undefined) {
          throw new Error(`Missing rebalanced weight for risk rule "${rule.name}".`);
        }
        const nextVersion = rule.version + 1;
        const replacement = await transaction.rule.create({
          data: {
            name: rule.name,
            weight,
            config: toInputJsonValue(rule.config),
            active: true,
            version: nextVersion,
          },
        });
        await transaction.auditEvent.create({
          data: {
            entityType: 'risk_rule',
            entityId: replacement.id,
            actorId,
            action: 'risk_rule.weight_changed',
            before: {
              version: rule.version,
              weight: Number(rule.weight),
            },
            after: {
              version: nextVersion,
              weight,
            },
          },
        });
      }

      return transaction.rule.findMany({
        where: { active: true },
        orderBy: [{ name: 'asc' }, { version: 'desc' }],
      });
    });
  }

  updateThresholds(expectedVersion: number, input: RiskThresholdInput, actorId: string) {
    return this.client.$transaction(async (transaction) => {
      await transaction.$queryRaw(Prisma.sql`
        SELECT pg_advisory_xact_lock(5742274) IS NULL AS locked
      `);
      const current = await transaction.riskThreshold.findFirst({
        where: { active: true },
        orderBy: { version: 'desc' },
      });
      if (!current || current.version !== expectedVersion) return null;

      await transaction.riskThreshold.update({
        where: { version: current.version },
        data: { active: false },
      });
      const replacement = await transaction.riskThreshold.create({
        data: {
          version: current.version + 1,
          autoApproveBelow: input.autoApproveBelow,
          escalateAt: input.escalateAt,
          active: true,
        },
      });
      await transaction.auditEvent.create({
        data: {
          entityType: 'risk_threshold',
          entityId: replacement.id,
          actorId,
          action: 'risk_threshold.updated',
          before: {
            version: current.version,
            autoApproveBelow: current.autoApproveBelow,
            escalateAt: current.escalateAt,
          },
          after: {
            version: replacement.version,
            autoApproveBelow: replacement.autoApproveBelow,
            escalateAt: replacement.escalateAt,
          },
        },
      });
      return replacement;
    });
  }
}
