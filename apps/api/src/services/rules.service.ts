import {
  riskRuleUpdateInputSchema,
  riskThresholdInputSchema,
  type RiskRule,
  type RiskRulesResponse,
  type RiskThresholdInput,
  type RiskThresholdSettings,
} from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { RulesRepository, type ActiveRuleSnapshot } from '../repositories/rules.repository.js';

const RULE_WEIGHT_UNITS = 100_000;

function serializeRule(rule: {
  id: string;
  name: string;
  weight: { toString(): string } | number;
  version: number;
}): RiskRule {
  return {
    id: rule.id,
    name: rule.name,
    weight: Number(rule.weight),
    version: rule.version,
  };
}

function serializeThresholds(thresholds: {
  version: number;
  autoApproveBelow: number;
  escalateAt: number;
}): RiskThresholdSettings {
  return {
    version: thresholds.version,
    autoApproveBelow: thresholds.autoApproveBelow,
    escalateAt: thresholds.escalateAt,
  };
}

function getRuleSnapshots(
  rules: Awaited<ReturnType<RulesRepository['findActiveRules']>>,
): ActiveRuleSnapshot[] {
  return rules.map((rule) => ({
    id: rule.id,
    name: rule.name,
    version: rule.version,
    weight: Number(rule.weight),
  }));
}

export function rebalanceRuleWeights(
  rules: ActiveRuleSnapshot[],
  changedRuleId: string,
  requestedWeight: number,
): Map<string, number> {
  const selectedRule = rules.find((rule) => rule.id === changedRuleId);
  if (!selectedRule) throw new AppError(404, 'risk_rule_not_found', 'Risk rule not found');
  if (rules.length < 2)
    throw new Error('At least two active rules are required to rebalance weights.');

  const currentUnits = rules.map((rule) => Math.round(rule.weight * 1000));
  if (currentUnits.reduce((total, units) => total + units, 0) !== RULE_WEIGHT_UNITS) {
    throw new AppError(503, 'risk_rules_invalid', 'Active risk rule weights do not sum to 100');
  }

  const requestedUnits = Math.round(requestedWeight * 1000);
  const remainingUnits = RULE_WEIGHT_UNITS - requestedUnits;
  const otherRules = rules
    .map((rule, index) => ({ rule, units: currentUnits[index]! }))
    .filter(({ rule }) => rule.id !== changedRuleId);
  const otherWeightTotal = otherRules.reduce((total, rule) => total + rule.units, 0);
  const allocations = otherRules.map(({ rule, units }) => {
    const exactUnits = (units * remainingUnits) / otherWeightTotal;
    const floorUnits = Math.floor(exactUnits);
    return { name: rule.name, units: floorUnits, remainder: exactUnits - floorUnits };
  });
  let unallocatedUnits =
    remainingUnits - allocations.reduce((total, item) => total + item.units, 0);
  const remainderOrder = [...allocations].sort(
    (left, right) => right.remainder - left.remainder || left.name.localeCompare(right.name),
  );
  for (const allocation of remainderOrder) {
    if (unallocatedUnits === 0) break;
    const target = allocations.find((item) => item.name === allocation.name);
    if (target) {
      target.units += 1;
      unallocatedUnits -= 1;
    }
  }
  if (allocations.some((item) => item.units < 1)) {
    throw new AppError(
      400,
      'risk_rule_weight_too_small',
      'This weight would leave another active rule without a positive weight',
    );
  }

  const result = new Map(allocations.map((item) => [item.name, item.units / 1000]));
  result.set(selectedRule.name, requestedUnits / 1000);
  return result;
}

export async function listRiskRules(
  repository = new RulesRepository(),
): Promise<RiskRulesResponse> {
  const [rules, thresholds] = await Promise.all([
    repository.findActiveRules(),
    repository.findCurrentThresholds(),
  ]);
  if (!thresholds) {
    throw new AppError(
      503,
      'risk_thresholds_unavailable',
      'Risk thresholds have not been initialized',
    );
  }
  return {
    rules: rules.map(serializeRule),
    thresholds: serializeThresholds(thresholds),
  };
}

export async function updateRiskRuleWeight(
  ruleId: string,
  weight: number,
  actorId: string,
  repository = new RulesRepository(),
): Promise<RiskRule[]> {
  const input = riskRuleUpdateInputSchema.parse({ weight });
  const rules = await repository.findActiveRules();
  const snapshots = getRuleSnapshots(rules);
  const weights = rebalanceRuleWeights(snapshots, ruleId, input.weight);
  const updated = await repository.replaceActiveRules(snapshots, weights, actorId);
  if (!updated) {
    throw new AppError(
      409,
      'risk_rules_changed',
      'Risk rules changed while you were editing them; reload and retry',
    );
  }
  return updated.map(serializeRule);
}

export async function updateRiskThresholds(
  input: RiskThresholdInput,
  actorId: string,
  repository = new RulesRepository(),
): Promise<RiskThresholdSettings> {
  const parsedInput = riskThresholdInputSchema.parse(input);
  const current = await repository.findCurrentThresholds();
  if (!current) {
    throw new AppError(
      503,
      'risk_thresholds_unavailable',
      'Risk thresholds have not been initialized',
    );
  }
  const updated = await repository.updateThresholds(current.version, parsedInput, actorId);
  if (!updated) {
    throw new AppError(
      409,
      'risk_thresholds_changed',
      'Risk thresholds changed while you were editing them; reload and retry',
    );
  }
  return serializeThresholds(updated);
}
