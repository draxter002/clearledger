import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AuditListQuery } from '@clearledger/shared';
import { listAuditEvents } from '../api/cases.js';
import { getAuditExportUrl } from '../api/phase7.js';
import { AuditEventList } from '../components/AuditEventList.js';
import styles from './AuditPage.module.css';

const pageSize = 25;

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

export function AuditPage() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState<AuditListQuery['entityType'] | ''>('');
  const [actionInput, setActionInput] = useState('');
  const [action, setAction] = useState('');
  const query = useQuery({
    queryKey: ['audit', page, entityType, action],
    queryFn: () =>
      listAuditEvents({
        page,
        pageSize,
        ...(entityType ? { entityType } : {}),
        ...(action ? { action } : {}),
      }),
  });

  return (
    <section className={styles.page} aria-labelledby="audit-title">
      <header className={styles.heading}>
        <p className={styles.eyebrow}>Compliance oversight</p>
        <h2 id="audit-title">Audit log</h2>
        <p>Immutable history of business, case, and risk-setting changes.</p>
      </header>

      <form
        className={styles.filters}
        onSubmit={(event) => {
          event.preventDefault();
          setAction(actionInput.trim());
          setPage(1);
        }}
      >
        <label htmlFor="audit-entity">
          Record type
          <select
            id="audit-entity"
            onChange={(event) => {
              setEntityType(event.target.value as AuditListQuery['entityType'] | '');
              setPage(1);
            }}
            value={entityType}
          >
            <option value="">All records</option>
            <option value="business">Businesses</option>
            <option value="case">Cases</option>
            <option value="risk_rule">Risk rules</option>
            <option value="risk_threshold">Risk thresholds</option>
          </select>
        </label>
        <label htmlFor="audit-action">
          Action contains
          <input
            id="audit-action"
            onChange={(event) => setActionInput(event.target.value)}
            placeholder="e.g. status_changed"
            value={actionInput}
          />
        </label>
        <button className={styles.applyButton} type="submit">
          Apply filters
        </button>
        <a
          className={styles.applyButton}
          href={getAuditExportUrl({
            ...(entityType ? { entityType } : {}),
            ...(action ? { action } : {}),
          })}
        >
          Download CSV
        </a>
      </form>

      {query.isPending && (
        <p className={styles.notice} role="status">
          Loading audit events…
        </p>
      )}
      {query.isError && (
        <div className={styles.error} role="alert">
          <p>Audit events could not be loaded. {getErrorMessage(query.error)}</p>
          <button className={styles.applyButton} onClick={() => void query.refetch()} type="button">
            Try again
          </button>
        </div>
      )}
      {query.data && (
        <>
          <div className={styles.resultInfo}>
            <span>{query.data.pagination.total} events</span>
            <span>
              Page {query.data.pagination.page} of {Math.max(1, query.data.pagination.totalPages)}
            </span>
          </div>
          <AuditEventList events={query.data.events} />
          <nav className={styles.pagination} aria-label="Audit log pages">
            <button
              className={styles.applyButton}
              disabled={!query.data.pagination.hasPreviousPage}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              type="button"
            >
              Previous
            </button>
            <span>
              Page {query.data.pagination.page} of {Math.max(1, query.data.pagination.totalPages)}
            </span>
            <button
              className={styles.applyButton}
              disabled={!query.data.pagination.hasNextPage}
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
