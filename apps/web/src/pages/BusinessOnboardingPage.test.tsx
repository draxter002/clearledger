import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusinessOnboardingPage } from './BusinessOnboardingPage';

const businessId = '9d8028f0-81ab-4c8f-a8f2-4e7551d210cc';
const ownerId = '2e3b2fb8-2c65-4ee2-944b-1e716b307ba2';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

function renderPage(existingBusinessId?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <BusinessOnboardingPage businessId={existingBusinessId} />
    </QueryClientProvider>,
  );
}

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function fillBusinessDetails(taxId = '12-3456789') {
  fireEvent.change(screen.getByLabelText('Legal business name'), {
    target: { value: 'Example Company LLC' },
  });
  fireEvent.change(screen.getByLabelText(/Employer Identification Number/), {
    target: { value: taxId },
  });
  fireEvent.change(screen.getByLabelText('Industry'), { target: { value: 'technology' } });
}

function createBusinessResponse(input: Record<string, unknown>, status = 'draft') {
  const owners = Array.isArray(input.owners) ? input.owners : [];
  return {
    id: businessId,
    legalName: input.legalName,
    country: input.country,
    taxId: '12-3456789',
    taxIdType: 'ein',
    industry: input.industry,
    website: input.website,
    incorporatedOn: input.incorporatedOn,
    claimedRevenueUsd: input.claimedRevenueUsd,
    status,
    createdAt: '2025-01-15T12:00:00.000Z',
    owners: owners.map((owner: Record<string, unknown>) => ({
      id: ownerId,
      ...owner,
    })),
  };
}

describe('BusinessOnboardingPage', () => {
  it('shows country-specific inline errors and lets an analyst correct the tax ID', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderPage();
    fillBusinessDetails('123');

    fireEvent.click(screen.getByRole('button', { name: 'Continue to owners' }));

    expect(await screen.findByText('Enter a valid 9-digit EIN')).toBeInTheDocument();
    expect(screen.queryByText('Add owner')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Employer Identification Number/), {
      target: { value: '12-3456789' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to owners' }));

    expect(await screen.findByRole('heading', { name: 'Owners', level: 3 })).toBeInTheDocument();
  });

  it('loads a saved draft with its existing business and owner details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(200, {
          id: businessId,
          legalName: 'Saved UK Company',
          country: 'GB',
          taxId: 'GB123456789',
          taxIdType: 'vat',
          industry: 'finance',
          website: null,
          incorporatedOn: null,
          claimedRevenueUsd: null,
          status: 'draft',
          createdAt: '2025-01-15T12:00:00.000Z',
          owners: [
            {
              id: ownerId,
              name: 'Saved Owner',
              dob: null,
              nationality: 'GB',
              ownershipPct: 60,
            },
          ],
        }),
      ),
    );
    renderPage(businessId);

    expect(await screen.findByDisplayValue('Saved UK Company')).toBeInTheDocument();
    expect(screen.getByDisplayValue('GB123456789')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to owners' }));

    expect(await screen.findByDisplayValue('Saved Owner')).toBeInTheDocument();
    expect(screen.getByDisplayValue('60')).toBeInTheDocument();
  });

  it('saves a server-backed draft and submits a valid business with owners', async () => {
    let savedBusiness: Record<string, unknown> | undefined;
    const fetchMock = vi.fn().mockImplementation((path: string, init?: RequestInit) => {
      const input = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      if (path === '/api/businesses' && init?.method === 'POST') {
        savedBusiness = createBusinessResponse(input);
        return response(201, savedBusiness);
      }
      if (path === `/api/businesses/${businessId}` && init?.method === 'PATCH') {
        savedBusiness = createBusinessResponse(input);
        return response(200, savedBusiness);
      }
      if (path === `/api/businesses/${businessId}/submit`) {
        return response(200, { ...savedBusiness, status: 'pending' });
      }
      return response(404, { error: { code: 'not_found', message: 'Not found' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    fillBusinessDetails();

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Draft saved.');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/businesses',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue to owners' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add owner' }));
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alex Owner' } });
    fireEvent.change(screen.getByLabelText('Ownership percentage'), {
      target: { value: '100' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));

    expect(await screen.findByRole('heading', { name: 'Review and submit' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }));

    await waitFor(() => {
      expect(window.location.pathname).toBe('/businesses');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/businesses/${businessId}/submit`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
    const updateCall = fetchMock.mock.calls.find(
      ([path, init]) => path === `/api/businesses/${businessId}` && init?.method === 'PATCH',
    );
    expect(updateCall).toBeDefined();
    const submittedInput = JSON.parse(String(updateCall?.[1]?.body)) as {
      owners: Array<{ name: string; ownershipPct: number }>;
    };
    expect(submittedInput.owners).toEqual([
      { name: 'Alex Owner', dob: null, nationality: null, ownershipPct: 100 },
    ]);
  });
});
