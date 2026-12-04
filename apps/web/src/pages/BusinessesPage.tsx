import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { BusinessStatus } from '@clearledger/shared';
import { listBusinesses } from '../api/businesses.js';
import { navigateTo } from '../router.js';
import styles from './BusinessesPage.module.css';

const pageSize = 20;

const statusLabels: Record<BusinessStatus, string> = {
  draft: 'Draft',
  pending: 'Pending review',
  active: 'Active',
  rejected: 'Rejected',
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
}

export function BusinessesPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<BusinessStatus | ''>('');
  const query = useQuery({
    queryKey: ['businesses', page, status],
    queryFn: () =>
      listBusinesses({
        page,
        pageSize,
        ...(status ? { status } : {}),
      }),
  });

  return (
    <section className={styles.page} aria-labelledby="businesses-title">
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Business onboarding</p>
          <h2 id="businesses-title">Businesses</h2>
          <p>Start onboarding a business or resume a saved draft.</p>
        </div>
        <button
          className={styles.primaryButton}
          onClick={() => navigateTo('/businesses/new')}
          type="button"
        >
          Start onboarding
        </button>
      </header>

      <div className={styles.toolbar}>
        <label htmlFor="business-status">Filter by status</label>
        <select
          id="business-status"
          onChange={(event) => {
            setStatus(event.target.value as BusinessStatus | '');
            setPage(1);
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
      </div>

      {query.isPending && (
        <p className={styles.notice} role="status">
          Loading businesses…
        </p>
      )}
      {query.isError && (
        <div className={styles.error} role="alert">
          <p>Businesses could not be loaded. {query.error.message}</p>
          <button
            className={styles.secondaryButton}
            onClick={() => void query.refetch()}
            type="button"
          >
            Try again
          </button>
        </div>
      )}
      {query.data && query.data.businesses.length === 0 && (
        <div className={styles.emptyState}>
          <h3>No businesses found</h3>
          <p>Start onboarding to create the first business profile.</p>
        </div>
      )}
      {query.data && query.data.businesses.length > 0 && (
        <>
          <ul className={styles.mobileBusinessList} aria-label="Business records">
            {query.data.businesses.map((business) => (
              <li key={business.id}>
                <article
                  aria-labelledby={`business-${business.id}`}
                  className={styles.businessCard}
                >
                  <h3 id={`business-${business.id}`}>
                    {business.status === 'draft' ? (
                      <a href={`/businesses/${encodeURIComponent(business.id)}`}>
                        {business.legalName}
                      </a>
                    ) : (
                      business.legalName
                    )}
                  </h3>
                  <dl>
                    <div>
                      <dt>Country</dt>
                      <dd>{business.country}</dd>
                    </div>
                    <div>
                      <dt>Tax ID</dt>
                      <dd>{business.taxId}</dd>
                    </div>
                    <div>
                      <dt>Owners</dt>
                      <dd>{business.ownerCount}</dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>
                        <span className={styles.status} data-status={business.status}>
                          {statusLabels[business.status]}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>Created</dt>
                      <dd>
                        <time dateTime={business.createdAt}>{formatDate(business.createdAt)}</time>
                      </dd>
                    </div>
                  </dl>
                </article>
              </li>
            ))}
          </ul>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Business</th>
                  <th scope="col">Country</th>
                  <th scope="col">Tax ID</th>
                  <th scope="col">Owners</th>
                  <th scope="col">Status</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {query.data.businesses.map((business) => (
                  <tr key={business.id}>
                    <th scope="row">
                      {business.status === 'draft' ? (
                        <a href={`/businesses/${encodeURIComponent(business.id)}`}>
                          {business.legalName}
                        </a>
                      ) : (
                        business.legalName
                      )}
                    </th>
                    <td>{business.country}</td>
                    <td>{business.taxId}</td>
                    <td>{business.ownerCount}</td>
                    <td>
                      <span className={styles.status} data-status={business.status}>
                        {statusLabels[business.status]}
                      </span>
                    </td>
                    <td>
                      <time dateTime={business.createdAt}>{formatDate(business.createdAt)}</time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav className={styles.pagination} aria-label="Business list pages">
            <button
              className={styles.secondaryButton}
              disabled={!query.data.pagination.hasPreviousPage}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              type="button"
            >
              Previous
            </button>
            <span>
              Page {query.data.pagination.page} of {Math.max(1, query.data.pagination.totalPages)}
              {' · '}
              {query.data.pagination.total} businesses
            </span>
            <button
              className={styles.secondaryButton}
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
