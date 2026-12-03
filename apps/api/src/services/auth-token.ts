import { errors, jwtVerify, SignJWT } from 'jose';
import type { UserRole } from '@clearledger/shared';

export const AUTH_COOKIE_NAME = 'clearledger_session';
export const AUTH_COOKIE_MAX_AGE = 8 * 60 * 60 * 1000;

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
  };
}

const tokenIssuer = 'clearledger-api';
const tokenAudience = 'clearledger-web';

function jwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || new TextEncoder().encode(secret).length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes');
  }

  return new TextEncoder().encode(secret);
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
