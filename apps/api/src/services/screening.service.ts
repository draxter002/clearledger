import {
  BusinessStatus as PrismaBusinessStatus,
  type ScreeningCategory as PrismaScreeningCategory,
} from '@prisma/client';
import type { ScreeningCategory } from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { evaluateRiskScore, type ScoringScreeningHit } from '../scoring/risk-scoring.js';
import { calculateNameMatchScore, MINIMUM_NAME_MATCH_SCORE } from '../scoring/name-matching.js';
import { ScreeningRepository } from '../repositories/screening.repository.js';

interface ScreeningSubject {
  name: string;
  country: string | null;
}

interface WatchlistCandidate {
  id: string;
  listName: string;
  name: string;
  normalizedName: string;
  category: PrismaScreeningCategory;
  country: string | null;
}

function findMatches(
  subjects: ScreeningSubject[],
  entries: WatchlistCandidate[],
): ScoringScreeningHit[] {
  const bestMatchByEntry = new Map<string, ScoringScreeningHit>();

  for (const subject of subjects) {
    for (const entry of entries) {
      if (entry.country && subject.country && entry.country !== subject.country) continue;

      const matchScore = calculateNameMatchScore(subject.name, entry.normalizedName);
      if (matchScore < MINIMUM_NAME_MATCH_SCORE) continue;

      const previousMatch = bestMatchByEntry.get(entry.id);
      if (!previousMatch || matchScore > previousMatch.matchScore) {
        bestMatchByEntry.set(entry.id, {
          listName: entry.listName,
          matchedName: entry.name,
          matchScore,
          category: toSharedCategory(entry.category),
        });
      }
    }
  }

  function toSharedCategory(category: PrismaScreeningCategory): ScreeningCategory {
    const categoryMap: Record<PrismaScreeningCategory, ScreeningCategory> = {
      SANCTIONS: 'sanctions',
      PEP: 'pep',
      ADVERSE_MEDIA: 'adverse_media',
    };
    return categoryMap[category];
  }

  return [...bestMatchByEntry.values()].sort(
    (left, right) =>
      right.matchScore - left.matchScore ||
      left.category.localeCompare(right.category) ||
      left.matchedName.localeCompare(right.matchedName),
  );
}

function getLatestActiveRules(rules: Awaited<ReturnType<ScreeningRepository['findActiveRules']>>) {
  const latestByName = new Map<string, (typeof rules)[number]>();
  for (const rule of rules) {
    if (!latestByName.has(rule.name)) latestByName.set(rule.name, rule);
  }

  return [...latestByName.values()].map((rule) => ({
    id: rule.id,
    name: rule.name,
    version: rule.version,
    weight: Number(rule.weight),
  }));
}

export async function screenAndAssessBusiness(
  businessId: string,
  actorId?: string,
  repository = new ScreeningRepository(),
  requestedRunType?: 'monitoring',
) {
  const [business, rules, thresholds, watchlistEntries] = await Promise.all([
    repository.findBusinessContext(businessId),
    repository.findActiveRules(),
    repository.findCurrentThresholds(),
    repository.findWatchlistEntries(),
  ]);
  if (!business) throw new AppError(404, 'business_not_found', 'Business not found');
  if (!thresholds) {
    throw new AppError(
      503,
      'risk_thresholds_unavailable',
      'Risk thresholds have not been initialized',
    );
  }

  const subjects: ScreeningSubject[] = [
    { name: business.legalName, country: business.country.trim() },
    ...business.owners.map((owner) => ({
      name: owner.name,
      country: owner.nationality?.trim() ?? null,
    })),
  ];
  const matches = findMatches(subjects, watchlistEntries);
  const configuredRules = getLatestActiveRules(rules);
  const score = evaluateRiskScore({
    business: {
      legalName: business.legalName,
      country: business.country,
      industry: business.industry,
      incorporatedOn: business.incorporatedOn,
      claimedRevenueUsd:
        business.claimedRevenueUsd === null ? null : Number(business.claimedRevenueUsd),
      website: business.website,
    },
    owners: business.owners.map((owner) => ({
      id: owner.id,
      name: owner.name,
      parentOwnerId: owner.parentOwnerId,
    })),
    screeningHits: matches,
    rules: configuredRules,
    asOf: new Date(),
    thresholds: {
      version: thresholds.version,
      autoApproveBelow: thresholds.autoApproveBelow,
      escalateAt: thresholds.escalateAt,
    },
  });
  const runType = requestedRunType ?? (business.screeningRuns.length === 0 ? 'initial' : 'manual');

  return repository.saveScreeningAndAssessment(
    business.id,
    runType,
    matches,
    score,
    actorId,
    business.status !== PrismaBusinessStatus.DRAFT &&
      business.status !== PrismaBusinessStatus.REJECTED,
  );
}
