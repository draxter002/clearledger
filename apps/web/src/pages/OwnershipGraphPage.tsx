import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getOwnershipGraph } from '../api/phase6.js';
import styles from './OwnershipGraphPage.module.css';

const OwnershipFlow = lazy(() =>
  import('../components/OwnershipFlow.js').then((module) => ({ default: module.OwnershipFlow })),
);

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

export function OwnershipGraphPage({ businessId }: { businessId: string }) {
  const query = useQuery({
    queryKey: ['ownership-graph', businessId],
    queryFn: () => getOwnershipGraph(businessId),
  });
  const ownerNames = new Map(query.data?.owners.map((owner) => [owner.id, owner.name]));

  if (query.isPending) {
    return (
      <p className={styles.notice} role="status">
        Loading ownership records…
      </p>
    );
  }

  if (query.isError) {
    return (
      <div className={styles.error} role="alert">
        <p>Ownership records could not be loaded. {getErrorMessage(query.error)}</p>
        <button
          className={styles.secondaryButton}
          onClick={() => void query.refetch()}
          type="button"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <section className={styles.page} aria-labelledby="ownership-title">
      <header className={styles.heading}>
        <div>
          <a className={styles.backLink} href="/cases">
            ← Cases
          </a>
          <p className={styles.eyebrow}>Beneficial ownership</p>
          <h2 id="ownership-title">{query.data.business.legalName}</h2>
          <p>{query.data.owners.length} owner records · direct and effective ownership by layer</p>
        </div>
      </header>
      {query.data.owners.length === 0 ? (
        <div className={styles.emptyState}>
          <h3>No ownership records</h3>
          <p>This business does not have any saved owners to display.</p>
        </div>
      ) : (
        <>
          <Suspense
            fallback={
              <p className={styles.notice} role="status">
                Loading interactive graph…
              </p>
            }
          >
            <OwnershipFlow ownership={query.data} />
          </Suspense>
          <details className={styles.textAlternative}>
            <summary>Read ownership relationships as a list</summary>
            <ol>
              {query.data.owners.map((owner) => (
                <li key={owner.id}>
                  <strong>{owner.name}</strong>
                  <span>
                    Owned by{' '}
                    {owner.parentOwnerId
                      ? (ownerNames.get(owner.parentOwnerId) ?? 'another owner')
                      : query.data.business.legalName}
                    ; {owner.ownershipPct}% direct, {owner.effectiveOwnershipPct}% effective;
                    layer {owner.depth}.
                  </span>
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
    </section>
  );
}
