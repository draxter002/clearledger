import { prisma } from './prisma.js';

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
