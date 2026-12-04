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
        autoApproveBelow: z.number().int().min(0).max(100),
        escalateAt: z.number().int().min(0).max(100),
      })
      .strict(),
    rules: z.array(riskRuleBreakdownSchema),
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

export const screenBusinessResponseSchema = z
  .object({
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
export type RiskRuleBreakdown = z.infer<typeof riskRuleBreakdownSchema>;
export type RiskBreakdown = z.infer<typeof riskBreakdownSchema>;
export type ScreenBusinessResponse = z.infer<typeof screenBusinessResponseSchema>;

export interface ApiHealthResponse {
  status: 'ok';
}
