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

export type UserRole = z.infer<typeof userRoleSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type GoogleRegistrationInput = z.infer<typeof googleRegistrationSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface ApiHealthResponse {
  status: 'ok';
}
