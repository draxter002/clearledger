import { errors, jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import type { UserRole } from '@clearledger/shared';

export const AUTH_COOKIE_NAME = 'clearledger_session';
export const AUTH_COOKIE_MAX_AGE = 8 * 60 * 60 * 1000;
export const GOOGLE_OAUTH_TRANSACTION_COOKIE_NAME = 'clearledger_google_oauth';
export const GOOGLE_REGISTRATION_COOKIE_NAME = 'clearledger_google_registration';
export const GOOGLE_OAUTH_TRANSACTION_MAX_AGE = 10 * 60 * 1000;
export const GOOGLE_REGISTRATION_MAX_AGE = 15 * 60 * 1000;

function getCookieOptions(path: string) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path,
  };
}

export function getAuthCookieOptions() {
  return getCookieOptions('/');
}

export function getGoogleOAuthTransactionCookieOptions() {
  return getCookieOptions('/auth/google/callback');
}

export function getGoogleRegistrationCookieOptions() {
  return getCookieOptions('/auth/google');
}

const tokenIssuer = 'clearledger-api';
const tokenAudience = 'clearledger-web';
const oauthStateAudience = 'clearledger-google-oauth';
const registrationAudience = 'clearledger-google-registration';

function jwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || new TextEncoder().encode(secret).length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes');
  }

  return new TextEncoder().encode(secret);
}

const googleOAuthTransactionSchema = z.object({
  state: z.string().min(1).max(256),
  nonce: z.string().min(1).max(256),
  codeVerifier: z.string().min(43).max(256),
});

const googleRegistrationIdentitySchema = z.object({ email: z.string().email() });

type GoogleOAuthTransaction = z.infer<typeof googleOAuthTransactionSchema>;

async function createShortLivedToken(
  subject: string,
  audience: string,
  claims: Record<string, string>,
): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(tokenIssuer)
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(jwtSecret());
}

async function verifyShortLivedToken<T extends z.ZodType>(
  token: string,
  subject: string,
  audience: string,
  schema: T,
): Promise<z.infer<T> | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecret(), {
      algorithms: ['HS256'],
      issuer: tokenIssuer,
      audience,
    });

    if (payload.sub !== subject) {
      return null;
    }

    const parsed = schema.safeParse(payload);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      return null;
    }

    throw error;
  }
}

export function createGoogleOAuthTransactionToken(
  transaction: GoogleOAuthTransaction,
): Promise<string> {
  return createShortLivedToken('google-oauth', oauthStateAudience, transaction);
}

export function verifyGoogleOAuthTransactionToken(
  token: string,
): Promise<GoogleOAuthTransaction | null> {
  return verifyShortLivedToken(
    token,
    'google-oauth',
    oauthStateAudience,
    googleOAuthTransactionSchema,
  );
}

export function createGoogleRegistrationToken(email: string): Promise<string> {
  return createShortLivedToken('google-registration', registrationAudience, { email });
}

export function verifyGoogleRegistrationToken(token: string): Promise<{ email: string } | null> {
  return verifyShortLivedToken(
    token,
    'google-registration',
    registrationAudience,
    googleRegistrationIdentitySchema,
  );
}

export async function createAuthToken(user: {
  id: string;
  email: string;
  role: UserRole;
}): Promise<string> {
  return new SignJWT({ email: user.email, role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(tokenIssuer)
    .setAudience(tokenAudience)
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(jwtSecret());
}

export async function verifyAuthToken(token: string) {
  try {
    return (
      await jwtVerify(token, jwtSecret(), {
        algorithms: ['HS256'],
        issuer: tokenIssuer,
        audience: tokenAudience,
      })
    ).payload;
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      return null;
    }

    throw error;
  }
}

export function assertAuthConfiguration(): void {
  jwtSecret();
}
