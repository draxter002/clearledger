import { describe, expect, it } from 'vitest';
import { paginationMetadata, paginationWindow, parsePagination } from '../src/utils/pagination.js';

describe('pagination helpers', () => {
  it('applies safe defaults and calculates the database window', () => {
    const pagination = parsePagination({});

    expect(pagination).toEqual({ page: 1, pageSize: 20 });
    expect(paginationWindow(pagination.page, pagination.pageSize)).toEqual({
      skip: 0,
      take: 20,
    });
  });

  it('rejects invalid limits and returns consistent page metadata', () => {
    expect(() => parsePagination({ page: '0' })).toThrow();
    expect(() => parsePagination({ pageSize: '101' })).toThrow();
    expect(paginationMetadata(45, 2, 20)).toEqual({
      page: 2,
      pageSize: 20,
      total: 45,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });
  });
});
