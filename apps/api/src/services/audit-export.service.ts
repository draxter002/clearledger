import type { AuditExportQuery } from '@clearledger/shared';
import { AuditRepository } from '../repositories/audit.repository.js';

const csvColumns = [
  'id',
  'entity_type',
  'entity_id',
  'actor_email',
  'action',
  'before',
  'after',
  'at',
];

function csvCell(value: string): string {
  const safeValue = /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function jsonCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return JSON.stringify(value) ?? '';
}

export async function* exportAuditCsv(
  query: AuditExportQuery,
  repository = new AuditRepository(),
): AsyncGenerator<string> {
  yield `${csvColumns.join(',')}\r\n`;

  const filters = {
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {}),
    ...(query.actorId ? { actorId: query.actorId } : {}),
    ...(query.action ? { action: query.action } : {}),
  };

  for await (const records of repository.iterateForExport(filters)) {
    for (const record of records) {
      const cells = [
        record.id,
        record.entityType,
        record.entityId,
        record.actor?.email ?? '',
        record.action,
        jsonCell(record.before),
        jsonCell(record.after),
        record.at.toISOString(),
      ];
      yield `${cells.map(csvCell).join(',')}\r\n`;
    }
  }
}
