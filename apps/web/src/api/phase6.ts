import {
  dashboardStatsSchema,
  ownershipGraphResponseSchema,
  riskRuleListResponseSchema,
  riskRuleUpdateInputSchema,
  riskRulesResponseSchema,
  riskSimulationResponseSchema,
  riskThresholdInputSchema,
  riskThresholdSettingsSchema,
} from '@clearledger/shared';
import type { RiskThresholdInput } from '@clearledger/shared';
import { requestApi } from './auth.js';

export async function getDashboardStats() {
  return dashboardStatsSchema.parse(await requestApi('/api/dashboard/stats'));
}

export async function getRiskRules() {
  return riskRulesResponseSchema.parse(await requestApi('/api/rules'));
}

export async function updateRiskRuleWeight(ruleId: string, weight: number) {
  const input = riskRuleUpdateInputSchema.parse({ weight });
  const response = await requestApi(`/api/rules/${encodeURIComponent(ruleId)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return riskRuleListResponseSchema.parse(response).rules;
}

export async function updateRiskThresholds(input: RiskThresholdInput) {
  const parsedInput = riskThresholdInputSchema.parse(input);
  return riskThresholdSettingsSchema.parse(
    await requestApi('/api/rules/thresholds', {
      method: 'PUT',
      body: JSON.stringify(parsedInput),
    }),
  );
}

export async function simulateThresholds(input: RiskThresholdInput) {
  const parsedInput = riskThresholdInputSchema.parse(input);
  return riskSimulationResponseSchema.parse(
    await requestApi('/api/simulate', {
      method: 'POST',
      body: JSON.stringify(parsedInput),
    }),
  );
}

export async function getOwnershipGraph(businessId: string) {
  return ownershipGraphResponseSchema.parse(
    await requestApi(`/api/businesses/${encodeURIComponent(businessId)}/ownership-graph`),
  );
}
