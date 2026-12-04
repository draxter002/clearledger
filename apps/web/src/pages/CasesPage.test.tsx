import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CasesPage } from './CasesPage.js';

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

describe('CasesPage', () => {
  it('renders the paginated case queue and links to case details', async () => {
    const caseId = '550e8400-e29b-41d4-a716-446655440000';
    const fetchMock = vi.fn().mockResolvedValue(
      response(200, {
        cases: [
          {
            id: caseId,
            businessId: '550e8400-e29b-41d4-a716-446655440001',
            businessName: 'Northstar Trading LLC',
            country: 'US',
            status: 'open',
            priority: 'critical',
            assignee: { id: '550e8400-e29b-41d4-a716-446655440002', email: 'analyst@example.test' },
            riskScore: 92,
            riskDecision: 'escalate',
            slaDueAt: '2026-07-01T12:00:00.000Z',
            openedAt: '2026-06-30T12:00:00.000Z',
            closedAt: null,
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
    );
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <CasesPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('link', { name: 'Northstar Trading LLC' })).toHaveAttribute(
      'href',
      `/cases/${caseId}`,
    );
    expect(screen.getByText('92/100')).toBeInTheDocument();
    expect(screen.getByLabelText('Status')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/cases?page=1&pageSize=20&sort=openedAt&order=desc',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('debounces business-name searches before requesting another page', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response(200, {
        cases: [],
        pagination: {
          page: 1,
          pageSize: 20,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <CasesPage />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('Business'), {
      target: { value: 'Northstar Trading' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2), { timeout: 1500 });
    expect(fetchMock.mock.calls[1]?.[0]).toContain('search=Northstar');
  });
});
