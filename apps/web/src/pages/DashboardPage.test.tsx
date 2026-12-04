import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage.js';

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

describe('DashboardPage', () => {
  it('loads dashboard metrics and shows designed empty states', async () => {
    const fetchMock = vi.fn().mockImplementation((path: string) =>
      path === '/api/dashboard/stats'
        ? response(200, {
            queueDepth: 0,
            casesByStatus: {
              open: 0,
              in_review: 0,
              awaiting_information: 0,
              escalated: 0,
              resolved: 0,
              closed: 0,
            },
            averageReviewHours: null,
            riskDistribution: { auto_approve: 0, review: 0, escalate: 0 },
          })
        : response(200, { runs: [] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <DashboardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Cases awaiting a decision')).toBeInTheDocument();
    expect(
      await screen.findByText('No risk assessments have been recorded.', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('No cases have been opened.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Risk distribution' })).getByText(
        'Auto-approved: 0',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Cases by status' })).getByText('Escalated: 0'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/No monitoring run recorded yet/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/dashboard/stats',
      expect.objectContaining({ credentials: 'include' }),
    );
  });
});
