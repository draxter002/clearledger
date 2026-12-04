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
    type: 'initial' | 'manual' | 'monitoring',
    matches: ScoringScreeningHit[],
    assessment: RiskScoringResult,
    actorId?: string,
    shouldOpenCase = false,
  ) {
    const prismaRunType: Record<typeof type, PrismaScreeningRunType> = {
      initial: PrismaScreeningRunType.INITIAL,
      manual: PrismaScreeningRunType.MANUAL,
      monitoring: PrismaScreeningRunType.MONITORING,
    };
    const prismaDecision: Record<RiskScoringResult['decision'], PrismaRiskDecision> = {
      auto_approve: PrismaRiskDecision.AUTO_APPROVE,
      review: PrismaRiskDecision.REVIEW,
      escalate: PrismaRiskDecision.ESCALATE,
    };
    const sharedDecision: Record<PrismaRiskDecision, RiskScoringResult['decision']> = {
      [PrismaRiskDecision.AUTO_APPROVE]: 'auto_approve',
      [PrismaRiskDecision.REVIEW]: 'review',
      [PrismaRiskDecision.ESCALATE]: 'escalate',
    };
    const prismaCategory: Record<ScoringScreeningHit['category'], PrismaScreeningCategory> = {
      sanctions: PrismaScreeningCategory.SANCTIONS,
      pep: PrismaScreeningCategory.PEP,
      adverse_media: PrismaScreeningCategory.ADVERSE_MEDIA,
    };

    return this.client.$transaction(async (transaction) => {
      await transaction.$queryRaw<{ locked: boolean }[]>`
        SELECT pg_advisory_xact_lock(hashtextextended(${businessId}, 0)) IS NULL AS locked
      `;
      const previousAssessment = await transaction.riskAssessment.findFirst({
        where: { businessId },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: { decision: true },
      });

      const screeningRun = await transaction.screeningRun.create({
        data: {
          businessId,
          type: prismaRunType[type],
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

      const decisionRank: Record<RiskScoringResult['decision'], number> = {
        auto_approve: 0,
        review: 1,
        escalate: 2,
      };
      const previousDecision = previousAssessment
        ? sharedDecision[previousAssessment.decision]
        : undefined;
      const crossedThreshold =
        previousDecision === undefined ||
        decisionRank[assessment.decision] > decisionRank[previousDecision];
      const shouldOpenMonitoringCase = type !== 'monitoring' || crossedThreshold;
      let caseOpened = false;

      if (shouldOpenCase && shouldOpenMonitoringCase && assessment.decision !== 'auto_approve') {
        const activeCase = await transaction.case.findFirst({
          where: { businessId, status: { not: PrismaCaseStatus.CLOSED } },
          select: { id: true, status: true },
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
          caseOpened = true;
        } else if (type === 'monitoring' && activeCase.status === PrismaCaseStatus.RESOLVED) {
          const nextStatus =
            assessment.decision === 'escalate' ? PrismaCaseStatus.ESCALATED : PrismaCaseStatus.OPEN;
          const priority =
            assessment.decision === 'review'
              ? PrismaCasePriority.MEDIUM
              : assessment.totalScore >= 90
                ? PrismaCasePriority.CRITICAL
                : PrismaCasePriority.HIGH;
          await transaction.case.update({
            where: { id: activeCase.id },
            data: { status: nextStatus, priority, closedAt: null },
          });
          await transaction.auditEvent.create({
            data: {
              entityType: 'case',
              entityId: activeCase.id,
              ...(actorId ? { actorId } : {}),
              action: 'case.monitoring_reopened',
              before: { status: 'resolved' },
              after: { status: nextStatus.toLowerCase(), priority: priority.toLowerCase() },
            },
          });
          caseOpened = true;
        }
      }

      return {
        caseOpened,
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
