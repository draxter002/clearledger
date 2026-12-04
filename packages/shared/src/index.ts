import { z } from 'zod';

export const userRoleSchema = z.enum(['admin', 'analyst', 'auditor']);

export const loginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((email) => email.toLowerCase()),
    password: z
      .string()
      .min(1, 'Password is required')
      .refine((password) => new TextEncoder().encode(password).length <= 72, {
        message: 'Password must be 72 bytes or fewer',
      }),
  })
  .strict();

export const authUserSchema = z
  .object({
    id: z.string().uuid(),
    email: z.string().email(),
    role: userRoleSchema,
  })
  .strict();

export const authResponseSchema = z.object({ user: authUserSchema }).strict();

export const authProvidersSchema = z.object({ google: z.boolean() }).strict();

export const screeningCategorySchema = z.enum(['sanctions', 'pep', 'adverse_media']);
export const screeningRunTypeSchema = z.enum(['initial', 'monitoring', 'manual']);
export const riskDecisionSchema = z.enum(['auto_approve', 'review', 'escalate']);
function validateRiskThresholdOrder(
  value: { autoApproveBelow: number; escalateAt: number },
  context: z.RefinementCtx,
): void {
  if (value.autoApproveBelow >= value.escalateAt) {
    context.addIssue({
      code: 'custom',
      path: ['escalateAt'],
      message: 'Escalation threshold must be above the auto-approval threshold',
    });
  }
}

export const riskThresholdInputSchema = z
  .object({
    autoApproveBelow: z.number().int().min(0).max(99),
    escalateAt: z.number().int().min(1).max(100),
  })
  .strict()
  .superRefine(validateRiskThresholdOrder);
export const riskThresholdSettingsSchema = z
  .object({
    version: z.number().int().positive(),
    autoApproveBelow: z.number().int().min(0).max(99),
    escalateAt: z.number().int().min(1).max(100),
  })
  .strict()
  .superRefine(validateRiskThresholdOrder);
export const riskRuleSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().min(1),
    weight: z.number().positive().max(100),
    version: z.number().int().positive(),
  })
  .strict();
export const riskRuleUpdateInputSchema = z
  .object({
    weight: z
      .number()
      .finite()
      .min(0.001)
      .max(99.995)
      .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-8, {
        message: 'Rule weight can have at most three decimal places',
      }),
  })
  .strict();
export const riskRulesResponseSchema = z
  .object({
    rules: z.array(riskRuleSchema),
    thresholds: riskThresholdSettingsSchema,
  })
  .strict();
export const riskRuleListResponseSchema = z.object({ rules: z.array(riskRuleSchema) }).strict();
export const riskSimulationResponseSchema = z
  .object({
    sampleSize: z.number().int().nonnegative(),
    counts: z
      .object({
        auto_approve: z.number().int().nonnegative(),
        review: z.number().int().nonnegative(),
        escalate: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict();
export const dashboardStatsSchema = z
  .object({
    queueDepth: z.number().int().nonnegative(),
    casesByStatus: z
      .object({
        open: z.number().int().nonnegative(),
        in_review: z.number().int().nonnegative(),
        awaiting_information: z.number().int().nonnegative(),
        escalated: z.number().int().nonnegative(),
        resolved: z.number().int().nonnegative(),
        closed: z.number().int().nonnegative(),
      })
      .strict(),
    averageReviewHours: z.number().nonnegative().nullable(),
    riskDistribution: z
      .object({
        auto_approve: z.number().int().nonnegative(),
        review: z.number().int().nonnegative(),
        escalate: z.number().int().nonnegative(),
      })
      .strict(),
  })
  .strict();
export const monitoringRunSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum(['running', 'completed', 'failed']),
    startedAt: z.string().datetime(),
    completedAt: z.string().datetime().nullable(),
    businessesScanned: z.number().int().nonnegative(),
    assessmentsCreated: z.number().int().nonnegative(),
    casesOpened: z.number().int().nonnegative(),
    failedBusinesses: z.number().int().nonnegative(),
  })
  .strict();
export const monitoringRunsResponseSchema = z
  .object({ runs: z.array(monitoringRunSchema) })
  .strict();
export const rfiMediaTypeSchema = z.enum(['application/pdf', 'image/jpeg', 'image/png']);
export const rfiDocumentSchema = z
  .object({
    fileName: z.string().min(1),
    mediaType: rfiMediaTypeSchema,
    size: z
      .number()
      .int()
      .positive()
      .max(5 * 1024 * 1024),
    uploadedAt: z.string().datetime(),
  })
  .strict();
export const rfiRequestStatusSchema = z.enum(['pending', 'uploaded', 'expired']);
export const rfiRequestSchema = z
  .object({
    id: z.string().uuid(),
    description: z.string().min(1),
    requestedAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    status: rfiRequestStatusSchema,
    document: rfiDocumentSchema.nullable(),
  })
  .strict();
export const rfiRequestsResponseSchema = z.object({ requests: z.array(rfiRequestSchema) }).strict();
export const rfiRequestCreateInputSchema = z
  .object({ description: z.string().trim().min(1).max(500) })
  .strict();
export const rfiRequestCreateResponseSchema = z
  .object({
    id: z.string().uuid(),
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    expiresAt: z.string().datetime(),
  })
  .strict();
export const publicRfiRequestSchema = z
  .object({
    description: z.string().min(1),
    expiresAt: z.string().datetime(),
    status: rfiRequestStatusSchema,
  })
  .strict();
export const rfiUploadResponseSchema = z.object({ received: z.literal(true) }).strict();
export const rfiUploadMetadataSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .refine(
        (value) =>
          !value.includes('/') &&
          !value.includes('\\') &&
          !Array.from(value).some((character) => {
            const code = character.charCodeAt(0);
            return code < 32 || code === 127;
          }),
        {
          message: 'File name must not contain path separators or control characters',
        },
      ),
    mediaType: rfiMediaTypeSchema,
  })
  .strict()
  .superRefine((value, context) => {
    const extension = value.fileName.split('.').pop()?.toLowerCase();
    const extensionMatches =
      value.mediaType === 'application/pdf'
        ? extension === 'pdf'
        : value.mediaType === 'image/png'
          ? extension === 'png'
          : extension === 'jpg' || extension === 'jpeg';
    if (!extensionMatches) {
      context.addIssue({
        code: 'custom',
        path: ['fileName'],
        message: 'File name extension must match the selected file type',
      });
    }
  });
export const ownershipGraphResponseSchema = z
  .object({
    business: z.object({ id: z.string().uuid(), legalName: z.string() }).strict(),
    owners: z.array(
      z
        .object({
          businessId: z.string().uuid(),
          id: z.string().uuid(),
          name: z.string(),
          parentOwnerId: z.string().uuid().nullable(),
          ownershipPct: z.number().min(0).max(100),
          effectiveOwnershipPct: z.number().min(0).max(100),
          depth: z.number().int().positive(),
          path: z.string().min(1),
        })
        .strict(),
    ),
  })
  .strict();
export const businessStatusSchema = z.enum(['draft', 'pending', 'active', 'rejected']);
export const taxIdTypeSchema = z.enum(['ein', 'vat', 'gstin', 'other']);
export const caseStatusSchema = z.enum([
  'open',
  'in_review',
  'awaiting_information',
  'escalated',
  'resolved',
  'closed',
]);
export const casePrioritySchema = z.enum(['low', 'medium', 'high', 'critical']);

const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, 'Enter a two-letter country code');
const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Enter a valid date');

const businessDetailsShape = {
  legalName: z.string().trim().min(2).max(200),
  country: countryCodeSchema,
  taxId: z.string().trim().min(1).max(50),
  industry: z.string().trim().min(1).max(100),
  website: z.string().trim().max(2048).nullable().optional(),
  incorporatedOn: dateOnlySchema.nullable().optional(),
  claimedRevenueUsd: z
    .number()
    .finite()
    .min(0)
    .max(999999999999.99)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, {
      message: 'Revenue can have at most two decimal places',
    })
    .nullable()
    .optional(),
};

function validateBusinessIdentity(
  value: { country: string; taxId: string; website?: string | null },
  context: z.RefinementCtx,
): void {
  const compactTaxId = value.taxId.replace(/[\s-]/g, '').toUpperCase();
  const isValid =
    value.country === 'US'
      ? /^\d{9}$/.test(compactTaxId)
      : value.country === 'GB'
        ? /^(?:GB)?\d{9}(?:\d{3})?$/.test(compactTaxId)
        : value.country === 'IN'
          ? /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(compactTaxId)
          : value.taxId.length >= 3;

  if (!isValid) {
    context.addIssue({
      code: 'custom',
      path: ['taxId'],
      message:
        value.country === 'US'
          ? 'Enter a valid 9-digit EIN'
          : value.country === 'GB'
            ? 'Enter a valid 9- or 12-digit UK VAT number'
            : value.country === 'IN'
              ? 'Enter a valid 15-character GSTIN'
              : 'Enter a tax identifier with at least 3 characters',
    });
  }

  if (value.website) {
    try {
      const website = new URL(value.website);
      if (!['http:', 'https:'].includes(website.protocol)) throw new Error('Unsupported protocol');
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['website'],
        message: 'Enter a valid HTTP or HTTPS website URL',
      });
    }
  }
}

export const businessDetailsSchema = z
  .object(businessDetailsShape)
  .strict()
  .superRefine(validateBusinessIdentity);

export const businessOwnerInputSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    dob: dateOnlySchema.nullable().optional(),
    nationality: countryCodeSchema.nullable().optional(),
    ownershipPct: z
      .number()
      .finite()
      .min(0.01)
      .max(100)
      .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, {
        message: 'Ownership can have at most two decimal places',
      }),
  })
  .strict();

const businessDraftShape = {
  ...businessDetailsShape,
  owners: z.array(businessOwnerInputSchema).max(50).optional(),
};

function validateOwnerPercentages(
  owners: { ownershipPct: number }[] | undefined,
  context: z.RefinementCtx,
): void {
  const total = owners?.reduce((sum, owner) => sum + owner.ownershipPct, 0) ?? 0;
  if (total > 100.000001) {
    context.addIssue({
      code: 'custom',
      path: ['owners'],
      message: 'Total ownership cannot exceed 100%',
    });
  }
}

export const businessDraftInputSchema = z
  .object(businessDraftShape)
  .strict()
  .superRefine((value, context) => {
    validateBusinessIdentity(value, context);
    validateOwnerPercentages(value.owners, context);
  });

export const businessSubmissionInputSchema = z
  .object({
    ...businessDetailsShape,
    owners: z.array(businessOwnerInputSchema).min(1).max(50),
  })
  .strict()
  .superRefine((value, context) => {
    validateBusinessIdentity(value, context);
    validateOwnerPercentages(value.owners, context);
  });

export const businessOwnerSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    dob: dateOnlySchema.nullable(),
    nationality: countryCodeSchema.nullable(),
    ownershipPct: z.number().min(0.01).max(100),
  })
  .strict();

export const onboardedBusinessSchema = z
  .object({
    id: z.string().uuid(),
    legalName: z.string(),
    country: countryCodeSchema,
    taxId: z.string(),
    taxIdType: taxIdTypeSchema,
    industry: z.string(),
    website: z.string().nullable(),
    incorporatedOn: dateOnlySchema.nullable(),
    claimedRevenueUsd: z.number().nullable(),
    status: businessStatusSchema,
    createdAt: z.string().datetime(),
    owners: z.array(businessOwnerSchema),
  })
  .strict();

export const businessListItemSchema = z
  .object({
    id: z.string().uuid(),
    legalName: z.string(),
    country: countryCodeSchema,
    taxId: z.string(),
    taxIdType: taxIdTypeSchema,
    industry: z.string(),
    status: businessStatusSchema,
    createdAt: z.string().datetime(),
    ownerCount: z.number().int().nonnegative(),
    caseCount: z.number().int().nonnegative(),
  })
  .strict();

export const businessListResponseSchema = z
  .object({
    businesses: z.array(businessListItemSchema),
    pagination: z
      .object({
        page: z.number().int().positive(),
        pageSize: z.number().int().positive(),
        total: z.number().int().nonnegative(),
        totalPages: z.number().int().nonnegative(),
        hasNextPage: z.boolean(),
        hasPreviousPage: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const caseAssigneeSchema = z
  .object({
    id: z.string().uuid(),
    email: z.string().email(),
  })
  .strict();

export const caseCommentSchema = z
  .object({
    id: z.string().uuid(),
    body: z.string(),
    createdAt: z.string().datetime(),
    author: caseAssigneeSchema,
  })
  .strict();

export const screeningHitSchema = z
  .object({
    id: z.string().uuid(),
    runId: z.string().uuid(),
    listName: z.string().min(1),
    matchedName: z.string().min(1),
    matchScore: z.number().min(0).max(100),
    category: screeningCategorySchema,
    resolved: z.boolean(),
  })
  .strict();

export const caseOwnerSummarySchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    nationality: countryCodeSchema.nullable(),
    ownershipPct: z.number().min(0).max(100),
  })
  .strict();

export const caseRiskAssessmentSchema = z
  .object({
    id: z.string().uuid(),
    totalScore: z.number().int().min(0).max(100),
    decision: riskDecisionSchema,
    breakdown: z.unknown(),
    ruleVersion: z.number().int().positive(),
    thresholdVersion: z.number().int().positive(),
    createdAt: z.string().datetime(),
  })
  .strict();

export const caseScreeningRunSchema = z
  .object({
    id: z.string().uuid(),
    type: screeningRunTypeSchema,
    ranAt: z.string().datetime(),
    hits: z.array(screeningHitSchema),
  })
  .strict();

export const caseListItemSchema = z
  .object({
    id: z.string().uuid(),
    businessId: z.string().uuid(),
    businessName: z.string(),
    country: countryCodeSchema,
    status: caseStatusSchema,
    priority: casePrioritySchema,
    assignee: caseAssigneeSchema.nullable(),
    riskScore: z.number().int().min(0).max(100).nullable(),
    riskDecision: riskDecisionSchema.nullable(),
    slaDueAt: z.string().datetime().nullable(),
    openedAt: z.string().datetime(),
    closedAt: z.string().datetime().nullable(),
  })
  .strict();

export const caseListResponseSchema = z
  .object({
    cases: z.array(caseListItemSchema),
    pagination: z
      .object({
        page: z.number().int().positive(),
        pageSize: z.number().int().positive(),
        total: z.number().int().nonnegative(),
        totalPages: z.number().int().nonnegative(),
        hasNextPage: z.boolean(),
        hasPreviousPage: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const caseDetailSchema = z
  .object({
    id: z.string().uuid(),
    businessId: z.string().uuid(),
    status: caseStatusSchema,
    priority: casePrioritySchema,
    assignee: caseAssigneeSchema.nullable(),
    slaDueAt: z.string().datetime().nullable(),
    openedAt: z.string().datetime(),
    closedAt: z.string().datetime().nullable(),
    business: z
      .object({
        id: z.string().uuid(),
        legalName: z.string(),
        country: countryCodeSchema,
        industry: z.string(),
        owners: z.array(caseOwnerSummarySchema),
      })
      .strict(),
    riskAssessment: caseRiskAssessmentSchema.nullable(),
    screeningRun: caseScreeningRunSchema.nullable(),
    comments: z.array(caseCommentSchema),
  })
  .strict();

export const caseAssigneesResponseSchema = z
  .object({ assignees: z.array(caseAssigneeSchema) })
  .strict();

export const auditEventSchema = z
  .object({
    id: z.string().uuid(),
    entityType: z.string().min(1),
    entityId: z.string().uuid(),
    actor: caseAssigneeSchema.nullable(),
    action: z.string().min(1),
    before: z.unknown().nullable(),
    after: z.unknown().nullable(),
    at: z.string().datetime(),
  })
  .strict();

export const auditListResponseSchema = z
  .object({
    events: z.array(auditEventSchema),
    pagination: z
      .object({
        page: z.number().int().positive(),
        pageSize: z.number().int().positive(),
        total: z.number().int().nonnegative(),
        totalPages: z.number().int().nonnegative(),
        hasNextPage: z.boolean(),
        hasPreviousPage: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const caseUpdateInputSchema = z
  .object({
    status: caseStatusSchema.optional(),
    priority: casePrioritySchema.optional(),
    assigneeId: z.string().uuid().nullable().optional(),
    slaDueAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (Object.values(value).every((field) => field === undefined)) {
      context.addIssue({
        code: 'custom',
        message: 'Provide at least one case field to update',
      });
    }
  });

export const caseCommentInputSchema = z
  .object({ body: z.string().trim().min(1).max(5000) })
  .strict();

export const googleRegistrationSchema = z
  .object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    organization: z.string().trim().min(1).max(200),
    jobTitle: z.string().trim().min(1).max(150),
    phoneNumber: z
      .string()
      .trim()
      .min(7)
      .max(32)
      .regex(/^\+?[0-9\s().-]+$/, 'Enter a valid phone number'),
  })
  .strict();

export const googleRegistrationPendingSchema = z.object({ email: z.string().email() }).strict();

export const paginationQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const businessListQuerySchema = paginationQuerySchema
  .extend({
    status: businessStatusSchema.optional(),
    country: countryCodeSchema.optional(),
  })
  .strict();

export const caseQueueQuerySchema = paginationQuerySchema
  .extend({
    status: caseStatusSchema.optional(),
    priority: casePrioritySchema.optional(),
    assignee: z.union([z.enum(['mine', 'unassigned']), z.string().uuid()]).optional(),
    search: z.string().trim().min(1).max(100).optional(),
    sort: z.enum(['openedAt', 'slaDueAt', 'priority', 'status']).default('openedAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const auditListQuerySchema = paginationQuerySchema
  .extend({
    entityType: z.enum(['case', 'business', 'risk_rule', 'risk_threshold']).optional(),
    entityId: z.string().uuid().optional(),
    actorId: z.string().uuid().optional(),
    action: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
export const auditExportQuerySchema = z
  .object({
    entityType: z.enum(['case', 'business', 'risk_rule', 'risk_threshold']).optional(),
    entityId: z.string().uuid().optional(),
    actorId: z.string().uuid().optional(),
    action: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export const apiErrorSchema = z
  .object({
    error: z
      .object({
        code: z.string(),
        message: z.string(),
        details: z.unknown().optional(),
      })
      .strict(),
  })
  .strict();

export const businessIdParamsSchema = z.object({ businessId: z.string().uuid() }).strict();
export const riskRuleIdParamsSchema = z.object({ ruleId: z.string().uuid() }).strict();
export const caseIdParamsSchema = z.object({ caseId: z.string().uuid() }).strict();
export const rfiTokenParamsSchema = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
  .strict();
export const caseRfiRequestParamsSchema = z
  .object({ caseId: z.string().uuid(), requestId: z.string().uuid() })
  .strict();

export const riskRuleBreakdownSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().min(1),
    version: z.number().int().positive(),
    weight: z.number().positive(),
    score: z.number().int().min(0).max(100),
    contribution: z.number().min(0).max(100),
    reason: z.string().min(1),
  })
  .strict();

export const riskBreakdownSchema = z
  .object({
    engineVersion: z.literal(1),
    thresholds: z
      .object({
        version: z.number().int().positive(),
        autoApproveBelow: z.number().int().min(0).max(100),
        escalateAt: z.number().int().min(0).max(100),
      })
      .strict(),
    rules: z.array(riskRuleBreakdownSchema),
  })
  .strict();

export const screenBusinessResponseSchema = z
  .object({
    caseOpened: z.boolean(),
    screeningRun: z
      .object({
        id: z.string().uuid(),
        businessId: z.string().uuid(),
        type: screeningRunTypeSchema,
        ranAt: z.string().datetime(),
        hits: z.array(screeningHitSchema),
      })
      .strict(),
    riskAssessment: z
      .object({
        id: z.string().uuid(),
        businessId: z.string().uuid(),
        totalScore: z.number().int().min(0).max(100),
        decision: riskDecisionSchema,
        breakdown: riskBreakdownSchema,
        ruleVersion: z.number().int().positive(),
        thresholdVersion: z.number().int().positive(),
        createdAt: z.string().datetime(),
      })
      .strict(),
  })
  .strict();

export type UserRole = z.infer<typeof userRoleSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type GoogleRegistrationInput = z.infer<typeof googleRegistrationSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type ScreeningCategory = z.infer<typeof screeningCategorySchema>;
export type ScreeningRunType = z.infer<typeof screeningRunTypeSchema>;
export type RiskDecision = z.infer<typeof riskDecisionSchema>;
export type RiskThresholdInput = z.infer<typeof riskThresholdInputSchema>;
export type RiskThresholdSettings = z.infer<typeof riskThresholdSettingsSchema>;
export type RiskRule = z.infer<typeof riskRuleSchema>;
export type RiskRulesResponse = z.infer<typeof riskRulesResponseSchema>;
export type RiskSimulationResponse = z.infer<typeof riskSimulationResponseSchema>;
export type DashboardStats = z.infer<typeof dashboardStatsSchema>;
export type MonitoringRun = z.infer<typeof monitoringRunSchema>;
export type MonitoringRunsResponse = z.infer<typeof monitoringRunsResponseSchema>;
export type RfiDocument = z.infer<typeof rfiDocumentSchema>;
export type RfiRequest = z.infer<typeof rfiRequestSchema>;
export type RfiRequestCreateInput = z.infer<typeof rfiRequestCreateInputSchema>;
export type RfiRequestCreateResponse = z.infer<typeof rfiRequestCreateResponseSchema>;
export type PublicRfiRequest = z.infer<typeof publicRfiRequestSchema>;
export type RfiUploadMetadata = z.infer<typeof rfiUploadMetadataSchema>;
export type RfiMediaType = z.infer<typeof rfiMediaTypeSchema>;
export type AuditExportQuery = z.infer<typeof auditExportQuerySchema>;
export type OwnershipGraphResponse = z.infer<typeof ownershipGraphResponseSchema>;
export type RiskRuleBreakdown = z.infer<typeof riskRuleBreakdownSchema>;
export type RiskBreakdown = z.infer<typeof riskBreakdownSchema>;
export type ScreenBusinessResponse = z.infer<typeof screenBusinessResponseSchema>;
export type BusinessStatus = z.infer<typeof businessStatusSchema>;
export type TaxIdType = z.infer<typeof taxIdTypeSchema>;
export type BusinessDetailsInput = z.infer<typeof businessDetailsSchema>;
export type BusinessOwnerInput = z.infer<typeof businessOwnerInputSchema>;
export type BusinessDraftInput = z.infer<typeof businessDraftInputSchema>;
export type BusinessSubmissionInput = z.infer<typeof businessSubmissionInputSchema>;
export type OnboardedBusiness = z.infer<typeof onboardedBusinessSchema>;
export type BusinessListQuery = z.infer<typeof businessListQuerySchema>;
export type BusinessListItem = z.infer<typeof businessListItemSchema>;
export type BusinessListResponse = z.infer<typeof businessListResponseSchema>;
export type CaseStatus = z.infer<typeof caseStatusSchema>;
export type CasePriority = z.infer<typeof casePrioritySchema>;
export type CaseQueueQuery = z.infer<typeof caseQueueQuerySchema>;
export type CaseListItem = z.infer<typeof caseListItemSchema>;
export type CaseDetail = z.infer<typeof caseDetailSchema>;
export type CaseAssignee = z.infer<typeof caseAssigneeSchema>;
export type CaseUpdateInput = z.infer<typeof caseUpdateInputSchema>;
export type CaseCommentInput = z.infer<typeof caseCommentInputSchema>;
export type AuditEvent = z.infer<typeof auditEventSchema>;
export type AuditListQuery = z.infer<typeof auditListQuerySchema>;
export type AuditListResponse = z.infer<typeof auditListResponseSchema>;

export interface ApiHealthResponse {
  status: 'ok';
}
