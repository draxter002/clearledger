import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
});

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );
}

function response(status: number, body?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('App', () => {
  it('shows the sign-in form when there is no authenticated session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((path: string) =>
        path === '/auth/providers'
          ? response(200, { google: false })
          : response(401, {
              error: { code: 'unauthenticated', message: 'Authentication is required' },
            }),
      ),
    );

    renderApp();

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  });

  it('renders only the navigation allowed for the current role', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((path: string) =>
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
          : path === '/api/monitoring/runs'
            ? response(200, { runs: [] })
            : response(200, {
                user: {
                  id: '550e8400-e29b-41d4-a716-446655440000',
                  email: 'auditor@clearledger.test',
                  role: 'auditor',
                },
              }),
      ),
    );

    renderApp();

    expect(await screen.findByRole('heading', { name: 'Overview', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Audit trail' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Businesses' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Rules' })).not.toBeInTheDocument();
    expect(await screen.findByText('Cases awaiting a decision')).toBeInTheDocument();
  });

  it('shows an access-denied state when a role opens a restricted route directly', async () => {
    window.history.replaceState({}, '', '/rules');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response(200, {
          user: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            email: 'analyst1@clearledger.test',
            role: 'analyst',
          },
        }),
      ),
    );

    renderApp();

    expect(
      await screen.findByRole('heading', { name: 'You don’t have access to this page' }),
    ).toBeInTheDocument();
  });

  it('opens a tokenized RFI link without requiring an authenticated session', async () => {
    const token = 'c'.repeat(43);
    window.history.replaceState({}, '', `/rfi/${token}`);
    const fetchMock = vi.fn().mockResolvedValue(
      response(200, {
        description: 'Upload a synthetic document.',
        expiresAt: '2026-12-11T02:00:00.000Z',
        status: 'expired',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderApp();

    expect(
      await screen.findByRole('heading', { name: 'Provide requested information' }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/rfi/${token}`,
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(fetchMock).not.toHaveBeenCalledWith('/auth/me', expect.anything());
  });

  it('submits the login form and enters the dashboard', async () => {
    const fetchMock = vi.fn().mockImplementation((path: string) => {
      if (path === '/auth/me') {
        return response(401, {
          error: { code: 'unauthenticated', message: 'Authentication is required' },
        });
      }

      if (path === '/auth/providers') {
        return response(200, { google: false });
      }

      if (path === '/api/dashboard/stats') {
        return response(200, {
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
        });
      }

      if (path === '/api/monitoring/runs') {
        return response(200, { runs: [] });
      }

      return response(200, {
        user: {
          id: '550e8400-e29b-41d4-a716-446655440000',
          email: 'admin@clearledger.test',
          role: 'admin',
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderApp();

    fireEvent.change(await screen.findByLabelText('Email address'), {
      target: { value: 'admin@clearledger.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'demo-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Overview', level: 2 })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/auth/login',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
  });

  it('shows the Google sign-in option when the API has OAuth configured', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { google: true })));
    window.history.replaceState({}, '', '/login');

    renderApp();

    expect(await screen.findByRole('link', { name: 'Continue with Google' })).toHaveAttribute(
      'href',
      '/auth/google',
    );
  });

  it('collects the required profile details before creating a Google account', async () => {
    window.history.replaceState({}, '', '/register');
    const user = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      email: 'new.user@example.com',
      role: 'analyst',
    };
    const fetchMock = vi.fn().mockImplementation((path: string) => {
      if (path === '/auth/google/registration') {
        return response(200, { email: user.email });
      }

      if (path === '/auth/google/register') {
        return response(201, { user });
      }

      if (path === '/api/dashboard/stats') {
        return response(200, {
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
        });
      }

      if (path === '/api/monitoring/runs') {
        return response(200, { runs: [] });
      }

      return response(200, { user });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderApp();

    expect(await screen.findByText(user.email)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Taylor' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Example' } });
    fireEvent.change(screen.getByLabelText('Organization'), {
      target: { value: 'ClearLedger Demo' },
    });
    fireEvent.change(screen.getByLabelText('Job title'), {
      target: { value: 'Compliance Analyst' },
    });
    fireEvent.change(screen.getByLabelText('Phone number'), {
      target: { value: '+1 (415) 555-0132' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Overview', level: 2 })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/auth/google/register',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({
          firstName: 'Taylor',
          lastName: 'Example',
          organization: 'ClearLedger Demo',
          jobTitle: 'Compliance Analyst',
          phoneNumber: '+1 (415) 555-0132',
        }),
      }),
    );
  });
});
