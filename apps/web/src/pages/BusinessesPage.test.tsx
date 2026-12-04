import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusinessesPage } from './BusinessesPage.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('BusinessesPage', () => {
  it('provides labeled business cards and a semantic table for responsive layouts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(200, {
          businesses: [
            {
              id: '550e8400-e29b-41d4-a716-446655440000',
              legalName: 'Northstar Trading Ltd',
              country: 'GB',
              taxId: 'GB123456789',
              taxIdType: 'vat',
              industry: 'technology',
              status: 'draft',
              createdAt: '2026-01-02T03:04:05.000Z',
              ownerCount: 2,
              caseCount: 0,
            },
          ],
          pagination: {
            page: 1,
            pageSize: 20,
            total: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        }),
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <BusinessesPage />
      </QueryClientProvider>,
    );

    const cards = await screen.findByRole('list', { name: 'Business records' });
    expect(within(cards).getByRole('link', { name: 'Northstar Trading Ltd' })).toHaveAttribute(
      'href',
      '/businesses/550e8400-e29b-41d4-a716-446655440000',
    );
    expect(within(cards).getByText('GB123456789')).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});
