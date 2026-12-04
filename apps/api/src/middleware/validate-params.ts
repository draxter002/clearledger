import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { AppError } from './app-error.js';

export function validateParams<T>(schema: ZodType<T>): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request.params);

    if (!result.success) {
      next(
        new AppError(400, 'validation_error', 'Request validation failed', {
          issues: result.error.issues.map((issue) => ({
            path: issue.path,
            message: issue.message,
          })),
        }),
      );
      return;
    }

    next();
  };
}
