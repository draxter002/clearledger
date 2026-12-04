import * as oidc from 'openid-client';
import { AppError } from '../middleware/app-error.js';
import {
  createGoogleOAuthTransactionToken,
  verifyGoogleOAuthTransactionToken,
} from './auth-token.js';

const googleIssuer = new URL('https://accounts.google.com');
const defaultRedirectUri = 'http://localhost:3001/auth/google/callback';
let googleConfiguration: Promise<oidc.Configuration> | undefined;

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function getGoogleRedirectUri(): string {
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || defaultRedirectUri;
  const parsedUri = new URL(redirectUri);

  const isLocalHttp =
    parsedUri.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsedUri.hostname);
  if (parsedUri.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && isLocalHttp)) {
    throw new Error('GOOGLE_REDIRECT_URI must use HTTPS except for localhost development');
  }
  if (
    parsedUri.pathname !== '/auth/google/callback' ||
    parsedUri.search ||
    parsedUri.hash ||
    parsedUri.username ||
    parsedUri.password
  ) {
    throw new Error(
      'GOOGLE_REDIRECT_URI must point to /auth/google/callback without query or fragment',
    );
  }

  return parsedUri.toString();
}

async function getGoogleConfiguration(): Promise<oidc.Configuration> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new AppError(503, 'google_oauth_unavailable', 'Google sign-in is not configured');
  }

  if (!googleConfiguration) {
    const configurationRequest = oidc
      .discovery(googleIssuer, clientId, clientSecret)
      .catch((error: unknown) => {
        googleConfiguration = undefined;
        throw error;
      });
    googleConfiguration = configurationRequest;
  }

  return googleConfiguration;
}

export async function createGoogleAuthorizationRequest(): Promise<{
  authorizationUrl: string;
  stateToken: string;
}> {
  const redirectUri = getGoogleRedirectUri();
  const configuration = await getGoogleConfiguration();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const codeVerifier = oidc.randomPKCECodeVerifier();
  const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);
  const authorizationUrl = oidc.buildAuthorizationUrl(configuration, {
    redirect_uri: redirectUri,
    scope: 'openid email',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  const stateToken = await createGoogleOAuthTransactionToken({ state, nonce, codeVerifier });

  return {
    authorizationUrl: authorizationUrl.toString(),
    stateToken,
  };
}

export async function verifyGoogleAuthorizationResponse(
  callbackUrl: URL,
  stateToken: string,
): Promise<string> {
  const transaction = await verifyGoogleOAuthTransactionToken(stateToken);
  if (!transaction) {
    throw new AppError(400, 'google_oauth_state_invalid', 'The Google sign-in session has expired');
  }

  const tokens = await oidc.authorizationCodeGrant(await getGoogleConfiguration(), callbackUrl, {
    expectedState: transaction.state,
    expectedNonce: transaction.nonce,
    pkceCodeVerifier: transaction.codeVerifier,
  });
  const claims = tokens.claims();

  if (!claims || typeof claims.email !== 'string' || claims.email_verified !== true) {
    throw new AppError(
      401,
      'google_email_unverified',
      'Google sign-in requires a verified email address',
    );
  }

  return claims.email.trim().toLowerCase();
}
