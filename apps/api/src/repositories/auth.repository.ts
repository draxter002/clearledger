import { prisma } from './prisma.js';
import type { GoogleRegistrationInput } from '@clearledger/shared';

const authUserSelect = {
  id: true,
  email: true,
  role: true,
} as const;

export function findUserForLogin(email: string) {
  return prisma.user.findUnique({
    where: { email },
    select: {
      ...authUserSelect,
      passwordHash: true,
    },
  });
}

export function findAuthUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: authUserSelect,
  });
}

export function findAuthUserByEmail(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: authUserSelect,
  });
}

export function upsertGoogleAuthUser(email: string, input: GoogleRegistrationInput) {
  return prisma.user.upsert({
    where: { email },
    create: {
      email,
      role: 'ANALYST',
      firstName: input.firstName,
      lastName: input.lastName,
      organization: input.organization,
      jobTitle: input.jobTitle,
      phoneNumber: input.phoneNumber,
    },
    update: {},
    select: authUserSelect,
  });
}
