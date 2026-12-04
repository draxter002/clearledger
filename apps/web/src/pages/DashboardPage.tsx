import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getMonitoringRuns } from '../api/phase7.js';
import { getDashboardStats } from '../api/phase6.js';
import styles from './DashboardPage.module.css';

const DashboardCharts = lazy(() =>
  import('./DashboardCharts.js').then((module) => ({ default: module.DashboardCharts })),
);

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function formatHours(hours: number | null): string {
  if (hours === null) return '—';
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  return `${hours.toFixed(1)} hr`;
}

function MonitoringSummary() {
  const query = useQuery({
    queryKey: ['monitoring', 'runs'],
    queryFn: getMonitoringRuns,
  });
  const latestRun = query.data?.runs[0];

  return (
    <section className={styles.monitoringPanel} aria-labelledby="monitoring-title">
      <div>
        <p className={styles.eyebrow}>Automated screening</p>
        <h3 id="monitoring-title">Nightly monitoring</h3>
      </div>
      {query.isPending && (
        <p className={styles.notice} role="status">
          Loading monitoring status…
        </p>
      )}
      {query.isError && (
        <p className={styles.monitoringError} role="alert">
          Monitoring status could not be loaded. {getErrorMessage(query.error)}
        </p>
      )}
      {query.data && !latestRun && (
        <p className={styles.notice}>
          No monitoring run recorded yet. Runs are scheduled daily at 02:00 UTC.
        </p>
      )}
      {latestRun && (
        <>
          <p className={styles.monitoringStatus} data-status={latestRun.status}>
            Latest run: {latestRun.status.replaceAll('_', ' ')} ·{' '}
            {new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
              new Date(latestRun.startedAt),
            )}
          </p>
          <div className={styles.monitoringMetrics}>
            <span>{latestRun.businessesScanned} businesses scanned</span>
            <span>{latestRun.assessmentsCreated} assessments saved</span>
            <span>{latestRun.casesOpened} cases opened</span>
            {latestRun.failedBusinesses > 0 && (
              <span className={styles.monitoringError}>
                {latestRun.failedBusinesses} businesses failed; check API logs.
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function DashboardPage() {
  const query = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: getDashboardStats,
  });

  return (
    <section className={styles.page} aria-labelledby="dashboard-title">
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Operations snapshot</p>
          <h2 id="dashboard-title">Overview</h2>
          <p>Queue health, review throughput, and the latest business risk assessments.</p>
        </div>
      </header>
      {query.isPending && (
        <p className={styles.notice} role="status">
          Loading dashboard metrics…
        </p>
      )}
      {query.isError && (
        <div className={styles.error} role="alert">
          <p>Dashboard metrics could not be loaded. {getErrorMessage(query.error)}</p>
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
          <div className={styles.metrics}>
            <article className={styles.metricCard}>
              <span className={styles.metricLabel}>Active queue</span>
              <strong>{query.data.queueDepth}</strong>
              <span className={styles.metricNote}>Cases awaiting a decision</span>
            </article>
            <article className={styles.metricCard}>
              <span className={styles.metricLabel}>Average time to close</span>
              <strong>{formatHours(query.data.averageReviewHours)}</strong>
              <span className={styles.metricNote}>Across cases with a close time</span>
            </article>
            <article className={styles.metricCard}>
              <span className={styles.metricLabel}>Escalated assessments</span>
              <strong>{query.data.riskDistribution.escalate}</strong>
              <span className={styles.metricNote}>Latest score for each business</span>
            </article>
          </div>
          <Suspense
            fallback={
              <p className={styles.notice} role="status">
                Loading dashboard charts…
              </p>
            }
          >
            <DashboardCharts stats={query.data} />
          </Suspense>
        </>
      )}
      <MonitoringSummary />
    </section>
  );
}
