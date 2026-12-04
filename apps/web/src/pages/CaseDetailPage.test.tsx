import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CaseDetailPage } from './CaseDetailPage.js';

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

describe('CaseDetailPage', () => {
  it('allows an analyst to update the case status', async () => {
    const caseId = '550e8400-e29b-41d4-a716-446655440000';
    const caseDetail = {
      id: caseId,
      businessId: '550e8400-e29b-41d4-a716-446655440001',
      status: 'open',
      priority: 'medium',
      assignee: null,
      slaDueAt: null,
      openedAt: '2026-06-30T12:00:00.000Z',
      closedAt: null,
      business: {
        id: '550e8400-e29b-41d4-a716-446655440001',
        legalName: 'Northstar Trading LLC',
        country: 'US',
        industry: 'technology',
        owners: [],
      },
      riskAssessment: null,
      screeningRun: null,
      comments: [],
    };
    const fetchMock = vi.fn().mockImplementation((path: string, init?: RequestInit) => {
      if (path === `/api/cases/${caseId}` && init?.method === 'PATCH') {
        return response(200, { ...caseDetail, status: 'in_review' });
      }
      if (path === `/api/cases/${caseId}`) return response(200, caseDetail);
      if (path === '/api/cases/assignees') return response(200, { assignees: [] });
      if (path === `/api/cases/${caseId}/rfi-requests`) return response(200, { requests: [] });
      if (path === `/api/cases/${caseId}/audit?page=1&pageSize=20`) {
        return response(200, {
          events: [],
          pagination: {
            page: 1,
            pageSize: 20,
            total: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <CaseDetailPage caseId={caseId} role="analyst" />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Northstar Trading LLC' }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'in_review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Case changes saved.');
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/cases/${caseId}`,
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            status: 'in_review',
            priority: 'medium',
            assigneeId: null,
            slaDueAt: null,
          }),
        }),
      );
    });
  });
});
