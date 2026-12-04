import type { AuditEvent } from '@clearledger/shared';
import styles from './AuditEventList.module.css';

function getObject(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value.replaceAll('_', ' ');
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function getEventDescription(event: AuditEvent): string {
  const after = getObject(event.after);
  if (event.action === 'case.comment_added' && after && typeof after.body === 'string') {
    return after.body;
  }

  const before = getObject(event.before);
  if (before && after) {
    const changedKeys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    const key = changedKeys.find((candidate) => before[candidate] !== after[candidate]);
    if (key) {
      return `${key.replaceAll(/([A-Z])/g, ' $1').replaceAll('_', ' ')}: ${formatValue(before[key])} → ${formatValue(after[key])}`;
    }
  }
  if (after) {
    const summary = Object.entries(after)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([key, value]) => `${key.replaceAll('_', ' ')}: ${formatValue(value)}`)
      .join(' · ');
    if (summary) return summary;
  }
  return 'Audit record created';
}

function formatAction(action: string): string {
  return action
    .replaceAll('.', ' · ')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function AuditEventList({ events }: { events: AuditEvent[] }) {
  if (events.length === 0) {
    return <p className={styles.empty}>No audit events have been recorded.</p>;
  }

  return (
    <ol className={styles.events}>
      {events.map((event) => (
        <li className={styles.event} key={event.id}>
          <span className={styles.marker} aria-hidden="true" />
          <div className={styles.eventBody}>
            <div className={styles.eventHeading}>
              <strong>{formatAction(event.action)}</strong>
              <time dateTime={event.at}>
                {new Intl.DateTimeFormat(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(new Date(event.at))}
              </time>
            </div>
            <p>{getEventDescription(event)}</p>
            <span className={styles.actor}>
              {event.actor?.email ?? 'System'} · {event.entityType}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
