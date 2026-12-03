import { Router } from 'express';
import { loginSchema } from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { getUser, requireAuthentication } from '../middleware/authenticate.js';
import { validateBody } from '../middleware/validate-body.js';
import { authenticateUser } from '../services/auth.service.js';
import {
  AUTH_COOKIE_MAX_AGE,
  AUTH_COOKIE_NAME,
  createAuthToken,
  getAuthCookieOptions,
} from '../services/auth-token.js';

export const authRouter = Router();

authRouter.post(
  '/login',
  validateBody(loginSchema),
  asyncHandler(async (request, response) => {
    const input = loginSchema.parse(request.body);
    const user = await authenticateUser(input.email, input.password);

    if (!user) {
      throw new AppError(401, 'invalid_credentials', 'Invalid email or password');
    }

    const token = await createAuthToken(user);
    response.cookie(AUTH_COOKIE_NAME, token, {
      ...getAuthCookieOptions(),
      maxAge: AUTH_COOKIE_MAX_AGE,
    });
    response.status(200).json({ user });
  }),
);

authRouter.post('/logout', (_request, response) => {
  response.clearCookie(AUTH_COOKIE_NAME, getAuthCookieOptions());
  response.status(204).end();
});

authRouter.get('/me', requireAuthentication, (request, response) => {
  response.status(200).json({ user: getUser(request) });
});
