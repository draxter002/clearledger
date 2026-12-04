import type {
  RiskBreakdown,
  RiskDecision,
  RiskRuleBreakdown,
  RiskThresholdSettings,
  ScreeningCategory,
} from '@clearledger/shared';

export const RISK_ENGINE_VERSION = 1;
export const AUTO_APPROVE_BELOW = 30;
export const ESCALATE_AT = 70;
export const HIGH_REVENUE_THRESHOLD_USD = 1_000_000;

const DEFAULT_THRESHOLDS: RiskThresholdSettings = {
  version: 1,
  autoApproveBelow: AUTO_APPROVE_BELOW,
  escalateAt: ESCALATE_AT,
};

export interface ScoringBusiness {
  legalName: string;
  country: string;
  industry: string;
  incorporatedOn: Date | null;
  claimedRevenueUsd: number | null;
  website: string | null;
}

export interface ScoringOwner {
  id: string;
  name: string;
  parentOwnerId: string | null;
}

export interface ScoringScreeningHit {
  listName: string;
  matchedName: string;
  matchScore: number;
  category: ScreeningCategory;
}

export interface ConfiguredRiskRule {
  id: string;
  name: string;
  version: number;
  weight: number;
}

export interface RiskScoringInput {
  business: ScoringBusiness;
  owners: ScoringOwner[];
  screeningHits: ScoringScreeningHit[];
  rules: ConfiguredRiskRule[];
  asOf: Date;
  thresholds?: RiskThresholdSettings;
}

export interface RiskScoringResult {
  totalScore: number;
  decision: RiskDecision;
  ruleVersion: number;
  thresholdVersion: number;
  breakdown: RiskBreakdown;
}

const REQUIRED_RULE_NAMES = [
  'Country risk tier',
  'Business age',
  'Industry risk',
  'Screening hits',
  'Ownership opacity',
  'Website signals',
] as const;
const REQUIRED_RULE_NAME_SET = new Set<string>(REQUIRED_RULE_NAMES);

interface RuleEvaluation {
  score: number;
  reason: string;
}

interface RiskRule {
  name: (typeof REQUIRED_RULE_NAMES)[number];
  evaluate: (input: RiskScoringInput) => RuleEvaluation;
}

function calculateBusinessAgeScore(input: RiskScoringInput): RuleEvaluation {
  const incorporatedOn = input.business.incorporatedOn;
  if (
    input.business.claimedRevenueUsd !== null &&
    (!Number.isFinite(input.business.claimedRevenueUsd) || input.business.claimedRevenueUsd < 0)
  ) {
    throw new Error('Claimed revenue must be a non-negative USD amount.');
  }
  if (!incorporatedOn) {
    const highRevenue =
      input.business.claimedRevenueUsd !== null &&
      input.business.claimedRevenueUsd >= HIGH_REVENUE_THRESHOLD_USD;
    return {
      score: 55,
      reason: highRevenue
        ? 'Incorporation date is not available; the revenue-age interaction cannot be evaluated.'
        : 'Incorporation date is not available.',
    };
  }
  if (!Number.isFinite(incorporatedOn.getTime()) || !Number.isFinite(input.asOf.getTime())) {
    throw new Error('Business incorporation date and scoring date must be valid dates.');
  }

  const ageInYears =
    input.asOf.getUTCFullYear() -
    incorporatedOn.getUTCFullYear() -
    (input.asOf <
    new Date(
      Date.UTC(
        input.asOf.getUTCFullYear(),
        incorporatedOn.getUTCMonth(),
        incorporatedOn.getUTCDate(),
      ),
    )
      ? 1
      : 0);
  const claimedRevenueUsd = input.business.claimedRevenueUsd;
  const highRevenue = claimedRevenueUsd !== null && claimedRevenueUsd >= HIGH_REVENUE_THRESHOLD_USD;
  const revenueReason =
    claimedRevenueUsd !== null && claimedRevenueUsd >= HIGH_REVENUE_THRESHOLD_USD
      ? ` Claimed revenue is $${claimedRevenueUsd.toLocaleString('en-US')} USD, meeting the $${HIGH_REVENUE_THRESHOLD_USD.toLocaleString('en-US')} high-revenue threshold.`
      : '';

  if (ageInYears < 0) {
    return { score: 90, reason: 'The incorporation date is in the future.' };
  }
  if (ageInYears < 1) {
    return {
      score: highRevenue ? 100 : 80,
      reason: `Business is less than one year old.${revenueReason}`,
    };
  }
  if (ageInYears < 2) {
    return {
      score: highRevenue ? 90 : 60,
      reason: `Business is approximately ${ageInYears} year old.${revenueReason}`,
    };
  }
  if (ageInYears < 5) {
    return { score: 30, reason: `Business is approximately ${ageInYears} years old.` };
  }
  return { score: 5, reason: `Business is approximately ${ageInYears} years old.` };
}

function evaluateCountryRisk(input: RiskScoringInput): RuleEvaluation {
  const country = input.business.country.trim().toUpperCase();
  const highRiskCountries = new Set(['KP', 'IR', 'SY', 'RU']);
  const elevatedRiskCountries = new Set(['AF', 'BY', 'CU', 'MM', 'VE']);

  if (highRiskCountries.has(country)) {
    return {
      score: 90,
      reason: `${country} is in the prototype's elevated country-risk tier.`,
    };
  }
  if (elevatedRiskCountries.has(country)) {
    return {
      score: 55,
      reason: `${country} is in the prototype's moderate country-risk tier.`,
    };
  }
  return {
    score: 10,
    reason: `${country} is in the prototype's baseline country-risk tier.`,
  };
}

function evaluateIndustryRisk(input: RiskScoringInput): RuleEvaluation {
  const industry = input.business.industry
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (/(crypto|gambling|casino|money_services|money_transmission)/.test(industry)) {
    return {
      score: 90,
      reason: `Industry "${input.business.industry}" is high risk in this prototype.`,
    };
  }
  if (/(import_export|precious_metals|arms)/.test(industry)) {
    return {
      score: 50,
      reason: `Industry "${input.business.industry}" is elevated risk in this prototype.`,
    };
  }
  return { score: 10, reason: `No elevated industry signal for "${input.business.industry}".` };
}

function evaluateScreeningHits(input: RiskScoringInput): RuleEvaluation {
  const categoryWeight: Record<ScreeningCategory, number> = {
    sanctions: 1,
    pep: 0.75,
    adverse_media: 0.5,
  };

  const strongestHit = input.screeningHits
    .map((hit) => {
      if (!Number.isFinite(hit.matchScore) || hit.matchScore < 0 || hit.matchScore > 100) {
        throw new Error('Screening match scores must be between 0 and 100.');
      }
      return { hit, score: hit.matchScore * categoryWeight[hit.category] };
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.hit.category.localeCompare(right.hit.category) ||
        left.hit.matchedName.localeCompare(right.hit.matchedName),
    )[0];

  if (!strongestHit) {
    return { score: 0, reason: 'No watchlist matches were found.' };
  }

  return {
    score: Math.round(strongestHit.score),
    reason: `Strongest match: ${strongestHit.hit.category} list "${strongestHit.hit.listName}" entry "${strongestHit.hit.matchedName}" at ${strongestHit.hit.matchScore.toFixed(2)}% similarity.`,
  };
}

function getOwnerDepth(owner: ScoringOwner, ownersById: Map<string, ScoringOwner>) {
  let current: ScoringOwner | undefined = owner;
  let depth = 1;
  const visited = new Set<string>();

  while (current?.parentOwnerId) {
    if (visited.has(current.id)) return { depth, invalidHierarchy: true };
    visited.add(current.id);

    const parent = ownersById.get(current.parentOwnerId);
    if (!parent) return { depth, invalidHierarchy: true };
    current = parent;
    depth += 1;
  }

  if (current && visited.has(current.id)) return { depth, invalidHierarchy: true };
  return { depth, invalidHierarchy: false };
}

function evaluateOwnershipOpacity(input: RiskScoringInput): RuleEvaluation {
  if (input.owners.length === 0) {
    return { score: 80, reason: 'No owners are recorded for this business.' };
  }

  const ownersById = new Map(input.owners.map((owner) => [owner.id, owner]));
  const depths = input.owners.map((owner) => getOwnerDepth(owner, ownersById));
  if (depths.some((result) => result.invalidHierarchy)) {
    return { score: 100, reason: 'Ownership records contain a broken link or a cycle.' };
  }

  const maximumDepth = Math.max(...depths.map((result) => result.depth));
  const unnamedOwners = input.owners.filter((owner) =>
    /^(?:unknown|unnamed|not provided|n\/a|anonymous)$/i.test(owner.name.trim()),
  ).length;
  if (unnamedOwners > 0) {
    return {
      score: Math.max(75, maximumDepth >= 3 ? 90 : 0),
      reason: `${unnamedOwners} owner record(s) have no usable name; deepest ownership chain has ${maximumDepth} layer(s).`,
    };
  }
  if (maximumDepth >= 4) {
    return {
      score: 95,
      reason: `Ownership structure has ${maximumDepth} layers.`,
    };
  }
  if (maximumDepth === 3) {
    return {
      score: 70,
      reason: 'Ownership structure has three layers.',
    };
  }
  if (maximumDepth === 2) {
    return {
      score: 40,
      reason: 'Ownership structure has two layers.',
    };
  }
  return {
    score: 5,
    reason: `Ownership structure has ${maximumDepth} layer(s) and all recorded owners are named.`,
  };
}

function normalizeWebsiteBrand(value: string): string[] {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (token) =>
        token.length > 1 &&
        ![
          'inc',
          'llc',
          'ltd',
          'limited',
          'company',
          'co',
          'private',
          'pvt',
          'corp',
          'corporation',
          'plc',
          'gmbh',
          'www',
          'com',
          'net',
          'org',
          'co',
          'uk',
          'io',
          'example',
          'test',
          'business',
        ].includes(token),
    );
}

function evaluateWebsiteSignals(input: RiskScoringInput): RuleEvaluation {
  if (!input.business.website) {
    return { score: 65, reason: 'No business website is recorded.' };
  }

  let hostname: string;
  try {
    const website = new URL(input.business.website);
    if (!['http:', 'https:'].includes(website.protocol)) throw new Error('Unsupported protocol');
    hostname = website.hostname.toLowerCase();
  } catch {
    return { score: 70, reason: 'The recorded website is not a valid HTTP or HTTPS URL.' };
  }

  const hostTokens = normalizeWebsiteBrand(hostname);
  if (hostTokens.length === 0) {
    return {
      score: 10,
      reason: 'A website is recorded, but its hostname is a generic placeholder.',
    };
  }

  const businessTokens = normalizeWebsiteBrand(input.business.legalName);
  const matchingTokens = hostTokens.filter((token) => businessTokens.includes(token));
  if (matchingTokens.length === 0) {
    return {
      score: 55,
      reason: 'The website hostname does not share a name token with the business.',
    };
  }
  return {
    score: 5,
    reason: `Website hostname matches business name token "${matchingTokens[0]}".`,
  };
}

const RULES: RiskRule[] = [
  { name: 'Country risk tier', evaluate: evaluateCountryRisk },
  { name: 'Business age', evaluate: calculateBusinessAgeScore },
  { name: 'Industry risk', evaluate: evaluateIndustryRisk },
  { name: 'Screening hits', evaluate: evaluateScreeningHits },
  { name: 'Ownership opacity', evaluate: evaluateOwnershipOpacity },
  { name: 'Website signals', evaluate: evaluateWebsiteSignals },
];

function validateRules(rules: ConfiguredRiskRule[]): Map<string, ConfiguredRiskRule> {
  const activeByName = new Map<string, ConfiguredRiskRule>();
  for (const rule of rules) {
    if (activeByName.has(rule.name)) {
      throw new Error(`More than one active version of risk rule "${rule.name}" was supplied.`);
    }
    if (
      !Number.isInteger(rule.version) ||
      rule.version < 1 ||
      !Number.isFinite(rule.weight) ||
      rule.weight <= 0
    ) {
      throw new Error(`Risk rule "${rule.name}" has an invalid version or weight.`);
    }
    activeByName.set(rule.name, rule);
  }

  const missingRules = REQUIRED_RULE_NAMES.filter((name) => !activeByName.has(name));
  const unknownRules = [...activeByName.keys()].filter((name) => !REQUIRED_RULE_NAME_SET.has(name));
  if (missingRules.length > 0 || unknownRules.length > 0) {
    throw new Error(
      `The active risk rule set is invalid. Missing: ${missingRules.join(', ') || 'none'}; unknown: ${unknownRules.join(', ') || 'none'}.`,
    );
  }

  const totalWeight = [...activeByName.values()].reduce((total, rule) => total + rule.weight, 0);
  if (Math.abs(totalWeight - 100) > 0.001) {
    throw new Error(`Active risk rule weights must sum to 100; received ${totalWeight}.`);
  }

  return activeByName;
}

export function evaluateRiskScore(input: RiskScoringInput): RiskScoringResult {
  const rulesByName = validateRules(input.rules);
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;
  const breakdownRules: RiskRuleBreakdown[] = RULES.map(({ name, evaluate }) => {
    const configuredRule = rulesByName.get(name);
    if (!configuredRule) throw new Error(`Missing active risk rule "${name}".`);

    const evaluation = evaluate(input);
    if (!Number.isInteger(evaluation.score) || evaluation.score < 0 || evaluation.score > 100) {
      throw new Error(`Risk rule "${name}" returned a score outside 0-100.`);
    }

    return {
      id: configuredRule.id,
      name,
      version: configuredRule.version,
      weight: configuredRule.weight,
      score: evaluation.score,
      contribution: Math.round(evaluation.score * configuredRule.weight) / 100,
      reason: evaluation.reason,
    };
  });

  const weightedTotal = breakdownRules.reduce(
    (total, rule) => total + (rule.score * rule.weight) / 100,
    0,
  );
  const totalScore = Math.max(0, Math.min(100, Math.round(weightedTotal)));
  const decision = classifyRiskDecision(totalScore, thresholds);

  return {
    totalScore,
    decision,
    ruleVersion: Math.max(...breakdownRules.map((rule) => rule.version)),
    thresholdVersion: thresholds.version,
    breakdown: {
      engineVersion: RISK_ENGINE_VERSION,
      thresholds,
      rules: breakdownRules,
    },
  };
}

export function classifyRiskDecision(
  totalScore: number,
  thresholds: RiskThresholdSettings = DEFAULT_THRESHOLDS,
): RiskDecision {
  if (!Number.isInteger(totalScore) || totalScore < 0 || totalScore > 100) {
    throw new Error('Total risk score must be an integer between 0 and 100.');
  }
  if (
    !Number.isInteger(thresholds.version) ||
    thresholds.version < 1 ||
    !Number.isInteger(thresholds.autoApproveBelow) ||
    thresholds.autoApproveBelow < 0 ||
    thresholds.autoApproveBelow > 99 ||
    !Number.isInteger(thresholds.escalateAt) ||
    thresholds.escalateAt < 1 ||
    thresholds.escalateAt > 100 ||
    thresholds.autoApproveBelow >= thresholds.escalateAt
  ) {
    throw new Error('Risk decision thresholds are invalid.');
  }
  if (totalScore < thresholds.autoApproveBelow) return 'auto_approve';
  if (totalScore >= thresholds.escalateAt) return 'escalate';
  return 'review';
}
