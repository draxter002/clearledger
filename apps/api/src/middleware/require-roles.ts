import type { RequestHandler } from 'express';
import type { UserRole } from '@clearledger/shared';
import { AppError } from './app-error.js';

export function requireRoles(...roles: UserRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.authUser) {
      next(new AppError(401, 'unauthenticated', 'Authentication is required'));
      return;
    }

    if (!roles.includes(request.authUser.role)) {
      next(new AppError(403, 'forbidden', 'You do not have permission to access this resource'));
      return;
    }

    next();
  };
}
