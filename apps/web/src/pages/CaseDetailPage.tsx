import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { riskBreakdownSchema } from '@clearledger/shared';
import type { CaseDetail, CasePriority, CaseStatus, UserRole } from '@clearledger/shared';
import {
  addCaseComment,
  getCase,
  getCaseAssignees,
  listCaseAuditEvents,
  updateCase,
} from '../api/cases.js';
import { AuditEventList } from '../components/AuditEventList.js';
import { RfiRequestsPanel } from '../components/RfiRequestsPanel.js';
import styles from './CaseDetailPage.module.css';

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

const statusTransitions: Record<CaseStatus, CaseStatus[]> = {
  open: ['in_review', 'awaiting_information', 'escalated', 'resolved', 'closed'],
  in_review: ['open', 'awaiting_information', 'escalated', 'resolved', 'closed'],
  awaiting_information: ['open', 'in_review', 'escalated', 'resolved', 'closed'],
  escalated: ['in_review', 'awaiting_information', 'resolved', 'closed'],
  resolved: ['in_review', 'closed'],
  closed: [],
};

function formatDate(value: string | null): string {
  if (!value) return 'Not set';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

function toLocalDateTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

function CaseWorkspace({ caseDetail, canEdit }: { caseDetail: CaseDetail; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState(caseDetail.status);
  const [priority, setPriority] = useState(caseDetail.priority);
  const [assigneeId, setAssigneeId] = useState(caseDetail.assignee?.id ?? '');
  const [slaDueAt, setSlaDueAt] = useState(toLocalDateTime(caseDetail.slaDueAt));
  const [commentBody, setCommentBody] = useState('');
  const [auditPage, setAuditPage] = useState(1);
  useEffect(() => {
    setStatus(caseDetail.status);
    setPriority(caseDetail.priority);
    setAssigneeId(caseDetail.assignee?.id ?? '');
    setSlaDueAt(toLocalDateTime(caseDetail.slaDueAt));
  }, [
    caseDetail.id,
    caseDetail.status,
    caseDetail.priority,
    caseDetail.assignee?.id,
    caseDetail.slaDueAt,
  ]);
  const assigneesQuery = useQuery({
    queryKey: ['case-assignees'],
    queryFn: getCaseAssignees,
    enabled: canEdit && caseDetail.status !== 'closed',
  });
  const auditQuery = useQuery({
    queryKey: ['case-audit', caseDetail.id, auditPage],
    queryFn: () => listCaseAuditEvents(caseDetail.id, auditPage),
  });
  const updateMutation = useMutation({
    mutationFn: () =>
      updateCase(caseDetail.id, {
        status,
        priority,
        assigneeId: assigneeId || null,
        slaDueAt: slaDueAt ? new Date(slaDueAt).toISOString() : null,
      }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['case', caseDetail.id], updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cases'] }),
        queryClient.invalidateQueries({ queryKey: ['case-audit', caseDetail.id] }),
      ]);
    },
  });
  const commentMutation = useMutation({
    mutationFn: () => addCaseComment(caseDetail.id, { body: commentBody }),
    onSuccess: async () => {
      setCommentBody('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['case', caseDetail.id] }),
        queryClient.invalidateQueries({ queryKey: ['case-audit', caseDetail.id] }),
      ]);
    },
  });
  const allowedStatuses = [caseDetail.status, ...statusTransitions[caseDetail.status]];
  const isLocked = !canEdit || caseDetail.status === 'closed';
  const riskBreakdown = caseDetail.riskAssessment
    ? riskBreakdownSchema.safeParse(caseDetail.riskAssessment.breakdown)
    : null;

  return (
    <div className={styles.workspace}>
      <header className={styles.heading}>
        <div>
          <a className={styles.backLink} href="/cases">
            ← Case queue
          </a>
          <a
            className={styles.backLink}
            href={`/businesses/${encodeURIComponent(caseDetail.businessId)}/ownership`}
          >
            View ownership graph
          </a>
          <p className={styles.eyebrow}>Case {caseDetail.id.slice(0, 8)}</p>
          <h2>{caseDetail.business.legalName}</h2>
          <p>
            {caseDetail.business.country} · {caseDetail.business.industry}
          </p>
        </div>
        <div className={styles.badges}>
          <span className={styles.status} data-status={caseDetail.status}>
            {statusLabels[caseDetail.status]}
          </span>
          <span className={styles.priority} data-priority={caseDetail.priority}>
            {priorityLabels[caseDetail.priority]}
          </span>
        </div>
      </header>

      <div className={styles.columns}>
        <div className={styles.mainColumn}>
          <section className={styles.panel} aria-labelledby="risk-title">
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>Latest assessment</p>
                <h3 id="risk-title">Risk profile</h3>
              </div>
              {caseDetail.riskAssessment && (
                <div className={styles.score}>
                  <strong>{caseDetail.riskAssessment.totalScore}</strong>
                  <span>
                    / 100 · {caseDetail.riskAssessment.decision.replaceAll('_', ' ')} · rule v
                    {caseDetail.riskAssessment.ruleVersion} · threshold v
                    {caseDetail.riskAssessment.thresholdVersion}
                  </span>
                </div>
              )}
            </div>
            {caseDetail.riskAssessment ? (
              riskBreakdown?.success && riskBreakdown.data.rules.length > 0 ? (
                <ul className={styles.riskRules}>
                  {riskBreakdown.data.rules.map((rule) => (
                    <li key={rule.id}>
                      <div>
                        <strong>{rule.name}</strong>
                        <span>{rule.reason}</span>
                      </div>
                      <span className={styles.ruleScore}>{rule.contribution} pts</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.muted}>
                  A score is available; rule-level details were not recorded for this assessment.
                </p>
              )
            ) : (
              <p className={styles.muted}>No risk assessment is linked to this case.</p>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="business-title">
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>Business profile</p>
                <h3 id="business-title">Beneficial owners</h3>
              </div>
            </div>
            {caseDetail.business.owners.length === 0 ? (
              <p className={styles.muted}>No owners are recorded.</p>
            ) : (
              <ul className={styles.ownerList}>
                {caseDetail.business.owners.map((owner) => (
                  <li key={owner.id}>
                    <div>
                      <strong>{owner.name}</strong>
                      <span>{owner.nationality ?? 'Nationality not provided'}</span>
                    </div>
                    <span>{owner.ownershipPct}%</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="screening-title">
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>Due diligence</p>
                <h3 id="screening-title">Latest screening</h3>
              </div>
              {caseDetail.screeningRun && (
                <span className={styles.muted}>
                  {caseDetail.screeningRun.type} · {formatDate(caseDetail.screeningRun.ranAt)}
                </span>
              )}
            </div>
            {!caseDetail.screeningRun || caseDetail.screeningRun.hits.length === 0 ? (
              <p className={styles.muted}>No screening matches are recorded.</p>
            ) : (
              <ul className={styles.hitList}>
                {caseDetail.screeningRun.hits.map((hit) => (
                  <li key={hit.id}>
                    <div>
                      <strong>{hit.matchedName}</strong>
                      <span>
                        {hit.category.replaceAll('_', ' ')} · {hit.listName}
                      </span>
                    </div>
                    <span>{hit.matchScore}% match</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="comments-title">
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>Collaboration</p>
                <h3 id="comments-title">Case notes</h3>
              </div>
            </div>
            {caseDetail.comments.length === 0 ? (
              <p className={styles.muted}>No notes have been added to this case.</p>
            ) : (
              <ul className={styles.comments}>
                {caseDetail.comments.map((comment) => (
                  <li key={comment.id}>
                    <div className={styles.commentMeta}>
                      <strong>{comment.author.email}</strong>
                      <time dateTime={comment.createdAt}>{formatDate(comment.createdAt)}</time>
                    </div>
                    <p>{comment.body}</p>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && caseDetail.status !== 'closed' && (
              <form
                className={styles.commentForm}
                onSubmit={(event) => {
                  event.preventDefault();
                  commentMutation.mutate();
                }}
              >
                <label htmlFor="case-comment">Add a note</label>
                <textarea
                  id="case-comment"
                  maxLength={5000}
                  onChange={(event) => setCommentBody(event.target.value)}
                  placeholder="Record a decision or next step"
                  rows={3}
                  value={commentBody}
                />
                {commentMutation.isError && (
                  <p className={styles.errorText} role="alert">
                    Note could not be saved. {getErrorMessage(commentMutation.error)}
                  </p>
                )}
                <button
                  className={styles.primaryButton}
                  disabled={commentMutation.isPending || !commentBody.trim()}
                  type="submit"
                >
                  {commentMutation.isPending ? 'Saving…' : 'Add note'}
                </button>
              </form>
            )}
            {canEdit && caseDetail.status === 'closed' && (
              <p className={styles.muted}>Closed cases are locked from further changes.</p>
            )}
          </section>

          <RfiRequestsPanel caseId={caseDetail.id} status={caseDetail.status} canEdit={canEdit} />
        </div>

        <aside className={styles.sideColumn}>
          <section className={styles.panel} aria-labelledby="case-details-title">
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>Case management</p>
                <h3 id="case-details-title">Assignment & status</h3>
              </div>
            </div>
            <dl className={styles.metadata}>
              <div>
                <dt>Opened</dt>
                <dd>{formatDate(caseDetail.openedAt)}</dd>
              </div>
              <div>
                <dt>Closed</dt>
                <dd>{formatDate(caseDetail.closedAt)}</dd>
              </div>
              <div>
                <dt>Business ID</dt>
                <dd className={styles.monospace}>{caseDetail.businessId}</dd>
              </div>
            </dl>
            {canEdit && (
              <form
                className={styles.editForm}
                onSubmit={(event) => {
                  event.preventDefault();
                  updateMutation.mutate();
                }}
              >
                <label htmlFor="case-edit-status">
                  Status
                  <select
                    disabled={isLocked}
                    id="case-edit-status"
                    onChange={(event) => setStatus(event.target.value as CaseStatus)}
                    value={status}
                  >
                    {allowedStatuses.map((value) => (
                      <option key={value} value={value}>
                        {statusLabels[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <label htmlFor="case-edit-priority">
                  Priority
                  <select
                    disabled={isLocked}
                    id="case-edit-priority"
                    onChange={(event) => setPriority(event.target.value as CasePriority)}
                    value={priority}
                  >
                    {Object.entries(priorityLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label htmlFor="case-edit-assignee">
                  Assignee
                  <select
                    disabled={isLocked || assigneesQuery.isPending}
                    id="case-edit-assignee"
                    onChange={(event) => setAssigneeId(event.target.value)}
                    value={assigneeId}
                  >
                    <option value="">Unassigned</option>
                    {assigneesQuery.data?.map((assignee) => (
                      <option key={assignee.id} value={assignee.id}>
                        {assignee.email}
                      </option>
                    ))}
                  </select>
                </label>
                {assigneesQuery.isError && (
                  <p className={styles.errorText} role="alert">
                    Assignees could not be loaded. {getErrorMessage(assigneesQuery.error)}
                  </p>
                )}
                <label htmlFor="case-edit-sla">
                  SLA due
                  <input
                    disabled={isLocked}
                    id="case-edit-sla"
                    onChange={(event) => setSlaDueAt(event.target.value)}
                    type="datetime-local"
                    value={slaDueAt}
                  />
                </label>
                {updateMutation.isError && (
                  <p className={styles.errorText} role="alert">
                    Changes could not be saved. {getErrorMessage(updateMutation.error)}
                  </p>
                )}
                {updateMutation.isSuccess && (
                  <p className={styles.successText} role="status">
                    Case changes saved.
                  </p>
                )}
                <button
                  className={styles.primaryButton}
                  disabled={isLocked || updateMutation.isPending}
                  type="submit"
                >
                  {updateMutation.isPending ? 'Saving…' : 'Save changes'}
                </button>
              </form>
            )}
            {!canEdit && <p className={styles.muted}>Read-only access.</p>}
            {canEdit && caseDetail.status === 'closed' && (
              <p className={styles.muted}>Closed cases are locked from further changes.</p>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="case-audit-title">
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>History</p>
                <h3 id="case-audit-title">Audit trail</h3>
              </div>
            </div>
            {auditQuery.isPending && <p className={styles.muted}>Loading case history…</p>}
            {auditQuery.isError && (
              <p className={styles.errorText} role="alert">
                Case history could not be loaded. {getErrorMessage(auditQuery.error)}
              </p>
            )}
            {auditQuery.data && (
              <>
                <AuditEventList events={auditQuery.data.events} />
                {auditQuery.data.pagination.totalPages > 1 && (
                  <nav className={styles.auditPagination} aria-label="Case audit pages">
                    <button
                      className={styles.secondaryButton}
                      disabled={!auditQuery.data.pagination.hasPreviousPage}
                      onClick={() => setAuditPage((current) => Math.max(1, current - 1))}
                      type="button"
                    >
                      Previous
                    </button>
                    <span>
                      {auditQuery.data.pagination.page} / {auditQuery.data.pagination.totalPages}
                    </span>
                    <button
                      className={styles.secondaryButton}
                      disabled={!auditQuery.data.pagination.hasNextPage}
                      onClick={() => setAuditPage((current) => current + 1)}
                      type="button"
                    >
                      Next
                    </button>
                  </nav>
                )}
              </>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

export function CaseDetailPage({ caseId, role }: { caseId: string; role: UserRole }) {
  const query = useQuery({
    queryKey: ['case', caseId],
    queryFn: () => getCase(caseId),
  });

  if (query.isPending) {
    return (
      <p className={styles.notice} role="status">
        Loading case…
      </p>
    );
  }
  if (query.isError) {
    return (
      <div className={styles.error} role="alert">
        <p>Case could not be loaded. {getErrorMessage(query.error)}</p>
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

  return <CaseWorkspace caseDetail={query.data} canEdit={role === 'admin' || role === 'analyst'} />;
}
