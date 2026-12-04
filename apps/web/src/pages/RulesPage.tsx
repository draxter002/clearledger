import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RiskRule } from '@clearledger/shared';
import {
  getRiskRules,
  simulateThresholds,
  updateRiskRuleWeight,
  updateRiskThresholds,
} from '../api/phase6.js';
import styles from './RulesPage.module.css';

const rulesQueryKey = ['risk-rules'];

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function RuleWeightEditor({
  rule,
  onSave,
  isSaving,
}: {
  rule: RiskRule;
  onSave: (ruleId: string, weight: number) => void;
  isSaving: boolean;
}) {
  const [weight, setWeight] = useState(String(rule.weight));

  return (
    <form
      className={styles.ruleRow}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(rule.id, Number(weight));
      }}
    >
      <div className={styles.ruleInfo}>
        <strong>{rule.name}</strong>
        <span>Version {rule.version}</span>
      </div>
      <label className={styles.weightField} htmlFor={`weight-${rule.id}`}>
        Weight
        <div className={styles.weightInput}>
          <input
            id={`weight-${rule.id}`}
            max="99.995"
            min="0.001"
            onChange={(event) => setWeight(event.target.value)}
            required
            step="0.001"
            type="number"
            value={weight}
          />
          <span>%</span>
        </div>
      </label>
      <button className={styles.secondaryButton} disabled={isSaving} type="submit">
        {isSaving ? 'Saving…' : 'Save weight'}
      </button>
    </form>
  );
}

export function RulesPage() {
  const queryClient = useQueryClient();
  const [thresholdDraft, setThresholdDraft] = useState({
    autoApproveBelow: 30,
    escalateAt: 70,
  });
  const [simulationDraft, setSimulationDraft] = useState(thresholdDraft);
  const [debouncedSimulation, setDebouncedSimulation] = useState(thresholdDraft);
  const query = useQuery({
    queryKey: rulesQueryKey,
    queryFn: getRiskRules,
  });

  useEffect(() => {
    if (query.data) {
      const current = {
        autoApproveBelow: query.data.thresholds.autoApproveBelow,
        escalateAt: query.data.thresholds.escalateAt,
      };
      setThresholdDraft(current);
      setSimulationDraft(current);
      setDebouncedSimulation(current);
    }
  }, [query.data]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSimulation(simulationDraft), 300);
    return () => window.clearTimeout(timer);
  }, [simulationDraft]);

  const simulationQuery = useQuery({
    queryKey: ['risk-simulation', debouncedSimulation],
    queryFn: () => simulateThresholds(debouncedSimulation),
    enabled: debouncedSimulation.autoApproveBelow < debouncedSimulation.escalateAt,
  });
  const weightMutation = useMutation({
    mutationFn: ({ ruleId, weight }: { ruleId: string; weight: number }) =>
      updateRiskRuleWeight(ruleId, weight),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: rulesQueryKey });
    },
  });
  const thresholdMutation = useMutation({
    mutationFn: () => updateRiskThresholds(thresholdDraft),
    onSuccess: async (thresholds) => {
      queryClient.setQueryData(
        rulesQueryKey,
        (current: Awaited<ReturnType<typeof getRiskRules>> | undefined) =>
          current ? { ...current, thresholds } : current,
      );
      await queryClient.invalidateQueries({ queryKey: rulesQueryKey });
    },
  });
  const thresholdsAreOrdered = thresholdDraft.autoApproveBelow < thresholdDraft.escalateAt;
  const simulationThresholdsAreOrdered =
    simulationDraft.autoApproveBelow < simulationDraft.escalateAt;

  return (
    <section className={styles.page} aria-labelledby="rules-title">
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Admin settings</p>
          <h2 id="rules-title">Risk rules & simulator</h2>
          <p>Adjust decision cutoffs, preview impact, and maintain explainable rule weights.</p>
        </div>
      </header>
      {query.isPending && (
        <p className={styles.notice} role="status">
          Loading risk settings…
        </p>
      )}
      {query.isError && (
        <div className={styles.error} role="alert">
          <p>Risk settings could not be loaded. {getErrorMessage(query.error)}</p>
          <button
            className={styles.secondaryButton}
            onClick={() => void query.refetch()}
            type="button"
          >
            Try again
          </button>
        </div>
      )}
      {query.data && (
        <>
          <div className={styles.settingsGrid}>
            <section className={styles.panel} aria-labelledby="thresholds-title">
              <div className={styles.panelHeading}>
                <div>
                  <p className={styles.eyebrow}>Decision policy</p>
                  <h3 id="thresholds-title">Thresholds</h3>
                </div>
                <span className={styles.versionBadge}>Version {query.data.thresholds.version}</span>
              </div>
              <p className={styles.panelDescription}>
                Scores below the first threshold are auto-approved; scores at or above the second
                are escalated.
              </p>
              <form
                className={styles.thresholdForm}
                onSubmit={(event) => {
                  event.preventDefault();
                  thresholdMutation.mutate();
                }}
              >
                <label htmlFor="auto-approve-threshold">
                  Auto-approve below
                  <input
                    id="auto-approve-threshold"
                    max="99"
                    min="0"
                    onChange={(event) =>
                      setThresholdDraft((current) => ({
                        ...current,
                        autoApproveBelow: Number(event.target.value),
                      }))
                    }
                    required
                    type="number"
                    value={thresholdDraft.autoApproveBelow}
                  />
                </label>
                <label htmlFor="escalate-threshold">
                  Escalate at
                  <input
                    id="escalate-threshold"
                    max="100"
                    min="1"
                    onChange={(event) =>
                      setThresholdDraft((current) => ({
                        ...current,
                        escalateAt: Number(event.target.value),
                      }))
                    }
                    required
                    type="number"
                    value={thresholdDraft.escalateAt}
                  />
                </label>
                {!thresholdsAreOrdered && (
                  <p className={styles.errorText} role="alert">
                    The escalation threshold must be higher than the auto-approval threshold.
                  </p>
                )}
                {thresholdMutation.isError && (
                  <p className={styles.errorText} role="alert">
                    Thresholds could not be saved. {getErrorMessage(thresholdMutation.error)}
                  </p>
                )}
                {thresholdMutation.isSuccess && (
                  <p className={styles.successText} role="status">
                    Threshold version saved.
                  </p>
                )}
                <button
                  className={styles.primaryButton}
                  disabled={!thresholdsAreOrdered || thresholdMutation.isPending}
                  type="submit"
                >
                  {thresholdMutation.isPending ? 'Saving…' : 'Save thresholds'}
                </button>
              </form>
            </section>

            <section className={styles.panel} aria-labelledby="simulator-title">
              <div className={styles.panelHeading}>
                <div>
                  <p className={styles.eyebrow}>What-if analysis</p>
                  <h3 id="simulator-title">Threshold simulator</h3>
                </div>
              </div>
              <p className={styles.panelDescription}>
                Preview how the latest assessment for each business would be classified.
              </p>
              <div className={styles.simulatorInputs}>
                <label htmlFor="sim-auto-approve">
                  Auto-approve below
                  <input
                    id="sim-auto-approve"
                    max="99"
                    min="0"
                    onChange={(event) =>
                      setSimulationDraft((current) => ({
                        ...current,
                        autoApproveBelow: Number(event.target.value),
                      }))
                    }
                    type="number"
                    value={simulationDraft.autoApproveBelow}
                  />
                </label>
                <label htmlFor="sim-escalate">
                  Escalate at
                  <input
                    id="sim-escalate"
                    max="100"
                    min="1"
                    onChange={(event) =>
                      setSimulationDraft((current) => ({
                        ...current,
                        escalateAt: Number(event.target.value),
                      }))
                    }
                    type="number"
                    value={simulationDraft.escalateAt}
                  />
                </label>
              </div>
              {!simulationThresholdsAreOrdered ? (
                <p className={styles.errorText} role="alert">
                  Choose an escalation threshold above the auto-approval threshold.
                </p>
              ) : simulationQuery.isPending ? (
                <p className={styles.notice} role="status">
                  Calculating projected decisions…
                </p>
              ) : simulationQuery.isError ? (
                <div className={styles.error} role="alert">
                  <p>
                    Simulation could not be calculated. {getErrorMessage(simulationQuery.error)}
                  </p>
                  <button
                    className={styles.secondaryButton}
                    onClick={() => void simulationQuery.refetch()}
                    type="button"
                  >
                    Try again
                  </button>
                </div>
              ) : simulationQuery.data ? (
                <>
                  <p className={styles.sampleNote}>
                    Projection based on {simulationQuery.data.sampleSize} latest assessments.
                  </p>
                  <div className={styles.simulationCounts} aria-live="polite">
                    <div>
                      <span>Auto-approved</span>
                      <strong>{simulationQuery.data.counts.auto_approve}</strong>
                    </div>
                    <div>
                      <span>Review</span>
                      <strong>{simulationQuery.data.counts.review}</strong>
                    </div>
                    <div>
                      <span>Escalated</span>
                      <strong>{simulationQuery.data.counts.escalate}</strong>
                    </div>
                  </div>
                </>
              ) : null}
            </section>
          </div>

          <section className={styles.panel} aria-labelledby="weights-title">
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>Explainable scoring</p>
                <h3 id="weights-title">Rule weights</h3>
              </div>
              <span className={styles.totalWeight}>Total: 100%</span>
            </div>
            <p className={styles.panelDescription}>
              Changing one weight proportionally adjusts the other active rules. Each save creates a
              new rule version and an audit entry.
            </p>
            {weightMutation.isError && (
              <p className={styles.errorText} role="alert">
                Rule weights could not be saved. {getErrorMessage(weightMutation.error)}
              </p>
            )}
            {weightMutation.isSuccess && (
              <p className={styles.successText} role="status">
                Rule weights and new versions saved.
              </p>
            )}
            <div className={styles.ruleList}>
              {query.data.rules.map((rule) => (
                <RuleWeightEditor
                  isSaving={weightMutation.isPending}
                  key={rule.id}
                  onSave={(ruleId, weight) => weightMutation.mutate({ ruleId, weight })}
                  rule={rule}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </section>
  );
}
