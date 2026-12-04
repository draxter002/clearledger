import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createRfiRequest, listRfiRequests } from '../api/phase7.js';
import type { CaseStatus } from '@clearledger/shared';
import styles from './RfiRequestsPanel.module.css';

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

export function RfiRequestsPanel({
  caseId,
  status,
  canEdit,
}: {
  caseId: string;
  status: CaseStatus;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [description, setDescription] = useState('');
  const [createdLink, setCreatedLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copyMessage, setCopyMessage] = useState('');
  const requestsQuery = useQuery({
    queryKey: ['rfi-requests', caseId],
    queryFn: () => listRfiRequests(caseId),
  });
  const createMutation = useMutation({
    mutationFn: () => createRfiRequest(caseId, { description }),
    onSuccess: async (created) => {
      setCreatedLink({ url: created.url, expiresAt: created.expiresAt });
      setDescription('');
      setCopyMessage('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['rfi-requests', caseId] }),
        queryClient.invalidateQueries({ queryKey: ['case', caseId] }),
        queryClient.invalidateQueries({ queryKey: ['cases'] }),
        queryClient.invalidateQueries({ queryKey: ['case-audit', caseId] }),
      ]);
    },
  });

  async function copyLink(): Promise<void> {
    if (!createdLink) return;
    try {
      await navigator.clipboard.writeText(createdLink.url);
      setCopyMessage('Link copied.');
    } catch (error) {
      setCopyMessage(`Link could not be copied. ${getErrorMessage(error)}`);
    }
  }

  const canRequest = canEdit && status !== 'resolved' && status !== 'closed';

  return (
    <section className={styles.panel} aria-labelledby="rfi-title">
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Request for information</p>
          <h3 id="rfi-title">Documents</h3>
        </div>
      </div>

      {canRequest && (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate();
          }}
        >
          <label htmlFor="rfi-description">What document is needed?</label>
          <textarea
            id="rfi-description"
            maxLength={500}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Describe the information needed"
            rows={3}
            value={description}
          />
          {createMutation.isError && (
            <p className={styles.error} role="alert">
              Request could not be created. {getErrorMessage(createMutation.error)}
            </p>
          )}
          <button
            className={styles.primaryButton}
            disabled={createMutation.isPending || !description.trim()}
            type="submit"
          >
            {createMutation.isPending ? 'Creating link…' : 'Create upload link'}
          </button>
        </form>
      )}

      {createdLink && (
        <div className={styles.shareLink} aria-live="polite">
          <label htmlFor="rfi-share-link">
            Share this one-time link (expires {formatDate(createdLink.expiresAt)})
          </label>
          <input
            id="rfi-share-link"
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            value={createdLink.url}
          />
          <button className={styles.secondaryButton} onClick={() => void copyLink()} type="button">
            Copy link
          </button>
          {copyMessage && (
            <p
              className={copyMessage.startsWith('Link copied') ? styles.success : styles.error}
              role="status"
            >
              {copyMessage}
            </p>
          )}
        </div>
      )}

      {requestsQuery.isPending && (
        <p className={styles.notice} role="status">
          Loading document requests…
        </p>
      )}
      {requestsQuery.isError && (
        <p className={styles.error} role="alert">
          Document requests could not be loaded. {getErrorMessage(requestsQuery.error)}
        </p>
      )}
      {requestsQuery.data?.length === 0 && (
        <p className={styles.notice}>No documents have been requested for this case.</p>
      )}
      {requestsQuery.data && requestsQuery.data.length > 0 && (
        <ul className={styles.requestList}>
          {requestsQuery.data.map((request) => (
            <li key={request.id}>
              <div className={styles.requestHeader}>
                <strong>{request.description}</strong>
                <span className={styles.status} data-status={request.status}>
                  {request.status.replaceAll('_', ' ')}
                </span>
              </div>
              <p>
                Requested {formatDate(request.requestedAt)} · expires{' '}
                {formatDate(request.expiresAt)}
              </p>
              {request.document && (
                <a
                  className={styles.downloadLink}
                  href={`/api/cases/${encodeURIComponent(caseId)}/rfi-requests/${encodeURIComponent(request.id)}/document`}
                >
                  Download {request.document.fileName} ({(request.document.size / 1024).toFixed(0)}{' '}
                  KB)
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {!canEdit && <p className={styles.notice}>Read-only access.</p>}
    </section>
  );
}
