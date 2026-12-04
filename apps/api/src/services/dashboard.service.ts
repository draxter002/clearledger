import {
  caseStatusSchema,
  riskDecisionSchema,
  type CaseStatus,
  type DashboardStats,
  type RiskDecision,
} from '@clearledger/shared';
import { DashboardRepository } from '../repositories/dashboard.repository.js';
import { classifyRiskDecision } from '../scoring/risk-scoring.js';

export async function getDashboardStats(
  repository = new DashboardRepository(),
): Promise<DashboardStats> {
  const [caseCounts, averageReview, riskCounts] = await Promise.all([
    repository.getCaseCounts(),
    repository.getAverageReviewHours(),
    repository.getLatestRiskDistribution(),
  ]);
  const casesByStatus: Record<CaseStatus, number> = {
    open: 0,
    in_review: 0,
    awaiting_information: 0,
    escalated: 0,
    resolved: 0,
    closed: 0,
  };
  for (const row of caseCounts) {
    casesByStatus[caseStatusSchema.parse(row.status)] = row.count;
  }

  const riskDistribution: Record<RiskDecision, number> = {
    auto_approve: 0,
    review: 0,
    escalate: 0,
  };
  for (const row of riskCounts) {
    riskDistribution[riskDecisionSchema.parse(row.decision)] = row.count;
  }

  return {
    queueDepth:
      casesByStatus.open +
      casesByStatus.in_review +
      casesByStatus.awaiting_information +
      casesByStatus.escalated,
    casesByStatus,
    averageReviewHours: averageReview[0]?.averageReviewHours ?? null,
    riskDistribution,
  };
}

export async function simulateThresholds(
  input: { autoApproveBelow: number; escalateAt: number },
  repository = new DashboardRepository(),
) {
  const scores = await repository.getLatestRiskScores();
  const counts = { auto_approve: 0, review: 0, escalate: 0 };
  for (const { totalScore } of scores) {
    const decision = classifyRiskDecision(totalScore, { version: 1, ...input });
    counts[decision] += 1;
  }
  return { sampleSize: scores.length, counts };
}
