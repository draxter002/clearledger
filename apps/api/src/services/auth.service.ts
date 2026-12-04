import { compare } from 'bcryptjs';
import { UserRole as PrismaUserRole } from '@prisma/client';
import type { AuthUser, UserRole } from '@clearledger/shared';
import type { GoogleRegistrationInput } from '@clearledger/shared';
import {
  findAuthUserByEmail,
  findAuthUserById,
  findUserForLogin,
  upsertGoogleAuthUser,
} from '../repositories/auth.repository.js';

const roles: Record<PrismaUserRole, UserRole> = {
  ADMIN: 'admin',
  ANALYST: 'analyst',
  AUDITOR: 'auditor',
};

function toAuthUser(user: { id: string; email: string; role: PrismaUserRole }): AuthUser {
  return {
    id: user.id,
    email: user.email,
    role: roles[user.role],
  };
}

export async function authenticateUser(email: string, password: string): Promise<AuthUser | null> {
  const user = await findUserForLogin(email);
  if (!user?.passwordHash) {
    return null;
  }

  if (!(await compare(password, user.passwordHash))) {
    return null;
  }

  return toAuthUser(user);
}

export async function getAuthUserById(id: string): Promise<AuthUser | null> {
  const user = await findAuthUserById(id);
  return user ? toAuthUser(user) : null;
}

export async function getAuthUserByEmail(email: string): Promise<AuthUser | null> {
  const user = await findAuthUserByEmail(email);
  return user ? toAuthUser(user) : null;
}

export async function registerGoogleUser(
  email: string,
  input: GoogleRegistrationInput,
): Promise<AuthUser> {
  const existingUser = await findAuthUserByEmail(email);
  if (existingUser) {
    return toAuthUser(existingUser);
  }

  const user = await upsertGoogleAuthUser(email, input);
  return toAuthUser(user);
}
