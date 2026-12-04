import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OwnershipGraphPage } from './OwnershipGraphPage.js';

vi.mock('../components/OwnershipFlow.js', () => ({
  OwnershipFlow: () => <div role="region" aria-label="Interactive ownership graph" />,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('OwnershipGraphPage', () => {
  it('provides a text alternative for ownership relationships', async () => {
    const businessId = '550e8400-e29b-41d4-a716-446655440000';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          business: { id: businessId, legalName: 'Northstar Trading Ltd' },
          owners: [
            {
              businessId,
              id: '550e8400-e29b-41d4-a716-446655440001',
              name: 'Taylor Example',
              parentOwnerId: null,
              ownershipPct: 60,
              effectiveOwnershipPct: 60,
              depth: 1,
              path: `${businessId}/550e8400-e29b-41d4-a716-446655440001`,
            },
          ],
        }),
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <OwnershipGraphPage businessId={businessId} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('region', { name: 'Interactive ownership graph' })).toBeVisible();
    expect(screen.getByText('Owned by Northstar Trading Ltd; 60% direct, 60% effective; layer 1.'))
      .toBeInTheDocument();
  });
});
