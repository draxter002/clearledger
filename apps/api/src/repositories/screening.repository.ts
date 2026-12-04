import {
  CasePriority as PrismaCasePriority,
  CaseStatus as PrismaCaseStatus,
  RiskDecision as PrismaRiskDecision,
  ScreeningCategory as PrismaScreeningCategory,
  ScreeningRunType as PrismaScreeningRunType,
  type Prisma,
  type PrismaClient,
} from '@prisma/client';
import type { RiskScoringResult, ScoringScreeningHit } from '../scoring/risk-scoring.js';
import { prisma } from './prisma.js';

export class ScreeningRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  findBusinessContext(id: string) {
    return this.client.business.findUnique({
      where: { id },
      include: {
        owners: {
          select: { id: true, name: true, parentOwnerId: true, nationality: true },
          orderBy: { id: 'asc' },
        },
        screeningRuns: { select: { id: true }, orderBy: { ranAt: 'desc' }, take: 1 },
      },
    });
  }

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

  findWatchlistEntries() {
    return this.client.watchlistEntry.findMany({
      orderBy: [{ normalizedName: 'asc' }, { id: 'asc' }],
    });
  }

  saveScreeningAndAssessment(
    businessId: string,
    type: 'initial' | 'manual',
    matches: ScoringScreeningHit[],
    assessment: RiskScoringResult,
    actorId?: string,
    shouldOpenCase = false,
  ) {
    const prismaRunType =
      type === 'initial' ? PrismaScreeningRunType.INITIAL : PrismaScreeningRunType.MANUAL;
    const prismaDecision: Record<RiskScoringResult['decision'], PrismaRiskDecision> = {
      auto_approve: PrismaRiskDecision.AUTO_APPROVE,
      review: PrismaRiskDecision.REVIEW,
      escalate: PrismaRiskDecision.ESCALATE,
    };
    const prismaCategory: Record<ScoringScreeningHit['category'], PrismaScreeningCategory> = {
      sanctions: PrismaScreeningCategory.SANCTIONS,
      pep: PrismaScreeningCategory.PEP,
      adverse_media: PrismaScreeningCategory.ADVERSE_MEDIA,
    };

    return this.client.$transaction(async (transaction) => {
      const screeningRun = await transaction.screeningRun.create({
        data: {
          businessId,
          type: prismaRunType,
          hits: {
            create: matches.map((match) => ({
              listName: match.listName,
              matchedName: match.matchedName,
              matchScore: match.matchScore,
              category: prismaCategory[match.category],
            })),
          },
        },
        include: { hits: { orderBy: [{ matchScore: 'desc' }, { matchedName: 'asc' }] } },
      });

      const breakdown: Prisma.InputJsonValue = {
        engineVersion: assessment.breakdown.engineVersion,
        thresholds: assessment.breakdown.thresholds,
        rules: assessment.breakdown.rules,
      };
      const riskAssessment = await transaction.riskAssessment.create({
        data: {
          businessId,
          totalScore: assessment.totalScore,
          decision: prismaDecision[assessment.decision],
          breakdown,
          ruleVersion: assessment.ruleVersion,
          thresholdVersion: assessment.thresholdVersion,
        },
      });

      if (shouldOpenCase && assessment.decision !== 'auto_approve') {
        await transaction.$queryRaw<{ locked: boolean }[]>`
          SELECT pg_advisory_xact_lock(hashtextextended(${businessId}, 0)) IS NULL AS locked
        `;
        const activeCase = await transaction.case.findFirst({
          where: { businessId, status: { not: PrismaCaseStatus.CLOSED } },
          select: { id: true },
        });

        if (!activeCase) {
          const priority =
            assessment.decision === 'review'
              ? PrismaCasePriority.MEDIUM
              : assessment.totalScore >= 90
                ? PrismaCasePriority.CRITICAL
                : PrismaCasePriority.HIGH;
          const createdCase = await transaction.case.create({
            data: {
              businessId,
              status:
                assessment.decision === 'escalate'
                  ? PrismaCaseStatus.ESCALATED
                  : PrismaCaseStatus.OPEN,
              priority,
            },
            select: { id: true },
          });
          await transaction.auditEvent.create({
            data: {
              entityType: 'case',
              entityId: createdCase.id,
              ...(actorId ? { actorId } : {}),
              action: 'case.created',
              after: {
                status: assessment.decision === 'escalate' ? 'escalated' : 'open',
                priority: priority.toLowerCase(),
                assigneeId: null,
                slaDueAt: null,
              },
            },
          });
        }
      }

      return {
        screeningRun: {
          ...screeningRun,
          type,
          hits: screeningRun.hits.map((hit) => ({
            ...hit,
            category: hit.category.toLowerCase(),
          })),
        },
        riskAssessment: {
          ...riskAssessment,
          decision: assessment.decision,
          breakdown: assessment.breakdown,
        },
      };
    });
  }
}
