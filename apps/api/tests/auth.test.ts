import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { requireAuthentication } from '../src/middleware/authenticate.js';
import { requireRoles } from '../src/middleware/require-roles.js';
import { prisma } from '../src/repositories/prisma.js';
import {
  createGoogleRegistrationToken,
  GOOGLE_REGISTRATION_COOKIE_NAME,
} from '../src/services/auth-token.js';
import { registerGoogleUser } from '../src/services/auth.service.js';

const demoPassword = process.env.DEMO_USER_PASSWORD;
if (!demoPassword) {
  throw new Error('DEMO_USER_PASSWORD must be configured before running API tests.');
}

const permissionApp = express();
permissionApp.use(cookieParser());
permissionApp.get('/admin', requireAuthentication, requireRoles('admin'), (_request, response) =>
  response.status(204).end(),
);
permissionApp.use(errorHandler);

function getCookieHeader(setCookie: string | string[] | undefined): string {
  const rawCookie = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  const cookie = rawCookie?.split(';', 1)[0];
  if (!cookie) {
    throw new Error('The login response did not set an authentication cookie.');
  }
  return cookie;
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe('authentication API', () => {
  it('does not start Google OAuth without provider credentials', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');

    try {
      const response = await request(app).get('/auth/google');

      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe('google_oauth_unavailable');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('returns the configured OAuth provider availability', async () => {
    const response = await request(app).get('/auth/providers');

    expect(response.status).toBe(200);
    expect(response.body.google).toBe(
      Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()),
    );
  });

  it('creates an analyst account from the verified pending Google email', async () => {
    const email = `google-${randomUUID()}@clearledger.test`;
    const registrationToken = await createGoogleRegistrationToken(email);
    const registrationFields = {
      firstName: 'Taylor',
      lastName: 'Example',
      organization: 'ClearLedger Demo',
      jobTitle: 'Compliance Analyst',
      phoneNumber: '+1 (415) 555-0132',
    };

    try {
      const response = await request(app)
        .post('/auth/google/register')
        .set('Cookie', `${GOOGLE_REGISTRATION_COOKIE_NAME}=${registrationToken}`)
        .send(registrationFields);

      expect(response.status).toBe(201);
      expect(response.body.user).toMatchObject({ email, role: 'analyst' });
      expect(response.headers['set-cookie']).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/clearledger_session=.*HttpOnly/i),
          expect.stringMatching(/clearledger_google_registration=;/i),
        ]),
      );

      const savedUser = await prisma.user.findUnique({
        where: { email },
        select: {
          firstName: true,
          lastName: true,
          organization: true,
          jobTitle: true,
          phoneNumber: true,
          role: true,
        },
      });
      expect(savedUser).toMatchObject({ ...registrationFields, role: 'ANALYST' });
    } finally {
      await prisma.user.deleteMany({ where: { email } });
    }
  });

  it('matches verified Google emails case-insensitively without changing an existing role', async () => {
    const user = await registerGoogleUser('ADMIN@CLEARLEDGER.TEST', {
      firstName: 'Unchanged',
      lastName: 'Profile',
      organization: 'Unchanged Organization',
      jobTitle: 'Unchanged Title',
      phoneNumber: '+1 415 555 0199',
    });

    expect(user).toMatchObject({ email: 'admin@clearledger.test', role: 'admin' });
  });

  it('rejects unauthenticated requests to /auth/me', async () => {
    const response = await request(app).get('/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('unauthenticated');
  });

  it.each([
    ['admin', 'admin@clearledger.test'],
    ['analyst', 'analyst1@clearledger.test'],
    ['auditor', 'auditor@clearledger.test'],
  ])('authenticates the seeded %s role', async (role, email) => {
    const agent = request.agent(app);
    const login = await agent.post('/auth/login').send({ email, password: demoPassword });

    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ email, role });
    expect(login.headers['set-cookie']?.[0]).toMatch(/HttpOnly/i);
    expect(login.headers['set-cookie']?.[0]).toMatch(/SameSite=Lax/i);

    const me = await agent.get('/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email, role });
  });

  it('stores a separately salted password hash for every demo account', async () => {
    const accounts = await prisma.user.findMany({
      where: {
        email: {
          in: [
            'admin@clearledger.test',
            'analyst1@clearledger.test',
            'analyst2@clearledger.test',
            'analyst3@clearledger.test',
            'auditor@clearledger.test',
          ],
        },
      },
      select: { passwordHash: true },
    });
    const hashes = accounts.map((account) => account.passwordHash);

    expect(hashes).toHaveLength(5);
    expect(hashes.every((passwordHash) => typeof passwordHash === 'string')).toBe(true);
    expect(new Set(hashes).size).toBe(5);
  });

  it('does not disclose whether an email or password was incorrect', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'admin@clearledger.test', password: 'wrong-password' });

    expect(response.status).toBe(401);
    expect(response.body.error).toEqual({
      code: 'invalid_credentials',
      message: 'Invalid email or password',
    });
  });

  it('returns a consistent validation error for malformed login input', async () => {
    const response = await request(app).post('/auth/login').send({ email: 'invalid' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('validation_error');
    expect(response.body.error.details.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: ['email'] }),
        expect.objectContaining({ path: ['password'] }),
      ]),
    );
  });

  it('clears the session cookie on logout', async () => {
    const agent = request.agent(app);
    await agent
      .post('/auth/login')
      .send({ email: 'analyst1@clearledger.test', password: demoPassword })
      .expect(200);

    const logout = await agent.post('/auth/logout');
    expect(logout.status).toBe(204);
    expect(logout.headers['set-cookie']?.[0]).toMatch(/clearledger_session=;/);
    await agent.get('/auth/me').expect(401);
  });

  it('blocks an analyst from an admin-only route and permits an admin', async () => {
    const analystLogin = await request(app)
      .post('/auth/login')
      .send({ email: 'analyst1@clearledger.test', password: demoPassword });
    const adminLogin = await request(app)
      .post('/auth/login')
      .send({ email: 'admin@clearledger.test', password: demoPassword });

    await request(permissionApp)
      .get('/admin')
      .set('Cookie', getCookieHeader(analystLogin.headers['set-cookie']))
      .expect(403);
    await request(permissionApp)
      .get('/admin')
      .set('Cookie', getCookieHeader(adminLogin.headers['set-cookie']))
      .expect(204);
  });
});
