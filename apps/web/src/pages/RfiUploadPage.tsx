import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getPublicRfiRequest, uploadRfiDocument } from '../api/phase7.js';
import styles from './RfiUploadPage.module.css';

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The document could not be uploaded.';
}

export function RfiUploadPage({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const requestQuery = useQuery({
    queryKey: ['public-rfi-request', token],
    queryFn: () => getPublicRfiRequest(token),
  });
  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!file) throw new Error('Choose a document to upload.');
      return uploadRfiDocument(token, file);
    },
    onSuccess: async () => {
      setFile(null);
      await queryClient.invalidateQueries({ queryKey: ['public-rfi-request', token] });
    },
  });

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="rfi-title">
        <p className={styles.eyebrow}>ClearLedger · secure document request</p>
        <h1 id="rfi-title">Provide requested information</h1>
        {requestQuery.isPending && (
          <p className={styles.notice} role="status">
            Checking this request…
          </p>
        )}
        {requestQuery.isError && (
          <p className={styles.error} role="alert">
            This document request is unavailable. It may have expired or already been removed.
          </p>
        )}
        {requestQuery.data?.status === 'expired' && (
          <p className={styles.error} role="alert">
            This request expired on {formatDate(requestQuery.data.expiresAt)}. Contact the person
            who sent you the link for a new request.
          </p>
        )}
        {requestQuery.data?.status === 'uploaded' && (
          <p className={styles.success} role="status">
            Your document has been received. You can close this page.
          </p>
        )}
        {requestQuery.data?.status === 'pending' && (
          <>
            <p className={styles.description}>{requestQuery.data.description}</p>
            <p className={styles.notice}>
              Upload one PDF, JPEG, or PNG file (up to 5 MB) before{' '}
              {formatDate(requestQuery.data.expiresAt)}.
            </p>
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                uploadMutation.mutate();
              }}
            >
              <label htmlFor="rfi-document">Document</label>
              <input
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                id="rfi-document"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                required
                type="file"
              />
              {file && (
                <p className={styles.notice}>
                  {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB
                </p>
              )}
              {uploadMutation.isError && (
                <p className={styles.error} role="alert">
                  Upload failed. {errorMessage(uploadMutation.error)}
                </p>
              )}
              {uploadMutation.isSuccess && (
                <p className={styles.success} role="status">
                  Upload complete. Thank you.
                </p>
              )}
              <button
                className={styles.submitButton}
                disabled={uploadMutation.isPending || !file}
                type="submit"
              >
                {uploadMutation.isPending ? 'Uploading…' : 'Upload document'}
              </button>
            </form>
          </>
        )}
        <p className={styles.footer}>
          This one-time link expires after seven days. Only upload information requested by your
          compliance contact.
        </p>
      </section>
    </main>
  );
}
