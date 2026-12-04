import {
  apiErrorSchema,
  authProvidersSchema,
  authResponseSchema,
  googleRegistrationPendingSchema,
  googleRegistrationSchema,
} from '@clearledger/shared';
import type { AuthUser, GoogleRegistrationInput, LoginInput } from '@clearledger/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function requestApi(path: string, init?: RequestInit): Promise<unknown> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 204) {
    return undefined;
  }

  const payload: unknown = await response.json();
  if (!response.ok) {
    const parsedError = apiErrorSchema.safeParse(payload);
    if (parsedError.success) {
      throw new ApiError(
        response.status,
        parsedError.data.error.code,
        parsedError.data.error.message,
      );
    }

    throw new ApiError(response.status, 'request_failed', 'The request could not be completed');
  }

  return payload;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const response = await requestApi('/auth/me');
  return authResponseSchema.parse(response).user;
}

export async function signIn(input: LoginInput): Promise<AuthUser> {
  const response = await requestApi('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return authResponseSchema.parse(response).user;
}

export async function getAuthProviders(): Promise<{ google: boolean }> {
  return authProvidersSchema.parse(await requestApi('/auth/providers'));
}

export async function getGoogleRegistrationEmail(): Promise<string> {
  const response = await requestApi('/auth/google/registration');
  return googleRegistrationPendingSchema.parse(response).email;
}

export async function registerWithGoogle(input: GoogleRegistrationInput): Promise<AuthUser> {
  const response = await requestApi('/auth/google/register', {
    method: 'POST',
    body: JSON.stringify(googleRegistrationSchema.parse(input)),
  });
  return authResponseSchema.parse(response).user;
}

export async function signOut(): Promise<void> {
  await requestApi('/auth/logout', { method: 'POST' });
}
