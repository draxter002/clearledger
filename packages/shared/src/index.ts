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
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface ApiHealthResponse {
  status: 'ok';
}
