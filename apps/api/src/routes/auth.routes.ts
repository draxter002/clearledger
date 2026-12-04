import { Router } from 'express';
import { googleRegistrationSchema, loginSchema } from '@clearledger/shared';
import { AppError } from '../middleware/app-error.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { getUser, requireAuthentication } from '../middleware/authenticate.js';
import { validateBody } from '../middleware/validate-body.js';
import {
  authenticateUser,
  getAuthUserByEmail,
  registerGoogleUser,
} from '../services/auth.service.js';
import {
  AUTH_COOKIE_MAX_AGE,
  AUTH_COOKIE_NAME,
  createAuthToken,
  createGoogleRegistrationToken,
  getGoogleOAuthTransactionCookieOptions,
  getGoogleRegistrationCookieOptions,
  getAuthCookieOptions,
  GOOGLE_OAUTH_TRANSACTION_COOKIE_NAME,
  GOOGLE_OAUTH_TRANSACTION_MAX_AGE,
  GOOGLE_REGISTRATION_COOKIE_NAME,
  GOOGLE_REGISTRATION_MAX_AGE,
  verifyGoogleRegistrationToken,
} from '../services/auth-token.js';
import {
  createGoogleAuthorizationRequest,
  getGoogleRedirectUri,
  isGoogleOAuthConfigured,
  verifyGoogleAuthorizationResponse,
} from '../services/google-oauth.js';

export const authRouter = Router();

const defaultWebAppUrl = 'http://localhost:5173';

function getWebAppUrl(path: string): string {
  const configuredUrl = process.env.WEB_APP_URL?.trim() || defaultWebAppUrl;
  const webAppUrl = new URL(configuredUrl);
  if (
    !['http:', 'https:'].includes(webAppUrl.protocol) ||
    webAppUrl.username ||
    webAppUrl.password ||
    webAppUrl.pathname !== '/' ||
    webAppUrl.search ||
    webAppUrl.hash ||
    (process.env.NODE_ENV === 'production' && webAppUrl.protocol !== 'https:')
  ) {
    throw new Error('WEB_APP_URL must be an HTTP or HTTPS origin');
  }

  return new URL(path, webAppUrl).toString();
}

function redirectToLogin(response: import('express').Response, errorCode: string): void {
  const redirectUrl = new URL(getWebAppUrl('/login'));
  redirectUrl.searchParams.set('oauthError', errorCode);
  response.redirect(303, redirectUrl.toString());
}

function setSessionCookie(response: import('express').Response, token: string): void {
  response.cookie(AUTH_COOKIE_NAME, token, {
    ...getAuthCookieOptions(),
    maxAge: AUTH_COOKIE_MAX_AGE,
  });
}

authRouter.get('/providers', (_request, response) => {
  response.status(200).json({ google: isGoogleOAuthConfigured() });
});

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
    setSessionCookie(response, token);
    response.status(200).json({ user });
  }),
);

authRouter.get(
  '/google',
  asyncHandler(async (_request, response) => {
    const { authorizationUrl, stateToken } = await createGoogleAuthorizationRequest();
    response.clearCookie(GOOGLE_REGISTRATION_COOKIE_NAME, getGoogleRegistrationCookieOptions());
    response.cookie(GOOGLE_OAUTH_TRANSACTION_COOKIE_NAME, stateToken, {
      ...getGoogleOAuthTransactionCookieOptions(),
      maxAge: GOOGLE_OAUTH_TRANSACTION_MAX_AGE,
    });
    response.redirect(302, authorizationUrl);
  }),
);

authRouter.get(
  '/google/callback',
  asyncHandler(async (request, response) => {
    response.clearCookie(
      GOOGLE_OAUTH_TRANSACTION_COOKIE_NAME,
      getGoogleOAuthTransactionCookieOptions(),
    );

    if (typeof request.query.error === 'string') {
      redirectToLogin(
        response,
        request.query.error === 'access_denied' ? 'google_cancelled' : 'google_failed',
      );
      return;
    }

    const stateToken: unknown = request.cookies?.[GOOGLE_OAUTH_TRANSACTION_COOKIE_NAME];
    if (typeof stateToken !== 'string') {
      redirectToLogin(response, 'google_failed');
      return;
    }

    let email: string;
    try {
      email = await verifyGoogleAuthorizationResponse(
        new URL(request.originalUrl, getGoogleRedirectUri()),
        stateToken,
      );
    } catch (error) {
      console.warn(
        'Google OAuth callback was rejected',
        error instanceof Error ? error.name : 'UnknownError',
      );
      redirectToLogin(response, 'google_failed');
      return;
    }

    const existingUser = await getAuthUserByEmail(email);
    if (existingUser) {
      const sessionToken = await createAuthToken(existingUser);
      response.clearCookie(GOOGLE_REGISTRATION_COOKIE_NAME, getGoogleRegistrationCookieOptions());
      setSessionCookie(response, sessionToken);
      response.redirect(303, getWebAppUrl('/dashboard'));
      return;
    }

    const registrationToken = await createGoogleRegistrationToken(email);
    response.cookie(GOOGLE_REGISTRATION_COOKIE_NAME, registrationToken, {
      ...getGoogleRegistrationCookieOptions(),
      maxAge: GOOGLE_REGISTRATION_MAX_AGE,
    });
    response.redirect(303, getWebAppUrl('/register'));
  }),
);

authRouter.get(
  '/google/registration',
  asyncHandler(async (request, response) => {
    const token: unknown = request.cookies?.[GOOGLE_REGISTRATION_COOKIE_NAME];
    const pendingRegistration =
      typeof token === 'string' ? await verifyGoogleRegistrationToken(token) : null;

    if (!pendingRegistration) {
      throw new AppError(401, 'google_registration_required', 'Start sign-up with Google first');
    }

    response.status(200).json({ email: pendingRegistration.email });
  }),
);

authRouter.post(
  '/google/register',
  validateBody(googleRegistrationSchema),
  asyncHandler(async (request, response) => {
    const token: unknown = request.cookies?.[GOOGLE_REGISTRATION_COOKIE_NAME];
    const pendingRegistration =
      typeof token === 'string' ? await verifyGoogleRegistrationToken(token) : null;

    if (!pendingRegistration) {
      throw new AppError(401, 'google_registration_required', 'Start sign-up with Google first');
    }

    const input = googleRegistrationSchema.parse(request.body);
    const user = await registerGoogleUser(pendingRegistration.email, input);
    const sessionToken = await createAuthToken(user);

    response.clearCookie(GOOGLE_REGISTRATION_COOKIE_NAME, getGoogleRegistrationCookieOptions());
    setSessionCookie(response, sessionToken);
    response.status(201).json({ user });
  }),
);

authRouter.post('/logout', (_request, response) => {
  response.clearCookie(AUTH_COOKIE_NAME, getAuthCookieOptions());
  response.clearCookie(
    GOOGLE_OAUTH_TRANSACTION_COOKIE_NAME,
    getGoogleOAuthTransactionCookieOptions(),
  );
  response.clearCookie(GOOGLE_REGISTRATION_COOKIE_NAME, getGoogleRegistrationCookieOptions());
  response.status(204).end();
});

authRouter.get('/me', requireAuthentication, (request, response) => {
  response.status(200).json({ user: getUser(request) });
});
