import { paginationQuerySchema } from '@clearledger/shared';

export function parsePagination(query: unknown) {
  return paginationQuerySchema.parse(query);
}

export function paginationWindow(page: number, pageSize: number) {
  return {
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

export function paginationMetadata(total: number, page: number, pageSize: number) {
  const totalPages = Math.ceil(total / pageSize);
  return {
    page,
    pageSize,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}
