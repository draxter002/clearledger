import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CasePriority, CaseStatus } from '@clearledger/shared';
import { listCases } from '../api/cases.js';
import styles from './CasesPage.module.css';

const pageSize = 20;

const statusLabels: Record<CaseStatus, string> = {
  open: 'Open',
  in_review: 'In review',
  awaiting_information: 'Awaiting information',
  escalated: 'Escalated',
  resolved: 'Resolved',
  closed: 'Closed',
};

const priorityLabels: Record<CasePriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

function formatDate(value: string | null): string {
  if (!value) return 'Not set';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

export function CasesPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<CaseStatus | ''>('');
  const [priority, setPriority] = useState<CasePriority | ''>('');
  const [assignee, setAssignee] = useState<'all' | 'mine' | 'unassigned'>('all');
  const [sort, setSort] = useState<'openedAt' | 'slaDueAt' | 'priority' | 'status'>('openedAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const casesQuery = useQuery({
    queryKey: ['cases', page, status, priority, assignee, sort, order, debouncedSearch],
    queryFn: () =>
      listCases({
        page,
        pageSize,
        sort,
        order,
        ...(status ? { status } : {}),
        ...(priority ? { priority } : {}),
        ...(assignee !== 'all' ? { assignee } : {}),
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      }),
  });

  function resetPage(): void {
    setPage(1);
  }

  return (
    <section className={styles.page} aria-labelledby="cases-title">
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Case management</p>
          <h2 id="cases-title">Case queue</h2>
          <p>Prioritize reviews, track SLA dates, and move cases through resolution.</p>
        </div>
      </header>

      <form className={styles.filters} onSubmit={(event) => event.preventDefault()}>
        <label className={styles.searchField} htmlFor="case-search">
          Business
          <input
            id="case-search"
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
            placeholder="Search business name"
            value={search}
          />
        </label>
        <label htmlFor="case-status">
          Status
          <select
            id="case-status"
            onChange={(event) => {
              setStatus(event.target.value as CaseStatus | '');
              resetPage();
            }}
            value={status}
          >
            <option value="">All statuses</option>
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="case-priority">
          Priority
          <select
            id="case-priority"
            onChange={(event) => {
              setPriority(event.target.value as CasePriority | '');
              resetPage();
            }}
            value={priority}
          >
            <option value="">All priorities</option>
            {Object.entries(priorityLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="case-assignee">
          Assignment
          <select
            id="case-assignee"
            onChange={(event) => {
              setAssignee(event.target.value as 'all' | 'mine' | 'unassigned');
              resetPage();
            }}
            value={assignee}
          >
            <option value="all">Everyone</option>
            <option value="mine">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
          </select>
        </label>
        <label htmlFor="case-sort">
          Sort by
          <select
            id="case-sort"
            onChange={(event) => {
              setSort(event.target.value as typeof sort);
              resetPage();
            }}
            value={sort}
          >
            <option value="openedAt">Opened date</option>
            <option value="slaDueAt">SLA due date</option>
            <option value="priority">Priority</option>
            <option value="status">Status</option>
          </select>
        </label>
        <label htmlFor="case-sort-order">
          Order
          <select
            id="case-sort-order"
            onChange={(event) => {
              setOrder(event.target.value as 'asc' | 'desc');
              resetPage();
            }}
            value={order}
          >
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
          </select>
        </label>
      </form>

      {casesQuery.isPending && (
        <p className={styles.notice} role="status">
          Loading cases…
        </p>
      )}
      {casesQuery.isError && (
        <div className={styles.error} role="alert">
          <p>Cases could not be loaded. {getErrorMessage(casesQuery.error)}</p>
          <button
            className={styles.secondaryButton}
            onClick={() => void casesQuery.refetch()}
            type="button"
          >
            Try again
          </button>
        </div>
      )}
      {casesQuery.data && casesQuery.data.cases.length === 0 && (
        <div className={styles.emptyState}>
          <h3>No matching cases</h3>
          <p>Adjust the filters, or screen a submitted business to open a review case.</p>
        </div>
      )}
      {casesQuery.data && casesQuery.data.cases.length > 0 && (
        <>
          <ul className={styles.caseList}>
            {casesQuery.data.cases.map((caseItem) => (
              <li className={styles.caseCard} key={caseItem.id}>
                <div className={styles.caseMain}>
                  <a className={styles.caseLink} href={`/cases/${encodeURIComponent(caseItem.id)}`}>
                    {caseItem.businessName}
                  </a>
                  <span className={styles.caseSubline}>
                    {caseItem.country} · Opened {formatDate(caseItem.openedAt)}
                  </span>
                </div>
                <div className={styles.caseMetric}>
                  <span className={styles.metricLabel}>Risk</span>
                  <strong>{caseItem.riskScore === null ? '—' : `${caseItem.riskScore}/100`}</strong>
                </div>
                <div className={styles.caseMetric}>
                  <span className={styles.metricLabel}>Priority</span>
                  <span className={styles.priority} data-priority={caseItem.priority}>
                    {priorityLabels[caseItem.priority]}
                  </span>
                </div>
                <div className={styles.caseMetric}>
                  <span className={styles.metricLabel}>Status</span>
                  <span className={styles.status} data-status={caseItem.status}>
                    {statusLabels[caseItem.status]}
                  </span>
                </div>
                <div className={styles.caseMetric}>
                  <span className={styles.metricLabel}>SLA due</span>
                  <span>{formatDate(caseItem.slaDueAt)}</span>
                </div>
                <div className={styles.caseMetric}>
                  <span className={styles.metricLabel}>Assignee</span>
                  <span>{caseItem.assignee?.email ?? 'Unassigned'}</span>
                </div>
              </li>
            ))}
          </ul>
          <nav className={styles.pagination} aria-label="Case queue pages">
            <button
              className={styles.secondaryButton}
              disabled={!casesQuery.data.pagination.hasPreviousPage}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              type="button"
            >
              Previous
            </button>
            <span>
              Page {casesQuery.data.pagination.page} of{' '}
              {Math.max(1, casesQuery.data.pagination.totalPages)}
              {' · '}
              {casesQuery.data.pagination.total} cases
            </span>
            <button
              className={styles.secondaryButton}
              disabled={!casesQuery.data.pagination.hasNextPage}
              onClick={() => setPage((current) => current + 1)}
              type="button"
            >
              Next
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
