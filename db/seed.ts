import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hash } from 'bcryptjs';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  CasePriority,
  CaseStatus,
  BusinessStatus,
  RiskDecision,
  ScreeningCategory,
  TaxIdType,
  UserRole,
} from '@prisma/client';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

const prisma = new PrismaClient();
const businessCount = 500;
const nestedOwnershipBusinessIds = new Set([41, 113, 251, 402, 490]);
const suspiciousBusinessCountries = new Map([
  [41, 'KP'],
  [113, 'IR'],
  [277, 'RU'],
  [402, 'SY'],
  [489, 'KP'],
]);

function stableUuid(namespace: string, value: string): string {
  const bytes = createHash('sha256').update(`${namespace}:${value}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function normalizeName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function ownerNames(index: number) {
  const number = String(index).padStart(3, '0');
  return {
    holding: `Synthetic Holding Co. ${number}`,
    ultimate: `Synthetic Owner ${number}-A`,
    secondary: `Synthetic Owner ${number}-B`,
  };
}

function getCountry(index: number): string {
  return suspiciousBusinessCountries.get(index) ?? ['US', 'GB', 'IN'][(index - 1) % 3]!;
}

function getTaxIdType(country: string): TaxIdType {
  if (country === 'US') return TaxIdType.EIN;
  if (country === 'GB') return TaxIdType.VAT;
  if (country === 'IN') return TaxIdType.GSTIN;
  return TaxIdType.OTHER;
}

const demoUsers: Omit<Prisma.UserCreateManyInput, 'passwordHash'>[] = [
  {
    id: stableUuid('user', 'admin'),
    email: 'admin@clearledger.test',
    role: UserRole.ADMIN,
  },
  ...Array.from({ length: 3 }, (_, index) => ({
    id: stableUuid('user', `analyst-${index + 1}`),
    email: `analyst${index + 1}@clearledger.test`,
    role: UserRole.ANALYST,
  })),
  {
    id: stableUuid('user', 'auditor'),
    email: 'auditor@clearledger.test',
    role: UserRole.AUDITOR,
  },
];

const businesses: Prisma.BusinessCreateManyInput[] = Array.from(
  { length: businessCount },
  (_, offset) => {
    const index = offset + 1;
    const country = getCountry(index);
    const isSuspicious = suspiciousBusinessCountries.has(index);
    const firstWords = [
      'Amber',
      'Birch',
      'Cedar',
      'Harbor',
      'Juniper',
      'Northstar',
      'Oak',
      'River',
    ];
    const secondWords = ['Atlas', 'Beacon', 'Cove', 'Delta', 'Elm', 'Foundry', 'Grove', 'Horizon'];
    const suffix = country === 'GB' ? 'Ltd' : country === 'IN' ? 'Private Limited' : 'LLC';
    const industries = [
      'financial_services',
      'technology',
      'retail',
      'import_export',
      'professional_services',
    ];

    return {
      id: stableUuid('business', String(index)),
      legalName: `${firstWords[(index - 1) % firstWords.length]} ${secondWords[Math.floor((index - 1) / firstWords.length) % secondWords.length]} ${String(index).padStart(3, '0')} ${suffix}`,
      country,
      taxId: `${country}-CL-${String(index).padStart(6, '0')}`,
      taxIdType: getTaxIdType(country),
      claimedRevenueUsd: isSuspicious ? 1_500_000 : null,
      industry: isSuspicious
        ? index % 2 === 0
          ? 'online_gambling'
          : 'crypto_services'
        : industries[(index - 1) % industries.length]!,
      website:
        isSuspicious || index % 9 === 0
          ? null
          : `https://business-${String(index).padStart(3, '0')}.example.test`,
      incorporatedOn: new Date(Date.UTC(2015 + (index % 10), (index * 7) % 12, (index % 27) + 1)),
      status: isSuspicious
        ? BusinessStatus.PENDING
        : index % 29 === 0
          ? BusinessStatus.REJECTED
          : index % 17 === 0
            ? BusinessStatus.DRAFT
            : index % 7 === 0
              ? BusinessStatus.PENDING
              : BusinessStatus.ACTIVE,
    };
  },
);

const owners: Prisma.OwnerCreateManyInput[] = [];
for (let index = 1; index <= businessCount; index += 1) {
  const businessId = stableUuid('business', String(index));
  const names = ownerNames(index);
  const isLayered = nestedOwnershipBusinessIds.has(index);
  const country = getCountry(index);
  const ownerId = (suffix: string) => stableUuid('owner', `${index}:${suffix}`);

  if (isLayered) {
    const holdingId = ownerId('holding');
    owners.push(
      {
        id: holdingId,
        businessId,
        name: names.holding,
        nationality: country,
        ownershipPct: 70,
      },
      {
        id: ownerId('ultimate'),
        businessId,
        parentOwnerId: holdingId,
        name: names.ultimate,
        nationality: country,
        ownershipPct: 80,
        dob: new Date(Date.UTC(1970 + (index % 25), index % 12, (index % 27) + 1)),
      },
      {
        id: ownerId('secondary'),
        businessId,
        name: names.secondary,
        nationality: country,
        ownershipPct: 30,
        dob: new Date(Date.UTC(1975 + (index % 20), (index + 4) % 12, ((index + 8) % 27) + 1)),
      },
    );
  } else {
    owners.push(
      {
        id: ownerId('ultimate'),
        businessId,
        name: names.ultimate,
        nationality: country,
        ownershipPct: 60,
        dob: new Date(Date.UTC(1970 + (index % 25), index % 12, (index % 27) + 1)),
      },
      {
        id: ownerId('secondary'),
        businessId,
        name: names.secondary,
        nationality: country,
        ownershipPct: 40,
        dob: new Date(Date.UTC(1975 + (index % 20), (index + 4) % 12, ((index + 8) % 27) + 1)),
      },
    );
  }
}

const matchingBusinessIds = [41, 113, 277, 402, 489];
const watchlistNames = [
  ...matchingBusinessIds.map((index) => ownerNames(index).ultimate),
  ...Array.from(
    { length: 45 },
    (_, index) => `Synthetic Watchlist Subject ${String(index + 1).padStart(3, '0')}`,
  ),
];

const watchlistEntries: Prisma.WatchlistEntryCreateManyInput[] = watchlistNames.map(
  (name, index) => {
    const category =
      index < 22
        ? ScreeningCategory.SANCTIONS
        : index < 38
          ? ScreeningCategory.PEP
          : ScreeningCategory.ADVERSE_MEDIA;
    const matchingBusinessId = matchingBusinessIds[index];

    return {
      id: stableUuid('watchlist', `${index + 1}:${name}`),
      listName:
        category === ScreeningCategory.SANCTIONS
          ? 'Synthetic sanctions list'
          : category === ScreeningCategory.PEP
            ? 'Synthetic PEP list'
            : 'Synthetic adverse media list',
      name,
      normalizedName: normalizeName(name),
      category,
      country: matchingBusinessId === undefined ? null : getCountry(matchingBusinessId),
    };
  },
);

const rules: Prisma.RuleCreateManyInput[] = [
  {
    id: stableUuid('rule', 'country-risk'),
    name: 'Country risk tier',
    weight: 20,
    config: { version: 1, description: 'Risk tier associated with the incorporation country.' },
  },
  {
    id: stableUuid('rule', 'business-age'),
    name: 'Business age',
    weight: 15,
    config: { version: 1, description: 'Company age relative to claimed business activity.' },
  },
  {
    id: stableUuid('rule', 'industry-risk'),
    name: 'Industry risk',
    weight: 15,
    config: { version: 1, description: 'Risk tier associated with the business industry.' },
  },
  {
    id: stableUuid('rule', 'screening-hits'),
    name: 'Screening hits',
    weight: 25,
    config: { version: 1, description: 'Watchlist match strength and category.' },
  },
  {
    id: stableUuid('rule', 'ownership-opacity'),
    name: 'Ownership opacity',
    weight: 15,
    config: { version: 1, description: 'Ownership depth and completeness.' },
  },
  {
    id: stableUuid('rule', 'website-signals'),
    name: 'Website signals',
    weight: 10,
    config: { version: 1, description: 'Website availability and consistency signals.' },
  },
];

const sampleAssessment: Prisma.RiskAssessmentCreateManyInput = {
  id: stableUuid('risk-assessment', 'seed-example'),
  businessId: stableUuid('business', '41'),
  totalScore: 85,
  decision: RiskDecision.ESCALATE,
  breakdown: {
    version: 1,
    reason: 'Synthetic high-risk profile reserved for demo and integration testing.',
  },
  ruleVersion: 1,
  thresholdVersion: 1,
};
const sampleCaseId = stableUuid('case', 'seed-risk-41');

async function seed(): Promise<void> {
  const demoPassword = process.env.DEMO_USER_PASSWORD;
  if (!demoPassword || new TextEncoder().encode(demoPassword).length > 72) {
    throw new Error('DEMO_USER_PASSWORD must be set and no longer than 72 bytes.');
  }
  const usersWithPasswordHashes = await Promise.all(
    demoUsers.map(async (user) => ({
      ...user,
      passwordHash: await hash(demoPassword, 12),
    })),
  );

  await prisma.$transaction(
    async (transaction) => {
      for (const user of usersWithPasswordHashes) {
        await transaction.user.upsert({
          where: { email: user.email },
          create: user,
          update: { passwordHash: user.passwordHash, role: user.role },
        });
      }
      await transaction.business.createMany({ data: businesses, skipDuplicates: true });
      await transaction.business.updateMany({
        where: {
          id: {
            in: [...suspiciousBusinessCountries.keys()].map((index) =>
              stableUuid('business', String(index)),
            ),
          },
        },
        data: { claimedRevenueUsd: 1_500_000 },
      });
      await transaction.owner.createMany({ data: owners, skipDuplicates: true });
      await transaction.watchlistEntry.createMany({ data: watchlistEntries, skipDuplicates: true });
      await transaction.rule.createMany({ data: rules, skipDuplicates: true });
      if ((await transaction.riskThreshold.count()) === 0) {
        await transaction.riskThreshold.create({
          data: { version: 1, autoApproveBelow: 30, escalateAt: 70 },
        });
      }
      await transaction.riskAssessment.createMany({
        data: [sampleAssessment],
        skipDuplicates: true,
      });
      const sampleCaseDueAt = new Date('2027-01-01T00:00:00.000Z');
      const existingSampleCase = await transaction.case.findUnique({
        where: { id: sampleCaseId },
        select: { status: true },
      });
      await transaction.case.upsert({
        where: { id: sampleCaseId },
        create: {
          id: sampleCaseId,
          businessId: stableUuid('business', '41'),
          status: CaseStatus.ESCALATED,
          priority: CasePriority.CRITICAL,
          assigneeId: stableUuid('user', 'analyst-1'),
          slaDueAt: sampleCaseDueAt,
        },
        update: {
          status: CaseStatus.ESCALATED,
          priority: CasePriority.CRITICAL,
          assigneeId: stableUuid('user', 'analyst-1'),
          slaDueAt: sampleCaseDueAt,
        },
      });
      await transaction.auditEvent.createMany({
        data: [
          {
            id: stableUuid('audit-event', 'seed-case-created'),
            entityType: 'case',
            entityId: sampleCaseId,
            actorId: stableUuid('user', 'admin'),
            action: 'case.created',
            after: {
              status: 'escalated',
              priority: 'critical',
              assigneeId: stableUuid('user', 'analyst-1'),
              slaDueAt: sampleCaseDueAt.toISOString(),
            },
          },
        ],
        skipDuplicates: true,
      });
      if (existingSampleCase && existingSampleCase.status !== CaseStatus.ESCALATED) {
        await transaction.auditEvent.createMany({
          data: [
            {
              id: stableUuid('audit-event', 'seed-case-escalated'),
              entityType: 'case',
              entityId: sampleCaseId,
              actorId: stableUuid('user', 'admin'),
              action: 'case.status_changed',
              before: { status: existingSampleCase.status.toLowerCase() },
              after: { status: 'escalated' },
            },
          ],
          skipDuplicates: true,
        });
      }
    },
    { timeout: 30_000 },
  );

  console.info(
    `Seeded ${businesses.length} synthetic businesses, ${owners.length} owners, ${watchlistEntries.length} watchlist entries, ${demoUsers.length} demo users, ${rules.length} rules, default risk thresholds, and a sample high-priority case.`,
  );
}

try {
  await seed();
} finally {
  await prisma.$disconnect();
}
