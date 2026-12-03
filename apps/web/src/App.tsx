import { useEffect, useState } from 'react';
import styles from './App.module.css';

type HealthState =
  { status: 'checking' } | { status: 'online' } | { status: 'offline'; message: string };

export default function App() {
  const [health, setHealth] = useState<HealthState>({ status: 'checking' });

  useEffect(() => {
    const controller = new AbortController();

    void fetch('/health', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Health check failed with status ${response.status}`);
        }
        setHealth({ status: 'online' });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setHealth({
            status: 'offline',
            message: error instanceof Error ? error.message : 'Unexpected health check failure',
          });
        }
      });

    return () => controller.abort();
  }, []);

  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="page-title">
        <p className={styles.eyebrow}>Compliance workbench</p>
        <h1 id="page-title">ClearLedger</h1>
        <p className={styles.description}>
          A focused workspace for business risk review and compliance operations.
        </p>
        <div className={styles.health} role="status" aria-live="polite">
          <span
            className={`${styles.indicator} ${
              health.status === 'online'
                ? styles.online
                : health.status === 'offline'
                  ? styles.offline
                  : ''
            }`}
            aria-hidden="true"
          />
          {health.status === 'checking' && 'Checking API health…'}
          {health.status === 'online' && 'API is online'}
          {health.status === 'offline' && `API is unavailable: ${health.message}`}
        </div>
      </section>
    </main>
  );
}
