import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export class DashboardRepository {
  constructor(private readonly client: PrismaClient = prisma) {}

  getCaseCounts() {
    return this.client.$queryRaw<Array<{ status: string; count: number }>>(Prisma.sql`
      SELECT status::text AS "status", COUNT(*)::integer AS "count"
      FROM cases
      GROUP BY status
    `);
  }

  getAverageReviewHours() {
    return this.client.$queryRaw<Array<{ averageReviewHours: number | null }>>(Prisma.sql`
      SELECT AVG(EXTRACT(EPOCH FROM (closed_at - opened_at)) / 3600)::double precision
        AS "averageReviewHours"
      FROM cases
      WHERE closed_at IS NOT NULL
    `);
  }

  getLatestRiskDistribution() {
    return this.client.$queryRaw<Array<{ decision: string; count: number }>>(Prisma.sql`
      WITH latest_assessments AS (
        SELECT DISTINCT ON (business_id) business_id, decision
        FROM risk_assessments
        ORDER BY business_id, created_at DESC, id DESC
      )
      SELECT decision::text AS "decision", COUNT(*)::integer AS "count"
      FROM latest_assessments
      GROUP BY decision
    `);
  }

  getLatestRiskScores() {
    return this.client.$queryRaw<Array<{ totalScore: number }>>(Prisma.sql`
      SELECT latest.total_score AS "totalScore"
      FROM (
        SELECT DISTINCT ON (business_id) business_id, total_score
        FROM risk_assessments
        ORDER BY business_id, created_at DESC, id DESC
      ) AS latest
    `);
  }
}
