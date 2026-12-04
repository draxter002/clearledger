import {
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
        },
      });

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
