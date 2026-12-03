import type { Request, RequestHandler } from 'express';
import type { AuthUser } from '@clearledger/shared';
import { AppError } from './app-error.js';
import { asyncHandler } from './async-handler.js';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../services/auth-token.js';
import { getAuthUserById } from '../services/auth.service.js';

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthUser;
  }
}

function getUser(request: Request): AuthUser {
  if (!request.authUser) {
    throw new AppError(401, 'unauthenticated', 'Authentication is required');
  }

  return request.authUser;
}

export const requireAuthentication: RequestHandler = asyncHandler(
  async (request, _response, next) => {
    const token: unknown = request.cookies?.[AUTH_COOKIE_NAME];
    if (typeof token !== 'string') {
      next(new AppError(401, 'unauthenticated', 'Authentication is required'));
      return;
    }

    const payload = await verifyAuthToken(token);
    if (!payload?.sub) {
      next(new AppError(401, 'unauthenticated', 'Authentication is required'));
      return;
    }

    const user = await getAuthUserById(payload.sub);
    if (!user) {
      next(new AppError(401, 'unauthenticated', 'Authentication is required'));
      return;
    }

    request.authUser = user;
    next();
  },
);

export { getUser };
