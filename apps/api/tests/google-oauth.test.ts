import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import { app } from '../src/app.js';
import { prisma } from '../src/repositories/prisma.js';

const clientId = 'google-test-client-id';
const issuer = 'https://accounts.google.com';
const authorizationEndpoint = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const jwksUri = 'https://www.googleapis.com/oauth2/v3/certs';
const redirectUri = 'http://localhost:3001/auth/google/callback';
const webAppUrl = 'http://localhost:5173';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Google OAuth flow', () => {
  it('validates OAuth state, accepts only verified emails, and signs in or registers by email', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', clientId);
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'google-test-client-secret');
    vi.stubEnv('GOOGLE_REDIRECT_URI', redirectUri);
    vi.stubEnv('WEB_APP_URL', webAppUrl);

    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const exportedJwk = await exportJWK(publicKey);
    const jwk = { ...exportedJwk, kid: 'clearledger-test-key', use: 'sig', alg: 'RS256' };
    let activeEmail = '';
    let activeNonce = '';
    let activeEmailVerified = true;
    let tokenRequests = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const requestUrl = input instanceof Request ? input.url : input.toString();
        const url = new URL(requestUrl);

        if (url.pathname.endsWith('/.well-known/openid-configuration')) {
          return Response.json({
            issuer,
            authorization_endpoint: authorizationEndpoint,
            token_endpoint: tokenEndpoint,
            jwks_uri: jwksUri,
            response_types_supported: ['code'],
            subject_types_supported: ['public'],
            id_token_signing_alg_values_supported: ['RS256'],
            grant_types_supported: ['authorization_code'],
            token_endpoint_auth_methods_supported: ['client_secret_post'],
            code_challenge_methods_supported: ['S256'],
            scopes_supported: ['openid', 'email'],
          });
        }

        if (url.href === tokenEndpoint) {
          tokenRequests += 1;
          const requestBody =
            init?.body instanceof URLSearchParams
              ? init.body
              : new URLSearchParams(String(init?.body ?? ''));
          expect(requestBody.get('code_verifier')).toBeTruthy();

          const idToken = await new SignJWT({
            email: activeEmail,
            email_verified: activeEmailVerified,
            nonce: activeNonce,
          })
            .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
            .setIssuer(issuer)
            .setAudience(clientId)
            .setSubject('google-test-subject')
            .setIssuedAt()
            .setExpirationTime('5m')
            .sign(privateKey);

          return Response.json({
            access_token: 'google-test-access-token',
            token_type: 'Bearer',
            expires_in: 3600,
            id_token: idToken,
          });
        }

        if (url.href === jwksUri) {
          return Response.json({ keys: [jwk] });
        }

        return new Response('Unexpected mocked Google endpoint', { status: 500 });
      }),
    );

    async function startGoogleSignIn(email: string, emailVerified = true) {
      activeEmail = email;
      activeEmailVerified = emailVerified;

      const agent = request.agent(app);
      const response = await agent.get('/auth/google').expect(302);
      const authorizationUrl = new URL(response.headers.location);
      activeNonce = authorizationUrl.searchParams.get('nonce') ?? '';

      expect(authorizationUrl.searchParams.get('scope')).toBe('openid email');
      expect(authorizationUrl.searchParams.get('code_challenge_method')).toBe('S256');

      return {
        agent,
        state: authorizationUrl.searchParams.get('state') ?? '',
      };
    }

    const mismatchedFlow = await startGoogleSignIn('admin@clearledger.test');
    const mismatchedCallback = await mismatchedFlow.agent
      .get('/auth/google/callback')
      .query({ state: 'not-the-issued-state', code: 'test-code' })
      .expect(303);
    expect(new URL(mismatchedCallback.headers.location).searchParams.get('oauthError')).toBe(
      'google_failed',
    );
    expect(tokenRequests).toBe(0);

    const unverifiedFlow = await startGoogleSignIn('unverified@example.com', false);
    const unverifiedCallback = await unverifiedFlow.agent
      .get('/auth/google/callback')
      .query({ state: unverifiedFlow.state, code: 'test-code' })
      .expect(303);
    expect(new URL(unverifiedCallback.headers.location).searchParams.get('oauthError')).toBe(
      'google_failed',
    );
    expect(tokenRequests).toBe(1);

    const existingFlow = await startGoogleSignIn('ADMIN@CLEARLEDGER.TEST');
    await existingFlow.agent
      .get('/auth/google/callback')
      .query({ state: existingFlow.state, code: 'test-code' })
      .expect(303)
      .expect('Location', `${webAppUrl}/dashboard`);
    const existingSession = await existingFlow.agent.get('/auth/me').expect(200);
    expect(existingSession.body.user).toMatchObject({
      email: 'admin@clearledger.test',
      role: 'admin',
    });

    const newEmail = `google-${randomUUID()}@clearledger.test`;
    const newUserFlow = await startGoogleSignIn(newEmail);
    try {
      await newUserFlow.agent
        .get('/auth/google/callback')
        .query({ state: newUserFlow.state, code: 'test-code' })
        .expect(303)
        .expect('Location', `${webAppUrl}/register`);

      const pendingRegistration = await newUserFlow.agent
        .get('/auth/google/registration')
        .expect(200);
      expect(pendingRegistration.body).toEqual({ email: newEmail });

      const registration = await newUserFlow.agent
        .post('/auth/google/register')
        .send({
          firstName: 'Taylor',
          lastName: 'Example',
          organization: 'ClearLedger Demo',
          jobTitle: 'Compliance Analyst',
          phoneNumber: '+1 (415) 555-0132',
        })
        .expect(201);
      expect(registration.body.user).toMatchObject({ email: newEmail, role: 'analyst' });

      const savedUser = await prisma.user.findUnique({
        where: { email: newEmail },
        select: {
          firstName: true,
          lastName: true,
          organization: true,
          jobTitle: true,
          phoneNumber: true,
        },
      });
      expect(savedUser).toEqual({
        firstName: 'Taylor',
        lastName: 'Example',
        organization: 'ClearLedger Demo',
        jobTitle: 'Compliance Analyst',
        phoneNumber: '+1 (415) 555-0132',
      });
    } finally {
      await prisma.user.deleteMany({ where: { email: newEmail } });
    }
  });
});
